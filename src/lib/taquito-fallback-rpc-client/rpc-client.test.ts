import { HttpResponseError, STATUS_CODE } from '@taquito/http-utils';
import { BlockHeaderResponse, RPCSimulateOperationParam } from '@taquito/rpc';

import { FastRpcClient } from '../taquito-fast-rpc';

import { DEFAULT_PREFERRED_NODE_RECHECK_MS, DEFAULT_STALE_RPC_COOLDOWN_MS } from './head-freshness';

import { FallbackRpcClient } from '.';

const URL_A = 'https://rpc-a.test';
const URL_B = 'https://rpc-b.test';
const URL_C = 'https://rpc-c.test';
const INTERVAL_MS = 10_000;
const COOLDOWN_MS = DEFAULT_STALE_RPC_COOLDOWN_MS;
const PREFERRED_RECHECK_MS = DEFAULT_PREFERRED_NODE_RECHECK_MS;
const START = 1_700_000_000_000;

interface RpcStats {
  probes: number;
  balances: number;
  headers: number;
  blocks: number;
  simulates: number;
  adopted: BlockHeaderResponse[];
}

interface NodeBehavior {
  level?: number;
  /** How far this head's timestamp sits behind `now`. Mutable via the returned `lags` map. */
  lagMs?: number;
  timestampMs?: (now: number) => number;
  probeFails?: boolean;
  balance?: () => Promise<string>;
  header?: () => Promise<BlockHeaderResponse>;
  simulate?: () => Promise<unknown>;
}

const makeHeader = (level: number, timestampMs: number, hash = `hash-${level}`): BlockHeaderResponse => ({
  protocol: 'Proto',
  chain_id: 'Net',
  hash,
  level,
  proto: 1,
  predecessor: 'pred',
  timestamp: new Date(timestampMs).toISOString(),
  validation_pass: 4,
  operations_hash: 'ops',
  fitness: ['01'],
  context: 'ctx',
  content: {
    command: 'activate',
    hash: 'content',
    fitness: ['01'],
    protocol_parameters: '00'
  },
  proof_of_work_nonce: 'nonce',
  signature: 'sig'
});

const createHarness = (behavior?: Partial<Record<string, NodeBehavior>>, urls = [URL_A, URL_B]) => {
  let now = START;
  const events: string[] = [];
  const levels: Record<string, number> = {};
  const lags: Record<string, number> = {};
  for (const url of urls) {
    levels[url] = behavior?.[url]?.level ?? 1_000;
    lags[url] = behavior?.[url]?.lagMs ?? 0;
  }
  const stats = new Map<string, RpcStats>();

  const clients = urls.map(url => {
    const row: RpcStats = { probes: 0, balances: 0, headers: 0, blocks: 0, simulates: 0, adopted: [] };
    stats.set(url, row);

    const client = {
      getRpcUrl: () => url,
      refreshInterval: INTERVAL_MS,
      adoptHeader: (header: BlockHeaderResponse) => {
        row.adopted.push(header);
      },
      getBalance: async () => {
        row.balances += 1;
        events.push(`balance:${url}`);
        const custom = behavior?.[url]?.balance;
        if (custom) {
          return custom();
        }

        return '1';
      },
      getBlockHeader: async () => {
        row.headers += 1;
        events.push(`header:${url}`);
        const custom = behavior?.[url]?.header;
        if (custom) {
          return custom();
        }

        return makeHeader(levels[url], now);
      },
      getBlock: async () => {
        row.blocks += 1;

        return {
          hash: `block-${levels[url]}`,
          header: { level: levels[url], timestamp: new Date(now).toISOString() }
        };
      },
      simulateOperation: async () => {
        row.simulates += 1;
        events.push(`simulate:${url}`);
        const custom = behavior?.[url]?.simulate;
        if (custom) {
          return custom();
        }

        return [];
      }
    };

    return client as unknown as FastRpcClient;
  });

  const rpc = new FallbackRpcClient(urls, {
    now: () => now,
    healthCheckIntervalMs: INTERVAL_MS,
    cooldownMs: COOLDOWN_MS,
    preferredRecheckMs: PREFERRED_RECHECK_MS,
    clients,
    fetchHead: async client => {
      const url = client.getRpcUrl();
      const row = stats.get(url);
      if (row) {
        row.probes += 1;
      }
      events.push(`probe:${url}`);

      if (behavior?.[url]?.probeFails) {
        throw new Error(`probe failed ${url}`);
      }

      const timestampMs = behavior?.[url]?.timestampMs?.(now) ?? now - (lags[url] ?? 0);

      return makeHeader(levels[url] ?? 0, timestampMs);
    }
  });

  return {
    rpc,
    stats,
    events,
    levels,
    lags,
    advance: (ms: number) => {
      now += ms;
    }
  };
};

