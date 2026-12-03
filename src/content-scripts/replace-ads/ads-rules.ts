import browser from 'webextension-polyfill';

import { importExtensionAdsModule } from 'lib/ads/import-extension-ads-module';
import type { SelectorStorage } from 'lib/ads/selector-feeds';
import { getOfflineSelectorStorage } from 'lib/ads/selector-snapshot';
import { ContentScriptType } from 'lib/constants';
import { IS_DEV_ENV } from 'lib/env';

interface CachedSelectorStorage {
  snapshot: SelectorStorage['snapshot'];
  source: 'stored' | 'offline';
}

let cache: Promise<CachedSelectorStorage> | undefined;
let cacheGeneration = 0;
type ResolvedSelectors = ReturnType<Awaited<ReturnType<typeof importExtensionAdsModule>>['resolveSelectorSnapshot']>;
let effective: { key: string; value: ResolvedSelectors } | undefined;

export const getRulesFromStorage = async (locationOrHref: Location | string): Promise<ResolvedSelectors> => {
  const generation = cacheGeneration;
  const href = typeof locationOrHref === 'string' ? locationOrHref : locationOrHref.href;
  const { resolveSelectorSnapshot, setWebsiteSelectorRules, SELECTOR_SCHEMA_VERSION, SELECTOR_PARSER_VERSION } =
    await importExtensionAdsModule();
  if (generation !== cacheGeneration) return getRulesFromStorage(href);
  const { snapshot, source } = await (cache ??= (async (): Promise<CachedSelectorStorage> => {
    const stored = await browser.runtime
      .sendMessage<{ type: ContentScriptType.GetAdSelectorSnapshot }, SelectorStorage['snapshot'] | undefined>({
        type: ContentScriptType.GetAdSelectorSnapshot
      })
      .catch(error => {
        console.error('[Temple Ads] selector-snapshot-message-error', error);
        return undefined;
      });
    if (stored?.schemaVersion === SELECTOR_SCHEMA_VERSION && stored.parserVersion === SELECTOR_PARSER_VERSION) {
      return { snapshot: stored, source: 'stored' };
    }
    return { snapshot: (await getOfflineSelectorStorage()).snapshot, source: 'offline' };
  })());
  if (generation !== cacheGeneration) return getRulesFromStorage(href);
  const key = `${snapshot.revision}:${href}`;
  if (effective?.key !== key) {
    effective = { key, value: resolveSelectorSnapshot(snapshot, href) };
    if (IS_DEV_ENV) {
      console.info('[Temple Ads] selectors-resolved', {
        hostname: new URL(href).hostname,
        source,
        revision: effective.value.revision,
        overrideRevision: snapshot.overrideRevision,
        disabled: effective.value.disabled,
        genericDisabled: effective.value.genericDisabled,
        selectorCount: effective.value.selectors.length,
        templeSelectors: effective.value.selectors
          .filter(rule => rule.origins.some(origin => origin.feedId === 'temple'))
          .map(rule => rule.selector)
      });
    }
  }
  setWebsiteSelectorRules(effective.value);
  return effective.value;
};

export const clearRulesCache = () => {
  cacheGeneration++;
  cache = undefined;
  effective = undefined;
};
