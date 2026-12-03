import browser from 'webextension-polyfill';

import { AD_RULES_REFRESH_INTERVAL, AD_SELECTOR_REFRESH_STORAGE_KEY, AD_SELECTORS_STORAGE_KEY } from 'lib/constants';
import { fetchFromStorage } from 'lib/storage';

import { refreshCampaignPolicy } from './campaign-policy';
import {
  importExtensionAdsModule,
  type AdSelectorCacheState,
  type ResolvedAdSelectors
} from './import-extension-ads-module';
import {
  checksumSelectorText,
  LegacySelectorStorage,
  SELECTOR_FEEDS,
  SELECTOR_STORAGE_VERSION,
  SelectorFeedRefreshState,
  SelectorRefreshResult,
  SelectorRefreshStorage,
  SelectorSnapshot,
  SelectorStorage,
  supportsTempleSelectorFeed,
  TEMPLE_SELECTOR_FEED_ID
} from './selector-feeds';
import { migrateAdSelectorStorage } from './selector-migration';
import { compileSelectorStorage, getOfflineSelectorStorage, restoreSelectorSnapshot } from './selector-snapshot';

const REQUEST_TIMEOUT = 20_000;
const MIN_RETRY = 5 * 60_000;
let transaction: Promise<SelectorRefreshResult> | undefined;
let reuseRefreshUntil = 0;

const getStoredSelectorSnapshot = async (): Promise<SelectorSnapshot | undefined> => {
  const stored = await fetchFromStorage<SelectorStorage | LegacySelectorStorage>(AD_SELECTORS_STORAGE_KEY);
  const { SELECTOR_SCHEMA_VERSION, SELECTOR_PARSER_VERSION } = await importExtensionAdsModule();
  if (
    stored?.snapshot?.schemaVersion !== SELECTOR_SCHEMA_VERSION ||
    stored.snapshot.parserVersion !== SELECTOR_PARSER_VERSION
  )
    return;
  if (stored.migrationVersion === SELECTOR_STORAGE_VERSION) return restoreSelectorSnapshot(stored);
  return [1, 2, 3].includes(stored.migrationVersion) ? stored.snapshot : undefined;
};

let storedSnapshot: { revision: string | undefined; promise: ReturnType<typeof getStoredSelectorSnapshot> } | undefined;

const getCurrentSelectorSnapshot = async (): ReturnType<typeof getStoredSelectorSnapshot> => {
  const refresh = await fetchFromStorage<SelectorRefreshStorage>(AD_SELECTOR_REFRESH_STORAGE_KEY);
  const revision = refresh?.revision;
  if (!storedSnapshot || storedSnapshot.revision !== revision) {
    const promise = getStoredSelectorSnapshot().catch(error => {
      if (storedSnapshot?.promise === promise) storedSnapshot = undefined;
      throw error;
    });
    storedSnapshot = { revision, promise };
  }
  return storedSnapshot.promise;
};

export const resolveAdSelectors = async (
  href: string,
  cached: AdSelectorCacheState[] = []
): Promise<ResolvedAdSelectors | AdSelectorCacheState> => {
  const { resolveSelectorSnapshot } = await importExtensionAdsModule();
  const snapshot = await getCurrentSelectorSnapshot().catch(error => {
    console.error('[Temple Ads] selector-storage-read-error', error);
    return undefined;
  });
  const activeSnapshot = snapshot ?? (await restoreSelectorSnapshot(await getOfflineSelectorStorage()));
  if (cached.some(state => state.revision === activeSnapshot.revision)) {
    // URL exceptions can change across routes even when the host rules and feed revision stay the same.
    const { revision, disabled, genericDisabled } = resolveSelectorSnapshot({ ...activeSnapshot, rules: [] }, href);
    if (
      cached.some(
        state => state.revision === revision && state.disabled === disabled && state.genericDisabled === genericDisabled
      )
    )
      return { revision, disabled, genericDisabled };
  }
  return resolveSelectorSnapshot(activeSnapshot, href);
};

export const downloadSelectorFeed = async (
  url: string,
  state: SelectorFeedRefreshState
): Promise<{ response: Response; text: string }> => {
  if (!SELECTOR_FEEDS.some(feed => feed.url === url)) throw new Error('Unapproved selector feed');
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  try {
    const headers: Record<string, string> = {};
    if (state.etag) headers['If-None-Match'] = state.etag;
    if (state.lastModified) headers['If-Modified-Since'] = state.lastModified;
    const response = await fetch(url, {
      headers,
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-cache'
    });
    if (response.status === 304 || !response.ok) return { response, text: '' };
    const { SELECTOR_LIMITS } = await importExtensionAdsModule();
    if (Number(response.headers.get('content-length')) > SELECTOR_LIMITS.bytes) throw new Error('Feed byte limit');
    if (!response.body) throw new Error('Missing feed body');
    const reader = response.body.getReader();
    const chunks: string[] = [];
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let bytes = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > SELECTOR_LIMITS.bytes) throw new Error('Feed byte limit');
        chunks.push(decoder.decode(chunk.value, { stream: true }));
      }
    } finally {
      await reader.cancel();
    }
    chunks.push(decoder.decode());
    return { response, text: chunks.join('') };
  } finally {
    clearTimeout(deadline);
  }
};

