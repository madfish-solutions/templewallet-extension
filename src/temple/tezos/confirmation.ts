import type { TezosToolkit } from '@taquito/taquito';

export const TEZOS_OPERATION_NOT_CONFIRMED_ERROR_MSG = 'Operation was not confirmed';
export const TEZOS_CONFIRMATION_TIMED_OUT_ERROR_MSG = 'Confirmation polling timed out';

interface OperationContentWithResult {
  metadata?: { operation_result?: { status?: string } };
}

interface ConfirmTezosOperationOptions {
  startingBlockLevel: number;
  timeoutMs: number;
  confirmations?: number;
}

/**
 * Scans blocks from `startingBlockLevel` to the current head for the operation. Returns `undefined` if it is not found.
 * Taquito's `confirmation()` can stay pending for an operation that is already included on a fast chain,
 * so a timeout alone does not prove that the operation is not on chain.
 */
const findIncludedOperationStatus = async (tezos: TezosToolkit, opHash: string, startingBlockLevel: number) => {
  const { level: headLevel } = await tezos.rpc.getBlockHeader({ block: 'head' });

  for (let level = startingBlockLevel; level <= headLevel; level++) {
    const { operations } = await tezos.rpc.getBlock({ block: String(level) });
    // Manager operations are in the last validation pass
    const operation = operations[3]?.find(({ hash }) => hash === opHash);

    if (operation) {
      return operation.contents.every(
        content => (content as OperationContentWithResult).metadata?.operation_result?.status === 'applied'
      );
    }
  }

  return undefined;
};

export const confirmTezosOperation = (
  tezos: TezosToolkit,
  opHash: string,
  { startingBlockLevel, timeoutMs, confirmations = 1 }: ConfirmTezosOperationOptions
) =>
  Promise.race([
    tezos.operation
      // By level, not hash: Taquito reads this block back, and some nodes serve hash-addressed reads orders of magnitude slower
      .createOperation(opHash, { blockIdentifier: String(startingBlockLevel) })
      .then(op => op.confirmation(confirmations))
      .then(confirmation => {
        if (!confirmation) throw new Error(TEZOS_OPERATION_NOT_CONFIRMED_ERROR_MSG);
      }),
    new Promise<never>(
      (_, reject) => void setTimeout(() => void reject(new Error(TEZOS_CONFIRMATION_TIMED_OUT_ERROR_MSG)), timeoutMs)
    )
  ]).catch(async error => {
    if (!(error instanceof Error) || error.message !== TEZOS_CONFIRMATION_TIMED_OUT_ERROR_MSG) throw error;

    const applied = await findIncludedOperationStatus(tezos, opHash, startingBlockLevel).catch(() => undefined);
    if (applied === undefined) throw error;
    if (!applied) throw new Error(TEZOS_OPERATION_NOT_CONFIRMED_ERROR_MSG);
  });
