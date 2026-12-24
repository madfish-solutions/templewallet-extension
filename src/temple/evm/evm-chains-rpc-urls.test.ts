import browser from 'webextension-polyfill';

import { ETHEREUM_MAINNET_CHAIN_ID } from 'lib/temple/types';

import { DEFAULT_RPC_INDEX, EVM_FALLBACK_RPC_URLS, type StoredEvmNetwork } from '../networks';
import { TempleChainKind } from '../types';

import {
  isDeprecatedKolibrioRpcUrl,
  migrateEvmChainsActiveRpcUrls,
  migrateEvmChainsAllRpcUrls
} from './deprecated-rpc-urls';
import {
  EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY,
  getEvmChainsActiveRpcUrls,
  getEvmChainsAllRpcUrls,
  migrateDeprecatedEvmRpcUrls
} from './evm-chains-rpc-urls';

const ACTIVE_RPC_URLS_STORAGE_KEY = 'activeEvmChainsRpcUrls';
const ethereumDefaultRpcUrl = EVM_FALLBACK_RPC_URLS[ETHEREUM_MAINNET_CHAIN_ID][DEFAULT_RPC_INDEX];
const kolibrioRpcUrl = 'https://eth-rpc.kolibr.io?api_key=test&rev_recv=0xabc';
const customKolibrioRpcUrl = 'https://eth-rpc.kolibr.io?rev_recv=0xuser';
const customRpcUrl = 'https://custom.example/rpc';
const customKolibrioNetwork: StoredEvmNetwork = {
  id: 'custom-kolibrio',
  name: 'Kolibrio',
  chain: TempleChainKind.EVM,
  chainId: ETHEREUM_MAINNET_CHAIN_ID,
  rpcBaseURL: customKolibrioRpcUrl,
  color: '#000000'
};

describe('deprecated Kolibrio RPC URL helpers', () => {
  it('matches Kolibrio hosts regardless of query params', () => {
    expect(isDeprecatedKolibrioRpcUrl(kolibrioRpcUrl)).toBe(true);
    expect(isDeprecatedKolibrioRpcUrl('https://bsc.kolibr.io')).toBe(true);
    expect(isDeprecatedKolibrioRpcUrl(ethereumDefaultRpcUrl)).toBe(false);
    expect(isDeprecatedKolibrioRpcUrl('not-a-url')).toBe(false);
  });

  it('replaces Kolibrio URLs in the all-RPC map with the current default', () => {
    expect(
      migrateEvmChainsAllRpcUrls({
        [ETHEREUM_MAINNET_CHAIN_ID]: [kolibrioRpcUrl, customRpcUrl]
      })
    ).toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: [ethereumDefaultRpcUrl, customRpcUrl]
    });
  });

  it('keeps a user-added Kolibrio URL in the all-RPC map', () => {
    expect(
      migrateEvmChainsAllRpcUrls(
        {
          [ETHEREUM_MAINNET_CHAIN_ID]: [kolibrioRpcUrl, customKolibrioRpcUrl]
        },
        [customKolibrioNetwork]
      )
    ).toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: [ethereumDefaultRpcUrl, customKolibrioRpcUrl]
    });
  });

  it('replaces a Kolibrio active URL and preserves a custom active URL', () => {
    expect(
      migrateEvmChainsActiveRpcUrls({
        [ETHEREUM_MAINNET_CHAIN_ID]: kolibrioRpcUrl
      })
    ).toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: ethereumDefaultRpcUrl
    });

    expect(
      migrateEvmChainsActiveRpcUrls({
        [ETHEREUM_MAINNET_CHAIN_ID]: customRpcUrl
      })
    ).toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: customRpcUrl
    });
  });

  it('keeps a user-added Kolibrio active URL', () => {
    expect(
      migrateEvmChainsActiveRpcUrls(
        {
          [ETHEREUM_MAINNET_CHAIN_ID]: customKolibrioRpcUrl
        },
        [customKolibrioNetwork]
      )
    ).toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: customKolibrioRpcUrl
    });
  });
});

