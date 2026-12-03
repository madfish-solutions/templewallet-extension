import { isEqual, pick } from 'lodash';
import browser from 'webextension-polyfill';

import {
  AD_CAMPAIGN_POLICY_STORAGE_KEY,
  AD_SELECTOR_REFRESH_STORAGE_KEY,
  AD_SELECTORS_STORAGE_KEY
} from 'lib/constants';
import { fetchFromStorage, fetchManyFromStorage } from 'lib/storage';

import {
  LEGACY_SELECTOR_STORAGE_VERSION,
  LegacySelectorStorage,
  SELECTOR_FEEDS,
  SELECTOR_STORAGE_VERSION,
  SelectorFeedContent,
  SelectorFeedRefreshState,
  SelectorRefreshStorage,
  SelectorStorage
} from './selector-feeds';
import { compileSelectorStorage, getOfflineSelectorStorage, getSelectorSnapshotInputs } from './selector-snapshot';

const LEGACY_RULES_KEY = 'ALL_ADS_RULES';

interface StoredSelectorRecords {
  [AD_SELECTORS_STORAGE_KEY]: SelectorStorage | LegacySelectorStorage;
  [AD_SELECTOR_REFRESH_STORAGE_KEY]: SelectorRefreshStorage;
  [LEGACY_RULES_KEY]: { blacklistedHypelabCampaignsSlugs?: string[] };
}

interface SelectorMigrationResult {
  storage: SelectorStorage;
  refreshFeeds: SelectorRefreshStorage['feeds'];
}

export const migrateAdSelectorStorage = async (): Promise<SelectorMigrationResult> => {
  const {
    [AD_SELECTORS_STORAGE_KEY]: stored,
    [AD_SELECTOR_REFRESH_STORAGE_KEY]: refresh,
    [LEGACY_RULES_KEY]: legacy
  } = await fetchManyFromStorage<keyof StoredSelectorRecords, StoredSelectorRecords>([
    AD_SELECTORS_STORAGE_KEY,
    AD_SELECTOR_REFRESH_STORAGE_KEY,
    LEGACY_RULES_KEY
  ]);
  const refreshFeeds: SelectorRefreshStorage['feeds'] = {};

  let storage: SelectorStorage | undefined;
  if (
    stored?.feeds &&
    (stored.migrationVersion === 1 ||
      stored.migrationVersion === SELECTOR_STORAGE_VERSION ||
      stored.migrationVersion === LEGACY_SELECTOR_STORAGE_VERSION)
  ) {
    const { versions } = await getSelectorSnapshotInputs(stored.feeds);
    if (
      stored.snapshot?.schemaVersion === versions.schemaVersion &&
      stored.snapshot.parserVersion === versions.parserVersion
    ) {
      const cachedRefreshFeeds = refresh?.revision === stored.snapshot.revision ? refresh.feeds : undefined;
      if (
        stored.migrationVersion === SELECTOR_STORAGE_VERSION &&
        stored.snapshot.revision === versions.revision &&
        isEqual(stored.registry, SELECTOR_FEEDS)
      ) {
        if (legacy !== undefined) await browser.storage.local.remove(LEGACY_RULES_KEY);
        return { storage: stored, refreshFeeds: cachedRefreshFeeds ?? {} };
      }

      const feeds: Record<string, SelectorFeedContent> = {};
      for (const feed of SELECTOR_FEEDS) {
        const saved = stored.feeds[feed.id];
        if (
          !feed.enabled ||
          !saved ||
          !stored.registry?.some(previous => previous.id === feed.id && previous.url === feed.url)
        )
          continue;

        feeds[feed.id] = { checksum: saved.checksum, parsed: saved.parsed };
        const state: SelectorFeedRefreshState | undefined =
          stored.migrationVersion !== SELECTOR_STORAGE_VERSION
            ? pick(stored.feeds[feed.id], [
                'etag',
                'lastModified',
                'lastCheckedAt',
                'lastSuccessfulAt',
                'nextCheckAt',
                'failures',
                'error',
                'countChange'
              ])
            : cachedRefreshFeeds?.[feed.id];
        if (state) refreshFeeds[feed.id] = state;
      }
      storage = await compileSelectorStorage(feeds);
    }
  }

  storage ??= await getOfflineSelectorStorage();
  const legacyCampaigns = legacy?.blacklistedHypelabCampaignsSlugs;
  const policy = legacyCampaigns && (await fetchFromStorage(AD_CAMPAIGN_POLICY_STORAGE_KEY));

  await browser.storage.local.set({
    [AD_SELECTORS_STORAGE_KEY]: storage,
    [AD_SELECTOR_REFRESH_STORAGE_KEY]: { revision: storage.snapshot.revision, feeds: refreshFeeds },
    ...(legacyCampaigns && !policy
      ? {
          [AD_CAMPAIGN_POLICY_STORAGE_KEY]: {
            blacklistedHypelabCampaignsSlugs: legacyCampaigns,
            timestamp: 0
          }
        }
      : {})
  });
  // Remove legacy data only after the replacement records exist.
  if (legacy !== undefined) await browser.storage.local.remove(LEGACY_RULES_KEY);
  return { storage, refreshFeeds };
};
