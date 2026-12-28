import { ETHEREUM_MAINNET_CHAIN_ID, ETHERLINK_MAINNET_CHAIN_ID } from 'lib/temple/types';

import { DEFAULT_RPC_INDEX, ETHERLINK_RPC_URL, EVM_FALLBACK_RPC_URLS } from '../networks';

import { getViemTransportForNetwork } from './utils';

interface InstantiatedTransport {
  config: { type: string };
  value?: {
    url?: string;
    transports?: InstantiatedTransport[];
  };
}

const instantiateTransport = (chainId: number, rpcBaseURL: string) =>
  getViemTransportForNetwork({ chainId, rpcBaseURL })({} as never) as InstantiatedTransport;

const getTransportUrls = (transport: InstantiatedTransport): string[] => {
  if (transport.config.type === 'fallback') {
    return (transport.value?.transports ?? []).flatMap(getTransportUrls);
  }

  return transport.value?.url ? [transport.value.url] : [];
};

describe('getViemTransportForNetwork', () => {
  const ethereumDefaultRpcUrl = EVM_FALLBACK_RPC_URLS[ETHEREUM_MAINNET_CHAIN_ID][DEFAULT_RPC_INDEX];
  const ethereumFallbacks = EVM_FALLBACK_RPC_URLS[ETHEREUM_MAINNET_CHAIN_ID];

  it('enables fallbacks for the current default RPC URL', () => {
    const transport = instantiateTransport(ETHEREUM_MAINNET_CHAIN_ID, ethereumDefaultRpcUrl);

    expect(transport.config.type).toBe('fallback');
    expect(getTransportUrls(transport)).toEqual(ethereumFallbacks);
  });

  it('keeps a custom RPC URL on a single transport', () => {
    const customRpcUrl = 'https://custom.example/rpc';
    const transport = instantiateTransport(ETHEREUM_MAINNET_CHAIN_ID, customRpcUrl);

    expect(transport.config.type).toBe('http');
    expect(getTransportUrls(transport)).toEqual([customRpcUrl]);
  });

  it('keeps a user-selected Kolibrio RPC URL on a single transport', () => {
    const kolibrioRpcUrl = 'https://eth-rpc.kolibr.io?api_key=test&rev_recv=0xabc';
    const transport = instantiateTransport(ETHEREUM_MAINNET_CHAIN_ID, kolibrioRpcUrl);

    expect(transport.config.type).toBe('http');
    expect(getTransportUrls(transport)).toEqual([kolibrioRpcUrl]);
  });

  it('keeps a chain with no fallback list on a single transport', () => {
    const transport = instantiateTransport(ETHERLINK_MAINNET_CHAIN_ID, ETHERLINK_RPC_URL);

    expect(transport.config.type).toBe('http');
    expect(getTransportUrls(transport)).toEqual([ETHERLINK_RPC_URL]);
  });
});
