import browser from 'webextension-polyfill';

import type { ResolvedAdSelectors } from 'lib/ads/import-extension-ads-module';
import { ContentScriptType } from 'lib/constants';
import { IS_DEV_ENV } from 'lib/env';

interface SelectorRequest {
  type: ContentScriptType.ResolveAdSelectors;
  href: string;
}

let cache: { href: string; response: Promise<ResolvedAdSelectors> } | undefined;

const requestRules = async (href: string): Promise<ResolvedAdSelectors> => {
  const rules = await browser.runtime.sendMessage<SelectorRequest, ResolvedAdSelectors | undefined>({
    type: ContentScriptType.ResolveAdSelectors,
    href
  });
  if (!rules) throw new Error('No resolved ad selectors returned');
  if (IS_DEV_ENV) {
    console.info('[Temple Ads] selectors-resolved', {
      hostname: new URL(href).hostname,
      revision: rules.revision,
      disabled: rules.disabled,
      genericDisabled: rules.genericDisabled,
      selectorCount: rules.selectors.length,
      templeSelectors: rules.selectors
        .filter(rule => rule.origins.some(origin => origin.feedId === 'temple'))
        .map(rule => rule.selector)
    });
  }
  return rules;
};

export const getRulesFromStorage = (href: string): Promise<ResolvedAdSelectors> => {
  if (cache?.href === href) return cache.response;
  const response = requestRules(href).catch(error => {
    if (cache?.response === response) clearRulesCache();
    throw error;
  });
  cache = { href, response };
  return response;
};

export const clearRulesCache = (): void => {
  cache = undefined;
};
