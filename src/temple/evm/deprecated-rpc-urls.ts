import { uniq } from 'lodash';

import { EVM_DEFAULT_NETWORKS, type StoredEvmNetwork } from 'temple/networks';

import type { ChainsActiveRpcUrls, ChainsAllRpcUrls } from './evm-chains-rpc-urls';

const KOLIBRIO_RPC_HOST = 'kolibr.io';

export const isDeprecatedKolibrioRpcUrl = (rpcUrl: string) => {
  try {
    const { hostname } = new URL(rpcUrl);
    return hostname.endsWith(KOLIBRIO_RPC_HOST);
  } catch {
    return false;
  }
};

const getDefaultEvmRpcUrl = (chainId: number) =>
  EVM_DEFAULT_NETWORKS.find(network => network.chainId === chainId)?.rpcBaseURL;

const getCustomEvmRpcUrls = (customEvmNetworks: StoredEvmNetwork[] | undefined) =>
  new Set((customEvmNetworks ?? []).map(network => network.rpcBaseURL));

const shouldReplaceKolibrioRpcUrl = (rpcUrl: string, customRpcUrls: Set<string>) =>
  isDeprecatedKolibrioRpcUrl(rpcUrl) && !customRpcUrls.has(rpcUrl);

export const migrateEvmChainsAllRpcUrls = (urls: ChainsAllRpcUrls, customEvmNetworks?: StoredEvmNetwork[]) => {
  const customRpcUrls = getCustomEvmRpcUrls(customEvmNetworks);
  const migrated: ChainsAllRpcUrls = {};

  for (const [chainId, rpcUrls] of Object.entries(urls)) {
    if (!rpcUrls) continue;

    const defaultUrl = getDefaultEvmRpcUrl(Number(chainId));
    const nextUrls = uniq(
      rpcUrls.flatMap(rpcUrl => {
        if (!shouldReplaceKolibrioRpcUrl(rpcUrl, customRpcUrls)) return [rpcUrl];
        return defaultUrl ? [defaultUrl] : [];
      })
    );

    if (nextUrls.length) migrated[chainId] = nextUrls;
    else if (defaultUrl) migrated[chainId] = [defaultUrl];
  }

  return migrated;
};

export const migrateEvmChainsActiveRpcUrls = (urls: ChainsActiveRpcUrls, customEvmNetworks?: StoredEvmNetwork[]) => {
  const customRpcUrls = getCustomEvmRpcUrls(customEvmNetworks);
  const migrated: ChainsActiveRpcUrls = {};

  for (const [chainId, rpcUrl] of Object.entries(urls)) {
    if (!rpcUrl) continue;

    if (!shouldReplaceKolibrioRpcUrl(rpcUrl, customRpcUrls)) {
      migrated[chainId] = rpcUrl;
      continue;
    }

    const defaultUrl = getDefaultEvmRpcUrl(Number(chainId));
    if (defaultUrl) migrated[chainId] = defaultUrl;
  }

  return migrated;
};
