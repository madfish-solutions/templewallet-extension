import browser from 'webextension-polyfill';

import {
  checkIfShouldReplaceAiChatAds,
  checkIfShouldReplaceInBrowserAds,
  runWhenDocumentIsActive
} from 'content-scripts/utils';
import { CHATGPT_DOMAIN } from 'lib/ads-constants/ads-constants';
import { configureAds } from 'lib/ads/configure-ads';
import { importExtensionAdsModule } from 'lib/ads/import-extension-ads-module';
import type { SelectorRefreshResult } from 'lib/ads/selector-feeds';
import {
  ContentScriptType,
  ADS_DISABLING_TIMESTAMPS_STORAGE_KEY,
  AI_CHATBOT_ADS_ENABLED,
  AI_CHATBOT_ADS_ENABLED_DOMAINS_STORAGE_KEY,
  ADS_VIEWER_DATA_STORAGE_KEY,
  AD_RULES_REFRESH_INTERVAL,
  AD_SELECTOR_REFRESH_STORAGE_KEY,
  WEBSITES_ADS_ENABLED
} from 'lib/constants';
import { IS_DEV_ENV, IS_MISES_BROWSER } from 'lib/env';
import { fetchFromStorage, putToStorage } from 'lib/storage';

import { getRulesFromContentScript, clearRulesCache } from './content-scripts/replace-ads';
import { replaceFeedAds, restoreFeedAds } from './content-scripts/replace-ads/feed-ads';
import {
  AdsScanRequest,
  AdsScanScheduler,
  createAdsScanScheduler,
  getPublisherMutationRoots
} from './content-scripts/replace-ads/scan-scheduler';
import { getWebsiteAdsRoute } from './content-scripts/replace-ads/website-ads-routes';

const websiteAdsRoute = getWebsiteAdsRoute(window.location.hostname);
const resolveTextMutationRoot =
  websiteAdsRoute.type === 'feed' ? websiteAdsRoute.options.resolveTextMutationRoot : undefined;

const INJECTED_PIXEL_ID = 'twa-injected-pixel';
const INJECTED_PIXEL_STYLE =
  'width: 1px; height: 1px; position: absolute; top: 0; right: 1px; background-color: transparent;';
let impressionWasPosted = false;

const startPixelTag = () =>
  setInterval(async () => {
    if (
      document.getElementById(INJECTED_PIXEL_ID) ||
      (!IS_MISES_BROWSER && !(await checkIfShouldReplaceInBrowserAds()))
    ) {
      return;
    }

    const element = document.createElement('div');
    element.id = INJECTED_PIXEL_ID;
    element.setAttribute('twa', 'true');
    element.style.cssText = INJECTED_PIXEL_STYLE;

    if (!document?.body) return;

    document.body.appendChild(element);
    if (!impressionWasPosted) {
      impressionWasPosted = true;
      browser.runtime
        .sendMessage({
          type: ContentScriptType.ExternalAdsActivity,
          url: window.location.href,
          provider: 'Pixel Tag'
        })
        .catch(e => console.error(e));
    }
  }, 1000);

let scheduler: AdsScanScheduler | undefined;
let documentObserver: MutationObserver | undefined;
let routeInterval: ReturnType<typeof setInterval> | undefined;
let websiteAdsEnabled = false;
let chatbotAdsEnabled = false;
let generation = 0;
let updateQueue = Promise.resolve();
let routeKey = window.location.href;
let observedRouteKey = routeKey;
let pageIsActive = true;
let nextRulesRefreshAt = 0;
let activeAdsModule: Awaited<ReturnType<typeof importExtensionAdsModule>> | undefined;
let observedAttributesKey: string | undefined;

const onCandidateChange = (root?: HTMLElement): void => scheduler?.request(root);

