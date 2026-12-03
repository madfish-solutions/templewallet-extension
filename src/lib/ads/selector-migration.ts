import { isEqual } from 'lodash';
import browser from 'webextension-polyfill';

import {
  AD_CAMPAIGN_POLICY_STORAGE_KEY,
  AD_SELECTOR_REFRESH_STORAGE_KEY,
  AD_SELECTORS_STORAGE_KEY
} from 'lib/constants';
import { fetchFromStorage, fetchManyFromStorage } from 'lib/storage';

import { SELECTOR_FEEDS, SELECTOR_STORAGE_VERSION, SelectorRefreshStorage, SelectorStorage } from './selector-feeds';
import { getOfflineSelectorStorage, getSelectorSnapshotInputs } from './selector-snapshot';

const LEGACY_RULES_KEY = 'ALL_ADS_RULES';

interface StoredSelectorRecords {
  [AD_SELECTORS_STORAGE_KEY]: SelectorStorage;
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
  if (stored?.migrationVersion === SELECTOR_STORAGE_VERSION && stored.feeds) {
    const { versions } = await getSelectorSnapshotInputs(stored.feeds);
    if (stored.snapshot?.revision === versions.revision && isEqual(stored.registry, SELECTOR_FEEDS)) {
      if (legacy !== undefined) await browser.storage.local.remove(LEGACY_RULES_KEY);
      return { storage: stored, refreshFeeds: refresh?.revision === versions.revision ? refresh.feeds : {} };
    }
  }

  const storage = await getOfflineSelectorStorage();
  const refreshFeeds: SelectorRefreshStorage['feeds'] = {};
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
