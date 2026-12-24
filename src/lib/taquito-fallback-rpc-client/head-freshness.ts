/** Many Tezos block intervals. Sits in the requested 2–3 minute range. */
export const DEFAULT_HEAD_STALE_THRESHOLD_MS = 150_000;

/** After a search finds no newer head, other nodes are not asked again for this long. */
export const DEFAULT_STALE_RPC_COOLDOWN_MS = 60_000;

/** While a backup node is in use, the preferred node (index 0) is checked about this often. */
export const DEFAULT_PREFERRED_NODE_RECHECK_MS = 5 * 60_000;

/** The current head is stale when it is older than the threshold by the device clock. */
export const isHeadStaleByClock = (timestampMs: number, now: number, staleThresholdMs: number) =>
  now - timestampMs > staleThresholdMs;

/** A candidate is worth switching to when its head is more than the threshold newer. */
export const isHeadNewerBy = (candidateTimestampMs: number, currentTimestampMs: number, staleThresholdMs: number) =>
  candidateTimestampMs - currentTimestampMs > staleThresholdMs;