const observePublisherMutations = (protectedSelectors: string[] = []): void => {
  const attributes = new Set([
    'class',
    'id',
    'style',
    'src',
    'width',
    'height',
    'hidden',
    ...(window.location.hostname === CHATGPT_DOMAIN ? ['d'] : []),
    ...(websiteAdsRoute.type === 'feed' ? websiteAdsRoute.options.observedAttributes : [])
  ]);
  for (const selector of protectedSelectors) {
    // Skip quoted strings so a bracket in an attribute value does not count as a selector.
    for (const [, attribute] of selector.matchAll(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\[\s*([\w-]+)/g)) {
      if (attribute) attributes.add(attribute);
    }
  }
  const attributeFilter = [...attributes].sort();
  const key = attributeFilter.join(',');
  if (!documentObserver || observedAttributesKey === key) return;
  documentObserver.observe(document, {
    childList: true,
    subtree: true,
    attributeFilter,
    characterData: websiteAdsEnabled && Boolean(resolveTextMutationRoot)
  });
  observedAttributesKey = key;
};

const stopAdsActionTriggers = () => {
  scheduler?.dispose();
  scheduler = undefined;
  documentObserver?.disconnect();
  documentObserver = undefined;
  observedAttributesKey = undefined;
  if (routeInterval) clearInterval(routeInterval);
  routeInterval = undefined;
  restoreFeedAds();
};

const requestRouteScan = () => {
  if (window.location.href !== observedRouteKey) {
    observedRouteKey = window.location.href;
    activeAdsModule?.restoreWebsiteAds();
    restoreFeedAds();
  }
  if (window.location.href !== routeKey) scheduler?.request(undefined, 0);
};

const updateAdsActionTriggers = () => {
  const currentGeneration = ++generation;
  stopAdsActionTriggers();
  websiteAdsEnabled = false;
  chatbotAdsEnabled = false;
  activeAdsModule?.restoreWebsiteAds();
  updateQueue = updateQueue
    .then(async () => {
      if (!pageIsActive || currentGeneration !== generation) return;
      const [inBrowserAdsEnabled, aiChatAdsEnabled] = await Promise.all([
        checkIfShouldReplaceInBrowserAds(),
        checkIfShouldReplaceAiChatAds()
      ]);
      if (!pageIsActive || currentGeneration !== generation) return;
      if (IS_DEV_ENV) {
        console.info('[Temple Ads] ads-enabled', {
          websiteAdsEnabled: inBrowserAdsEnabled,
          chatbotAdsEnabled: aiChatAdsEnabled,
          generation: currentGeneration
        });
      }
      if (!inBrowserAdsEnabled && !aiChatAdsEnabled) return;
      const adsModule = await importExtensionAdsModule();
      if (!pageIsActive || currentGeneration !== generation) return;
      activeAdsModule = adsModule;
      // An older ads build can insert a placement while the configuration changes.
      adsModule.restoreWebsiteAds();
      await configureAds();
      if (!pageIsActive || currentGeneration !== generation) return;
      websiteAdsEnabled = inBrowserAdsEnabled;
      chatbotAdsEnabled = aiChatAdsEnabled;
      scheduler = createAdsScanScheduler(
        request => scanAds(request, currentGeneration),
        error => console.error('Replacing Ads error:', error)
      );
      if (inBrowserAdsEnabled) {
        adsModule.configureWebsiteAdsLifecycle(onCandidateChange);
      }
      documentObserver = new MutationObserver(mutations => {
        scheduler?.requestMutations(getPublisherMutationRoots(mutations, resolveTextMutationRoot));
      });
      observePublisherMutations();
      // Content scripts use an isolated world; a history wrapper cannot observe page-world calls.
      routeInterval = setInterval(requestRouteScan, 1000);
    })
    .catch(error => console.error('Ads configuration error:', error));
};

const getSelectorRevision = (value: unknown): unknown =>
  value && typeof value === 'object' && 'revision' in value ? value.revision : undefined;

const startAdsReplacement = () => {
  if (IS_DEV_ENV) {
    console.info('[Temple Ads] content-script-start', {
      hostname: window.location.hostname,
      visibility: document.visibilityState
    });
  }
  updateAdsActionTriggers();
  browser.storage.local.onChanged.addListener(changes => {
    if (
      WEBSITES_ADS_ENABLED in changes ||
      AI_CHATBOT_ADS_ENABLED in changes ||
      AI_CHATBOT_ADS_ENABLED_DOMAINS_STORAGE_KEY in changes ||
      ADS_VIEWER_DATA_STORAGE_KEY in changes
    ) {
      updateAdsActionTriggers();
    }
    if (AD_SELECTOR_REFRESH_STORAGE_KEY in changes) {
      if (websiteAdsRoute.type !== 'generic') return;
      const { oldValue, newValue } = changes[AD_SELECTOR_REFRESH_STORAGE_KEY];
      if (getSelectorRevision(oldValue) === getSelectorRevision(newValue)) return;
      ++selectorGeneration;
      activeAdsModule?.setWebsiteSelectorRules({ revision: '', selectors: [], disabled: true, genericDisabled: false });
      clearRulesCache();
      scheduler?.request(undefined, 0);
    }
  });
  window.addEventListener('popstate', requestRouteScan);
  window.addEventListener('hashchange', requestRouteScan);
  document.addEventListener('yt-navigate-finish', () => {
    requestRouteScan();
    if (
      websiteAdsEnabled &&
      (activeAdsModule?.isYoutubeHomePage() ||
        activeAdsModule?.isYoutubeSearchPage() ||
        activeAdsModule?.isYoutubeWatchPage())
    ) {
      scheduler?.request(undefined, 0);
    }
  });
  window.addEventListener('pagehide', () => {
    pageIsActive = false;
    ++generation;
    stopAdsActionTriggers();
    websiteAdsEnabled = false;
    chatbotAdsEnabled = false;
    activeAdsModule?.restoreWebsiteAds();
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    pageIsActive = true;
    updateAdsActionTriggers();
  });
};

const scanIsCurrent = (scanGeneration: number, href: string) =>
  pageIsActive &&
  generation === scanGeneration &&
  window.location.href === href &&
  document.visibilityState !== 'hidden';

const scanAds = async (request: AdsScanRequest, scanGeneration: number) => {
  const href = window.location.href;
  if (!scanIsCurrent(scanGeneration, href)) return;
  const now = Date.now();
  if (now >= nextRulesRefreshAt) {
    nextRulesRefreshAt = now + AD_RULES_REFRESH_INTERVAL;
    void browser.runtime
      .sendMessage<{ type: ContentScriptType.RefreshAdSelectors }, SelectorRefreshResult>({
        type: ContentScriptType.RefreshAdSelectors
      })
      .then(result => {
        if (IS_DEV_ENV) {
          if (result.status === 'partial' || result.status === 'failure') {
            console.warn('[Temple Ads] selector-refresh', result);
          } else {
            console.info('[Temple Ads] selector-refresh', result);
          }
        }
      })
      .catch(error => console.error('[Temple Ads] selector-refresh-message-error', error));
  }
  const adsModule = await importExtensionAdsModule();
  if (!scanIsCurrent(scanGeneration, href)) return;
  if (routeKey !== href) {
    routeKey = href;
    observedRouteKey = href;
    adsModule.restoreWebsiteAds();
    restoreFeedAds();
    if (websiteAdsEnabled) adsModule.configureWebsiteAdsLifecycle(onCandidateChange);
    request = {};
  }
  if (websiteAdsEnabled) {
    await replaceWebsiteAds(request, scanGeneration, href);
  }
  if (chatbotAdsEnabled && scanIsCurrent(scanGeneration, href)) {
    await insertAiChatbotAds(scanGeneration, href);
  }
};

let selectorGeneration = 0;

const fetchAdsDisablingTimestamps = async () =>
  (await fetchFromStorage<StringRecord<number>>(ADS_DISABLING_TIMESTAMPS_STORAGE_KEY)) ?? {};
const shouldEnableChatbotAds = async (domain: string, timeout: number) => {
  const { [domain]: disabledAt = 0 } = await fetchAdsDisablingTimestamps();

  return (await checkIfShouldReplaceAiChatAds()) && disabledAt + timeout <= Date.now();
};
const disableAdsTemporarily = async (subkey: string) =>
  putToStorage(ADS_DISABLING_TIMESTAMPS_STORAGE_KEY, {
    ...(await fetchAdsDisablingTimestamps()),
    [subkey]: Date.now()
  });

const insertAiChatbotAds = async (scanGeneration: number, href: string) => {
  try {
    const { isChatgptChatPage, startChatgptChatAdsFlow } = await importExtensionAdsModule();
    let adsActionsResult: PromiseSettledResult<void>[] = [];

    if (
      isChatgptChatPage() &&
      (await shouldEnableChatbotAds(CHATGPT_DOMAIN, 24 * 3600 * 1000)) &&
      scanIsCurrent(scanGeneration, href)
    ) {
      adsActionsResult = await startChatgptChatAdsFlow(() => disableAdsTemporarily(CHATGPT_DOMAIN));
    }

    adsActionsResult.forEach(
      (result: PromiseSettledResult<void>) =>
        void (result.status === 'rejected' && console.error('Replacing an ad error:', result.reason))
    );
  } catch (error) {
    console.error('Replacing Ads error:', error);
  }
};

const replaceWebsiteAds = async (request: AdsScanRequest, scanGeneration: number, href: string) => {
  try {
    const adsModule = await importExtensionAdsModule();
    const {
      getAdsActions,
      executeAdsActions,
      isYoutubeHomePage,
      startYoutubeHomeAdsFlow,
      isYoutubeSearchPage,
      isYoutubeWatchPage,
      isChatgptChatPage,
      startYoutubeSearchAdsFlow,
      startYoutubeWatchAdsFlow
    } = adsModule;
    let adsActionsResult: PromiseSettledResult<void>[] = [];

    if (!scanIsCurrent(scanGeneration, href) || !websiteAdsEnabled || isChatgptChatPage()) {
      return;
    }

    const revisionGeneration = selectorGeneration;
    const adsRules = websiteAdsRoute.type === 'generic' ? await getRulesFromContentScript(href) : undefined;
    if (!scanIsCurrent(scanGeneration, href) || revisionGeneration !== selectorGeneration) return;
    if (adsRules) {
      adsModule.setWebsiteSelectorRules(adsRules);
      observePublisherMutations(adsRules.protectedSelectors);
    }
    // Older ads builds accept no scope and reconcile all placements.
    const reconcile: (roots?: HTMLElement[]) => void = adsModule.reconcileWebsiteAds;
    reconcile(request.roots);

    const canInsertWebsiteAds = () => websiteAdsEnabled && scanIsCurrent(scanGeneration, href);
    // Older ads builds accept no guard. The YouTube lifecycle fix uses the updated package.
    const startYoutubeFlow = (start: (canInsert: () => boolean) => Promise<PromiseSettledResult<void>[]>) =>
      start(canInsertWebsiteAds);
    if (websiteAdsRoute.type === 'feed') {
      adsActionsResult = await replaceFeedAds(websiteAdsRoute.options, executeAdsActions, href, request.roots);
    } else if (isYoutubeHomePage()) {
      adsActionsResult = await startYoutubeFlow(startYoutubeHomeAdsFlow);
    } else if (isYoutubeSearchPage()) {
      adsActionsResult = await startYoutubeFlow(startYoutubeSearchAdsFlow);
    } else if (isYoutubeWatchPage()) {
      adsActionsResult = await startYoutubeFlow(startYoutubeWatchAdsFlow);
    } else if (adsRules && !adsRules.disabled && adsRules.selectors.length) {
      const adsActions = await getAdsActions(adsRules, request);
      if (!scanIsCurrent(scanGeneration, href) || revisionGeneration !== selectorGeneration) {
        if (IS_DEV_ENV) {
          console.info('[Temple Ads] scan-discarded', {
            scanGeneration,
            generation,
            revisionGeneration,
            selectorGeneration,
            visibility: document.visibilityState
          });
        }
        return;
      }
      adsActionsResult = await executeAdsActions(adsActions);
    }
    adsActionsResult.forEach(
      (result: PromiseSettledResult<void>) =>
        void (result.status === 'rejected' && console.error('Replacing an ad error:', result.reason))
    );
  } catch (error) {
    console.error('Replacing Ads error:', error);
  }
};

runWhenDocumentIsActive(() => {
  startPixelTag();
  startAdsReplacement();
});