const retryAfterMs = (response: Response): number => {
  const raw = response.headers.get('retry-after');
  if (!raw) return 0;
  const seconds = Number(raw);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(raw) - Date.now();
  return Number.isFinite(delay) ? Math.min(7 * 24 * 60 * 60_000, Math.max(0, delay)) : 0;
};

const refresh = async (): Promise<SelectorRefreshResult> => {
  const { storage: previous, refreshFeeds } = await migrateAdSelectorStorage();
  let next = previous;
  const errors: string[] = [];
  const adsModule = await importExtensionAdsModule();
  let successes = 0;
  for (const feed of SELECTOR_FEEDS) {
    const state: SelectorFeedRefreshState = refreshFeeds[feed.id] ?? {
      lastCheckedAt: 0,
      lastSuccessfulAt: 0,
      nextCheckAt: 0,
      failures: 0
    };
    const isTempleFeed = feed.id === TEMPLE_SELECTOR_FEED_ID;
    if (!feed.enabled || state.nextCheckAt > Date.now() || (isTempleFeed && !supportsTempleSelectorFeed(adsModule)))
      continue;
    const now = Date.now();
    let serverDelay = 0;
    try {
      const { response, text } = await downloadSelectorFeed(feed.url, state);
      if (!response.ok && response.status !== 304) {
        serverDelay = retryAfterMs(response);
        throw new Error(`Feed HTTP ${response.status}`);
      }
      const saved = next.feeds[feed.id];
      const notModified = response.status === 304;
      let countChange = state.countChange;
      if (notModified) {
        if (!saved) throw new Error('Missing cached selector feed');
      } else {
        const checksum = await checksumSelectorText(text);
        countChange = 0;
        if (checksum !== saved?.checksum) {
          const parsed = adsModule.parseSelectorFeed(text, feed.id, isTempleFeed);
          const count = parsed.rules.filter(rule => rule.kind === 'selector').length;
          if (isTempleFeed ? parsed.rules.length + parsed.pageExceptions.length === 0 : count === 0)
            throw new Error('Feed contains no selectors');
          countChange = count - (saved?.parsed.rules.filter(rule => rule.kind === 'selector').length ?? 0);
          next = await compileSelectorStorage({ ...next.feeds, [feed.id]: { parsed, checksum } });
        }
      }
      refreshFeeds[feed.id] = {
        etag: response.headers.get('etag') ?? (notModified ? state.etag : undefined),
        lastModified: response.headers.get('last-modified') ?? (notModified ? state.lastModified : undefined),
        lastCheckedAt: now,
        lastSuccessfulAt: now,
        nextCheckAt: now + feed.refreshMs,
        failures: 0,
        countChange
      };
      successes++;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Feed refresh failed';
      const failures = state.failures + 1;
      refreshFeeds[feed.id] = {
        ...state,
        failures,
        lastCheckedAt: now,
        error: message,
        nextCheckAt:
          now +
          Math.max(
            serverDelay,
            Math.min(feed.refreshMs, MIN_RETRY * 2 ** Math.min(failures - 1, 10)) * (1 + Math.random() * 0.2)
          )
      };
      errors.push(`${feed.id}: ${message}`);
    }
  }
  const changed = next !== previous;
  if (successes || errors.length) {
    await browser.storage.local.set({
      ...(changed ? { [AD_SELECTORS_STORAGE_KEY]: next } : {}),
      [AD_SELECTOR_REFRESH_STORAGE_KEY]: { revision: next.snapshot.revision, feeds: refreshFeeds }
    });
  }
  void refreshCampaignPolicy().catch(error => console.error('Ad campaign policy:', error));
  return {
    status: errors.length ? (successes ? 'partial' : 'failure') : changed ? 'success' : 'unchanged',
    revision: next.snapshot.revision,
    errors
  };
};

export const refreshAdSelectors = (): Promise<SelectorRefreshResult> => {
  const startedAt = Date.now();
  if (transaction && startedAt < reuseRefreshUntil) return transaction;
  // Share the in-flight refresh, then reuse its result across tabs within the refresh interval.
  reuseRefreshUntil = Infinity;
  transaction = refresh()
    .catch(async (error: unknown): Promise<SelectorRefreshResult> => {
      const stored = await fetchFromStorage<SelectorStorage>(AD_SELECTORS_STORAGE_KEY).catch(() => null);
      return {
        status: 'failure',
        revision: stored?.snapshot?.revision ?? '',
        errors: [error instanceof Error ? error.message : 'Selector refresh failed']
      };
    })
    .finally(() => {
      reuseRefreshUntil = startedAt + AD_RULES_REFRESH_INTERVAL;
    });
  return transaction;
};
