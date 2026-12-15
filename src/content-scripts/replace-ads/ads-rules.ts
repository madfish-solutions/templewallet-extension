import browser from 'webextension-polyfill';

import type { AdSelectorCacheState, ResolvedAdSelectors } from 'lib/ads/import-extension-ads-module';
import { ContentScriptType } from 'lib/constants';
import { IS_DEV_ENV } from 'lib/env';

interface SelectorForLogging {
  selector: string;
  origins: { feedId: string }[];
}

interface SelectorRequest {
  type: ContentScriptType.ResolveAdSelectors;
  href: string;
  cached: AdSelectorCacheState[];
}

let cache: { href: string; response: Promise<ResolvedAdSelectors> } | undefined;
let resolved: { hostname: string; variants: ResolvedAdSelectors[] } | undefined;

const requestRules = async (href: string, variants: ResolvedAdSelectors[]): Promise<ResolvedAdSelectors> => {
  const cached = variants.map(({ revision, disabled, genericDisabled }) => ({ revision, disabled, genericDisabled }));
  const result = await browser.runtime.sendMessage<
    SelectorRequest,
    ResolvedAdSelectors | AdSelectorCacheState | undefined
  >({
    type: ContentScriptType.ResolveAdSelectors,
    href,
    cached
  });
  if (!result) throw new Error('No resolved ad selectors returned');
  if (!('selectors' in result)) {
    const rules = variants.find(
      variant =>
        variant.revision === result.revision &&
        variant.disabled === result.disabled &&
        variant.genericDisabled === result.genericDisabled
    );
    if (!rules) throw new Error('No cached ad selectors match the resolved page configuration');
    return rules;
  }
  if (IS_DEV_ENV) {
    const selectors: SelectorForLogging[] = result.selectors;
    console.info('[Temple Ads] selectors-resolved', {
      hostname: new URL(href).hostname,
      revision: result.revision,
      disabled: result.disabled,
      genericDisabled: result.genericDisabled,
      selectorCount: selectors.length,
      templeSelectors: selectors
        .filter(rule => rule.origins.some(origin => origin.feedId === 'temple'))
        .map(rule => rule.selector)
    });
  }
  return result;
};

export const getRulesFromStorage = async (href: string): Promise<ResolvedAdSelectors> => {
  if (cache?.href === href) return cache.response;
  const { hostname } = new URL(href);
  const variants = resolved?.hostname === hostname ? resolved.variants : [];
  const request = { href, response: requestRules(href, variants) };
  cache = request;
  try {
    const rules = await request.response;
    if (cache === request && !variants.includes(rules)) {
      resolved = { hostname, variants: variants[0]?.revision === rules.revision ? [...variants, rules] : [rules] };
    }
    return rules;
  } catch (error) {
    if (cache === request) cache = undefined;
    throw error;
  }
};

export const clearRulesCache = (): void => {
  cache = undefined;
  resolved = undefined;
};
