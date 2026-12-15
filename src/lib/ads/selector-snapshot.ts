import { importExtensionAdsModule } from './import-extension-ads-module';
import {
  checksumSelectorText,
  countSelectorRules,
  SELECTOR_FEEDS,
  SELECTOR_STORAGE_VERSION,
  SelectorFeedContent,
  SelectorSnapshot,
  SelectorStorage,
  supportsTempleSelectorFeed,
  TEMPLE_SELECTOR_FEED_ID
} from './selector-feeds';
import offlineText from './selectors/easylist-minimum.txt?raw';
import overridesText from './selectors/temple-overrides.txt?raw';

export const getSelectorSnapshotInputs = async (feeds: Record<string, SelectorFeedContent>) => {
  const adsModule = await importExtensionAdsModule();
  const { SELECTOR_SCHEMA_VERSION, SELECTOR_PARSER_VERSION } = adsModule;
  const supportsTempleFeed = supportsTempleSelectorFeed(adsModule);
  const publishedOverrides = supportsTempleFeed ? feeds[TEMPLE_SELECTOR_FEED_ID] : undefined;
  // The pinned prerelease can load the bundled URL exclusions before it supports protected elements.
  const bundledOverrides = supportsTempleFeed
    ? overridesText
    : overridesText.replace(/^[^#!\r\n]*#~#[^\r\n]*(?:\r?\n|$)/gm, '');
  const overrideRevision = publishedOverrides?.checksum || (await checksumSelectorText(bundledOverrides));
  const selected = SELECTOR_FEEDS.filter(feed => feed.id !== TEMPLE_SELECTOR_FEED_ID && feeds[feed.id]);
  const parsed = selected.map(feed => feeds[feed.id].parsed);
  const feedVersions = Object.fromEntries(selected.map(feed => [feed.id, feeds[feed.id].checksum]));
  const revision = await checksumSelectorText(
    JSON.stringify([SELECTOR_SCHEMA_VERSION, SELECTOR_PARSER_VERSION, feedVersions, overrideRevision])
  );
  return {
    parsed,
    publishedOverrides,
    bundledOverrides,
    versions: {
      schemaVersion: SELECTOR_SCHEMA_VERSION,
      parserVersion: SELECTOR_PARSER_VERSION,
      revision,
      feedVersions,
      overrideRevision
    }
  };
};

const combineSelectorRules = async ({
  parsed,
  publishedOverrides,
  bundledOverrides
}: Awaited<ReturnType<typeof getSelectorSnapshotInputs>>): Promise<
  Pick<SelectorSnapshot, 'rules' | 'pageExceptions'>
> => {
  const { parseSelectorFeed } = await importExtensionAdsModule();
  const overrides = publishedOverrides?.checksum
    ? publishedOverrides.parsed
    : parseSelectorFeed(bundledOverrides, TEMPLE_SELECTOR_FEED_ID, true);
  return {
    rules: [...parsed.flatMap(feed => feed.rules), ...overrides.rules],
    pageExceptions: [...parsed.flatMap(feed => feed.pageExceptions), ...overrides.pageExceptions]
  };
};

export const restoreSelectorSnapshot = async (storage: SelectorStorage): Promise<SelectorSnapshot> => {
  const inputs = await getSelectorSnapshotInputs(storage.feeds);
  return { ...inputs.versions, ...(await combineSelectorRules(inputs)) };
};

export const compileSelectorStorage = async (feeds: Record<string, SelectorFeedContent>): Promise<SelectorStorage> => {
  feeds = Object.fromEntries(
    SELECTOR_FEEDS.filter(feed => feed.enabled && feeds[feed.id]).map(feed => [feed.id, feeds[feed.id]])
  );
  const { SELECTOR_LIMITS } = await importExtensionAdsModule();
  const inputs = await getSelectorSnapshotInputs(feeds);
  const storage: SelectorStorage = {
    migrationVersion: SELECTOR_STORAGE_VERSION,
    registry: SELECTOR_FEEDS,
    feeds,
    snapshot: inputs.versions
  };
  const { rules, pageExceptions } = await combineSelectorRules(inputs);
  const totalRules = rules.length + pageExceptions.length;
  if (totalRules > SELECTOR_LIMITS.rules || totalRules - countSelectorRules(rules) > SELECTOR_LIMITS.exceptions) {
    throw new Error('Aggregate selector rule limit');
  }
  if (new TextEncoder().encode(JSON.stringify(storage)).length > SELECTOR_LIMITS.snapshotBytes)
    throw new Error('Selector storage byte limit');
  return storage;
};

let offline: Promise<SelectorStorage> | undefined;
export const getOfflineSelectorStorage = (): Promise<SelectorStorage> =>
  (offline ??= (async () => {
    const { parseSelectorFeed } = await importExtensionAdsModule();
    const parsed = parseSelectorFeed(offlineText, 'easylist');
    return compileSelectorStorage({
      easylist: {
        parsed,
        checksum: await checksumSelectorText(offlineText)
      }
    });
  })());
