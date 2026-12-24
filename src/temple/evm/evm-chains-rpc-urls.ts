import { fetchFromStorage, fetchManyFromStorage, putManyToStorage, putToStorage } from 'lib/storage';
import { EVM_DEFAULT_NETWORKS, type StoredEvmNetwork } from 'temple/networks';

import { migrateEvmChainsActiveRpcUrls, migrateEvmChainsAllRpcUrls } from './deprecated-rpc-urls';

export const EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY = 'evmChainsRpcUrls';
const EVM_CHAINS_ACTIVE_RPC_URLS_STORAGE_KEY = 'activeEvmChainsRpcUrls';

export type ChainsActiveRpcUrls = Partial<StringRecord>;
export type ChainsAllRpcUrls = Partial<StringRecord<string[]>>;

const DEFAULT_CHAINS_ALL_RPC_URLS = EVM_DEFAULT_NETWORKS.reduce<ChainsAllRpcUrls>((acc, { chainId, rpcBaseURL }) => {
  const previousChainRpcs = acc[chainId];
  if (previousChainRpcs) {
    previousChainRpcs.push(rpcBaseURL);
  } else {
    acc[chainId] = [rpcBaseURL];
  }

  return acc;
}, {});

const DEFAULT_CHAINS_ACTIVE_RPC_URLS = EVM_DEFAULT_NETWORKS.reduce<ChainsActiveRpcUrls>(
  (acc, { chainId, rpcBaseURL }) => {
    if (!acc[chainId]) {
      acc[chainId] = rpcBaseURL;
    }

    return acc;
  },
  {}
);

const areRpcUrlMapsEqual = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

const DEPRECATED_KOLIBRIO_RPC_URLS_MIGRATED_STORAGE_KEY = 'deprecatedKolibrioEvmRpcUrlsMigrated';

interface EvmRpcUrlsStorage {
  [EVM_CHAINS_ACTIVE_RPC_URLS_STORAGE_KEY]: ChainsActiveRpcUrls;
  [EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY]: ChainsAllRpcUrls;
}

export const migrateDeprecatedEvmRpcUrls = async (customEvmNetworks?: StoredEvmNetwork[]) => {
  if (await fetchFromStorage<boolean>(DEPRECATED_KOLIBRIO_RPC_URLS_MIGRATED_STORAGE_KEY)) return;

  const {
    [EVM_CHAINS_ACTIVE_RPC_URLS_STORAGE_KEY]: storedActiveRpcUrls,
    [EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY]: storedAllRpcUrls
  } = await fetchManyFromStorage<keyof EvmRpcUrlsStorage, EvmRpcUrlsStorage>([
    EVM_CHAINS_ACTIVE_RPC_URLS_STORAGE_KEY,
    EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY
  ]);

  const valuesToStore: Record<string, unknown> = {
    [DEPRECATED_KOLIBRIO_RPC_URLS_MIGRATED_STORAGE_KEY]: true
  };

  if (storedAllRpcUrls) {
    const migratedAllRpcUrls = migrateEvmChainsAllRpcUrls(storedAllRpcUrls, customEvmNetworks);
    if (!areRpcUrlMapsEqual(storedAllRpcUrls, migratedAllRpcUrls)) {
      valuesToStore[EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY] = migratedAllRpcUrls;
    }
  }

  if (storedActiveRpcUrls) {
    const migratedActiveRpcUrls = migrateEvmChainsActiveRpcUrls(storedActiveRpcUrls, customEvmNetworks);
    if (!areRpcUrlMapsEqual(storedActiveRpcUrls, migratedActiveRpcUrls)) {
      valuesToStore[EVM_CHAINS_ACTIVE_RPC_URLS_STORAGE_KEY] = migratedActiveRpcUrls;
    }
  }

  await putManyToStorage(valuesToStore);
};

export const getEvmChainsAllRpcUrls = async () =>
  (await fetchFromStorage<ChainsAllRpcUrls>(EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY)) ?? DEFAULT_CHAINS_ALL_RPC_URLS;

export const setEvmChainsAllRpcUrls = (urls: ChainsAllRpcUrls) =>
  putToStorage(EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY, urls);

export const getEvmChainsActiveRpcUrls = async () =>
  (await fetchFromStorage<ChainsActiveRpcUrls>(EVM_CHAINS_ACTIVE_RPC_URLS_STORAGE_KEY)) ??
  DEFAULT_CHAINS_ACTIVE_RPC_URLS;

export const setEvmChainsActiveRpcUrls = (urls: ChainsActiveRpcUrls) =>
  putToStorage(EVM_CHAINS_ACTIVE_RPC_URLS_STORAGE_KEY, urls);
