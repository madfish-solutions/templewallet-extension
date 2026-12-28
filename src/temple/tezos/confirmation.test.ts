import type { TezosToolkit } from '@taquito/taquito';

import {
  confirmTezosOperation,
  TEZOS_CONFIRMATION_TIMED_OUT_ERROR_MSG,
  TEZOS_OPERATION_NOT_CONFIRMED_ERROR_MSG
} from './confirmation';

describe('confirmTezosOperation', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts tracking from the supplied block hash', async () => {
    const confirmation = jest.fn().mockResolvedValue({ completed: true });
    const createOperation = jest.fn().mockResolvedValue({ confirmation });
    const tezos = { operation: { createOperation } } as unknown as TezosToolkit;

    await confirmTezosOperation(tezos, 'operation-hash', {
      startingBlockLevel: 917_202,
      timeoutMs: 30_000,
      confirmations: 2
    });

    expect(createOperation).toHaveBeenCalledWith('operation-hash', {
      blockIdentifier: '917202'
    });
    expect(confirmation).toHaveBeenCalledWith(2);
  });

  it('rejects when Taquito returns no confirmation', async () => {
    const confirmation = jest.fn().mockResolvedValue(undefined);
    const tezos = {
      operation: { createOperation: jest.fn().mockResolvedValue({ confirmation }) }
    } as unknown as TezosToolkit;

    await expect(
      confirmTezosOperation(tezos, 'operation-hash', {
        startingBlockLevel: 917_202,
        timeoutMs: 30_000
      })
    ).rejects.toThrow(TEZOS_OPERATION_NOT_CONFIRMED_ERROR_MSG);
  });

  it('rejects after the supplied timeout', async () => {
    const tezos = {
      operation: {
        createOperation: jest.fn().mockResolvedValue({ confirmation: () => new Promise(() => undefined) })
      }
    } as unknown as TezosToolkit;
    const result = confirmTezosOperation(tezos, 'operation-hash', {
      startingBlockLevel: 917_202,
      timeoutMs: 12_000
    });

    jest.advanceTimersByTime(12_000);

    await expect(result).rejects.toThrow(TEZOS_CONFIRMATION_TIMED_OUT_ERROR_MSG);
  });

  describe('after the timeout', () => {
    const makeTezos = (operations: unknown[][] | Error) =>
      ({
        operation: {
          createOperation: jest.fn().mockResolvedValue({ confirmation: () => new Promise(() => undefined) })
        },
        rpc: {
          getBlockHeader: jest.fn().mockResolvedValue({ level: 917_203 }),
          getBlock: jest.fn(({ block }: { block: string }) =>
            operations instanceof Error
              ? Promise.reject(operations)
              : Promise.resolve({ operations: [[], [], [], operations[Number(block) - 917_202] ?? []] })
          )
        }
      }) as unknown as TezosToolkit;
    const included = (status: string) => ({
      hash: 'operation-hash',
      contents: [{ metadata: { operation_result: { status } } }]
    });

    const run = async (tezos: TezosToolkit) => {
      const result = confirmTezosOperation(tezos, 'operation-hash', { startingBlockLevel: 917_202, timeoutMs: 1_000 });
      const settled = result.then(
        () => 'confirmed',
        (e: Error) => e.message
      );
      jest.advanceTimersByTime(1_000);

      return settled;
    };

    it('still confirms an operation that is already included', async () => {
      await expect(run(makeTezos([[], [included('applied')]]))).resolves.toBe('confirmed');
    });

    it('reports a failed included operation as not confirmed', async () => {
      await expect(run(makeTezos([[included('failed')]]))).resolves.toBe(TEZOS_OPERATION_NOT_CONFIRMED_ERROR_MSG);
    });

    it('keeps the timeout error when the operation is not found or the lookup fails', async () => {
      await expect(run(makeTezos([[], []]))).resolves.toBe(TEZOS_CONFIRMATION_TIMED_OUT_ERROR_MSG);
      await expect(run(makeTezos(new Error('rpc down')))).resolves.toBe(TEZOS_CONFIRMATION_TIMED_OUT_ERROR_MSG);
    });
  });
});