describe('migrateDeprecatedEvmRpcUrls', () => {
  beforeEach(async () => {
    await browser.storage.local.clear();
  });

  it('rewrites stored Kolibrio RPC maps and keeps a custom active URL', async () => {
    await browser.storage.local.set({
      [EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY]: {
        [ETHEREUM_MAINNET_CHAIN_ID]: [kolibrioRpcUrl, customRpcUrl]
      },
      [ACTIVE_RPC_URLS_STORAGE_KEY]: {
        [ETHEREUM_MAINNET_CHAIN_ID]: customRpcUrl
      }
    });

    await migrateDeprecatedEvmRpcUrls();

    await expect(getEvmChainsAllRpcUrls()).resolves.toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: [ethereumDefaultRpcUrl, customRpcUrl]
    });
    await expect(getEvmChainsActiveRpcUrls()).resolves.toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: customRpcUrl
    });
  });

  it('keeps a stored user-added Kolibrio RPC URL', async () => {
    await browser.storage.local.set({
      [EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY]: {
        [ETHEREUM_MAINNET_CHAIN_ID]: [kolibrioRpcUrl, customKolibrioRpcUrl]
      },
      [ACTIVE_RPC_URLS_STORAGE_KEY]: {
        [ETHEREUM_MAINNET_CHAIN_ID]: customKolibrioRpcUrl
      }
    });

    await migrateDeprecatedEvmRpcUrls([customKolibrioNetwork]);

    await expect(getEvmChainsAllRpcUrls()).resolves.toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: [ethereumDefaultRpcUrl, customKolibrioRpcUrl]
    });
    await expect(getEvmChainsActiveRpcUrls()).resolves.toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: customKolibrioRpcUrl
    });
  });

  it('rewrites a stored Kolibrio active URL to the current default', async () => {
    await browser.storage.local.set({
      [EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY]: {
        [ETHEREUM_MAINNET_CHAIN_ID]: [kolibrioRpcUrl]
      },
      [ACTIVE_RPC_URLS_STORAGE_KEY]: {
        [ETHEREUM_MAINNET_CHAIN_ID]: kolibrioRpcUrl
      }
    });

    await migrateDeprecatedEvmRpcUrls();

    await expect(getEvmChainsActiveRpcUrls()).resolves.toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: ethereumDefaultRpcUrl
    });
    await expect(getEvmChainsAllRpcUrls()).resolves.toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: [ethereumDefaultRpcUrl]
    });
  });

  it('does not rewrite storage when reading RPC URLs', async () => {
    const storedAllRpcUrls = {
      [ETHEREUM_MAINNET_CHAIN_ID]: [kolibrioRpcUrl]
    };
    const storedActiveRpcUrls = {
      [ETHEREUM_MAINNET_CHAIN_ID]: kolibrioRpcUrl
    };

    await browser.storage.local.set({
      [EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY]: storedAllRpcUrls,
      [ACTIVE_RPC_URLS_STORAGE_KEY]: storedActiveRpcUrls
    });

    await expect(getEvmChainsAllRpcUrls()).resolves.toEqual(storedAllRpcUrls);
    await expect(getEvmChainsActiveRpcUrls()).resolves.toEqual(storedActiveRpcUrls);
  });

  it('does not rewrite Kolibrio URLs after the one-time migration', async () => {
    await migrateDeprecatedEvmRpcUrls();

    await browser.storage.local.set({
      [EVM_CHAINS_ALL_RPC_URLS_STORAGE_KEY]: {
        [ETHEREUM_MAINNET_CHAIN_ID]: [kolibrioRpcUrl]
      },
      [ACTIVE_RPC_URLS_STORAGE_KEY]: {
        [ETHEREUM_MAINNET_CHAIN_ID]: kolibrioRpcUrl
      }
    });

    await migrateDeprecatedEvmRpcUrls();

    await expect(getEvmChainsAllRpcUrls()).resolves.toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: [kolibrioRpcUrl]
    });
    await expect(getEvmChainsActiveRpcUrls()).resolves.toEqual({
      [ETHEREUM_MAINNET_CHAIN_ID]: kolibrioRpcUrl
    });
  });
});