const row = (stats: Map<string, RpcStats>, url: string) => {
  const found = stats.get(url);
  if (!found) {
    throw new Error(`Missing stats for ${url}`);
  }

  return found;
};

describe('FallbackRpcClient head freshness', () => {
  it('switches to the first node whose head is more than 150s newer', async () => {
    const { rpc, stats, events } = createHarness({
      [URL_A]: { lagMs: 151_000 },
      [URL_B]: { lagMs: 0 }
    });

    await rpc.getBalance('tz1');

    expect(events.indexOf(`probe:${URL_B}`)).toBeGreaterThan(events.indexOf(`probe:${URL_A}`));
    expect(row(stats, URL_A).balances).toBe(0);
    expect(row(stats, URL_B).balances).toBe(1);
    expect(rpc.getRpcUrl()).toBe(URL_B);
  });

  it('asks the later nodes only after an earlier one is not new enough', async () => {
    const { rpc, stats } = createHarness(
      {
        [URL_A]: { lagMs: 400_000 },
        [URL_B]: { lagMs: 300_000 },
        [URL_C]: { lagMs: 0 }
      },
      [URL_A, URL_B, URL_C]
    );

    await rpc.getBalance('tz1');

    expect(row(stats, URL_B).probes).toBe(1);
    expect(row(stats, URL_C).probes).toBe(1);
    expect(row(stats, URL_C).balances).toBe(1);
    expect(rpc.getRpcUrl()).toBe(URL_C);
  });

  it('stops asking once a node is new enough', async () => {
    const { rpc, stats } = createHarness(
      {
        [URL_A]: { lagMs: 200_000 },
        [URL_B]: { lagMs: 0 },
        [URL_C]: { lagMs: 0 }
      },
      [URL_A, URL_B, URL_C]
    );

    await rpc.getBalance('tz1');

    expect(row(stats, URL_B).balances).toBe(1);
    expect(row(stats, URL_C).probes).toBe(0);
    expect(rpc.getRpcUrl()).toBe(URL_B);
  });

  it('stays and does not ask again for 60s when no other head is 150s newer', async () => {
    const { rpc, stats, advance } = createHarness({
      [URL_A]: { lagMs: 400_000 },
      [URL_B]: { lagMs: 300_000 }
    });

    await rpc.getBalance('tz1');

    expect(row(stats, URL_B).probes).toBe(1);
    expect(row(stats, URL_A).balances).toBe(1);
    expect(rpc.getRpcUrl()).toBe(URL_A);

    advance(INTERVAL_MS);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_B).probes).toBe(1);
    expect(row(stats, URL_A).balances).toBe(2);

    advance(COOLDOWN_MS - INTERVAL_MS);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_B).probes).toBe(2);
    expect(rpc.getRpcUrl()).toBe(URL_A);
  });

  it('keeps using a node whose head is not yet 150s behind the clock', async () => {
    const { rpc, stats } = createHarness({
      [URL_A]: { lagMs: 150_000 },
      [URL_B]: { level: 9_000 }
    });

    await rpc.getBalance('tz1');

    expect(row(stats, URL_B).probes).toBe(0);
    expect(row(stats, URL_A).balances).toBe(1);
    expect(rpc.getRpcUrl()).toBe(URL_A);
  });

  it('still calls the current node when a newer node fails the request', async () => {
    const { rpc, stats } = createHarness({
      [URL_A]: { lagMs: 151_000 },
      [URL_B]: {
        balance: async () => {
          throw new Error('socket hang up');
        }
      }
    });

    await expect(rpc.getBalance('tz1')).resolves.toBe('1');
    expect(row(stats, URL_B).balances).toBe(1);
    expect(row(stats, URL_A).balances).toBe(1);
  });

  it('stays when the other probe fails, and never throws for a lone stale node', async () => {
    const stale = createHarness({
      [URL_A]: { lagMs: 151_000 },
      [URL_B]: { probeFails: true }
    });

    await expect(stale.rpc.getBalance('tz1')).resolves.toBe('1');
    expect(row(stale.stats, URL_A).balances).toBe(1);
    expect(row(stale.stats, URL_B).balances).toBe(0);

    const client = {
      getRpcUrl: () => URL_A,
      refreshInterval: INTERVAL_MS,
      adoptHeader: () => undefined,
      getBalance: async () => '1'
    } as unknown as FastRpcClient;
    const rpc = new FallbackRpcClient([URL_A], {
      now: () => START,
      healthCheckIntervalMs: INTERVAL_MS,
      cooldownMs: COOLDOWN_MS,
      clients: [client],
      fetchHead: async () => makeHeader(500, START - 151_000)
    });

    await expect(rpc.getBalance('tz1')).resolves.toBe('1');
  });

  it('returns to index 0 about every 5 minutes once that head has caught up', async () => {
    const { rpc, stats, lags, advance } = createHarness({
      [URL_A]: { lagMs: 200_000 }
    });

    await rpc.getBalance('tz1');
    expect(rpc.getRpcUrl()).toBe(URL_B);
    lags[URL_A] = 0;

    advance(PREFERRED_RECHECK_MS - INTERVAL_MS);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_A).probes).toBe(1);
    expect(rpc.getRpcUrl()).toBe(URL_B);

    advance(INTERVAL_MS);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_A).probes).toBe(2);
    expect(row(stats, URL_A).balances).toBe(1);
    expect(rpc.getRpcUrl()).toBe(URL_A);
  });

  it('does not return to index 0 while that head is still behind the clock', async () => {
    const { rpc, stats, advance } = createHarness({
      [URL_A]: { lagMs: 200_000 }
    });

    await rpc.getBalance('tz1');
    advance(PREFERRED_RECHECK_MS);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_A).probes).toBe(2);
    expect(rpc.getRpcUrl()).toBe(URL_B);
  });

  it('reuses a probed head header instead of requesting it again', async () => {
    const { rpc, stats, events, advance } = createHarness();

    const header = await rpc.getBlockHeader();

    expect(header.level).toBe(1_000);
    expect(header.hash).toBe('hash-1000');
    expect(row(stats, URL_A).probes).toBe(1);
    expect(row(stats, URL_A).headers).toBe(0);
    expect(row(stats, URL_A).adopted).toEqual([header, header]);
    expect(events).not.toContain(`header:${URL_A}`);

    advance(INTERVAL_MS - 1);
    await rpc.getBlockHeader();

    expect(row(stats, URL_A).probes).toBe(1);
    expect(row(stats, URL_B).probes).toBe(0);
  });

  it('reuses a head observed by getBlock for the next freshness check', async () => {
    const { rpc, stats, advance } = createHarness();

    await rpc.getBalance('tz1');
    advance(INTERVAL_MS / 2);
    await rpc.getBlock();
    advance(INTERVAL_MS / 2);
    await rpc.getBalance('tz1');

    expect(row(stats, URL_A).blocks).toBe(1);
    expect(row(stats, URL_A).probes).toBe(1);
    expect(row(stats, URL_B).probes).toBe(0);
  });

  it('checks freshness before building an operation and before reading the branch', async () => {
    const behind = createHarness({
      [URL_A]: { level: 100, lagMs: 151_000 },
      [URL_B]: { level: 200 }
    });

    await behind.rpc.simulateOperation({} as RPCSimulateOperationParam);

    const simulateAt = behind.events.indexOf(`simulate:${URL_B}`);
    expect(simulateAt).toBeGreaterThan(behind.events.indexOf(`probe:${URL_B}`));
    expect(row(behind.stats, URL_A).simulates).toBe(0);
    expect(behind.rpc.getRpcUrl()).toBe(URL_B);

    const branch = createHarness();
    const header = await branch.rpc.getBlockHeader({ block: 'head~2' });

    expect(header.level).toBe(1_000);
    expect(branch.events.indexOf(`header:${URL_A}`)).toBeGreaterThan(branch.events.indexOf(`probe:${URL_A}`));
    expect(branch.events).not.toContain(`probe:${URL_B}`);
  });

  it('still falls back on an HTML body and still refuses counter errors', async () => {
    const html = createHarness({
      [URL_A]: {
        balance: async () => '<html><body>gateway</body></html>'
      }
    });

    await expect(html.rpc.getBalance('tz1')).resolves.toBe('1');
    expect(row(html.stats, URL_B).balances).toBe(1);

    const counter = createHarness({
      [URL_A]: {
        balance: async () => {
          throw new HttpResponseError('counter_in_the_past', STATUS_CODE.INTERNAL_SERVER_ERROR, 'error', '[]', URL_A);
        }
      }
    });

    await expect(counter.rpc.getBalance('tz1')).rejects.toThrow('counter_in_the_past');
    expect(row(counter.stats, URL_B).balances).toBe(0);
  });
});
