import BigNumber from 'bignumber.js';

import { TEMPLE_BAKERY_PAYOUT_ADDRESS, TEMPLE_REWARDS_PAYOUT_ADDRESS } from 'app/pages/Rewards/constants';
import { ActivityOperKindEnum, TezosOperation } from 'lib/activity';
import { TEMPLE_TOKEN_SLUG } from 'lib/assets';
import { TEZ_BURN_ADDRESS } from 'lib/constants';
import {
  LIQUIDITY_BAKING_PROXY_CONTRACT,
  ROUTE3_CONTRACT,
  ROUTING_FEE_RATIO,
  ROUTING_FEE_SLIPPAGE_RATIO,
  SWAP_CASHBACK_RATIO
} from 'lib/route3/constants';

export type PresentedTezosOperation = TezosOperation & { title?: string };

interface CollapsedTezosOperation {
  operation: TezosOperation;
  title?: string;
}

export const TEMPLE_REWARDS_ACTIVITY_TITLE = 'Rewards';
export const TEMPLE_BAKERY_ACTIVITY_TITLE = 'Temple Bakery';
export const TEMPLE_CASHBACK_ACTIVITY_TITLE = 'Cashback';

const SWAP_CONTRACTS = new Set([ROUTE3_CONTRACT, LIQUIDITY_BAKING_PROXY_CONTRACT]);

/** Burn is half of the cashback-swap minimum output. Execution can beat that quote, so the share of the
 * received TKEY that is burnt lands below one half. */
const BURN_SHARE = new BigNumber(ROUTING_FEE_RATIO - SWAP_CASHBACK_RATIO).div(ROUTING_FEE_RATIO);
const TARGET_BURN_RATIO = BURN_SHARE.times(ROUTING_FEE_SLIPPAGE_RATIO);
const MIN_BURN_RATIO = new BigNumber(0.2);
const MAX_BURN_RATIO = BURN_SHARE.plus(0.02);

type TezosTransfer = Extract<TezosOperation, { kind: ActivityOperKindEnum.transfer }>;

const isTransfer = (operation: TezosOperation): operation is TezosTransfer =>
  operation.kind === ActivityOperKindEnum.transfer;

const signedAmount = (operation: TezosTransfer) => {
  if (!operation.amountSigned) return;

  const amount = new BigNumber(operation.amountSigned);

  return amount.isFinite() ? amount : undefined;
};

const isSwapContract = (address: string) => SWAP_CONTRACTS.has(address);

const getTemplePayoutTitle = (operation: TezosOperation) => {
  if (!isTransfer(operation) || operation.assetSlug !== TEMPLE_TOKEN_SLUG) return;

  const amount = signedAmount(operation);
  if (!amount?.isPositive()) return;

  if (operation.fromAddress === TEMPLE_REWARDS_PAYOUT_ADDRESS) return TEMPLE_REWARDS_ACTIVITY_TITLE;
  if (operation.fromAddress === TEMPLE_BAKERY_PAYOUT_ADDRESS) return TEMPLE_BAKERY_ACTIVITY_TITLE;

  return;
};

interface AssetNet {
  amount: BigNumber;
  outgoing?: TezosTransfer;
  incoming?: TezosTransfer;
}

/**
 * A Temple swap with cashback is two Route3 swaps in one operation group: a small swap into TKEY, a burn of
 * about half of that TKEY, and the user's swap. Show one swap whose amounts are the sum of those swaps, and
 * one Cashback transfer for the TKEY that was not burnt.
 */
const carriedTitle = (operation: PresentedTezosOperation) =>
  typeof operation.title === 'string' ? operation.title : undefined;

const collapseTempleSwapCashback = (operations: TezosOperation[]): CollapsedTezosOperation[] | undefined => {
  const transfers = operations.filter(isTransfer);
  const burn = transfers.find(operation => {
    const amount = signedAmount(operation);

    return (
      operation.assetSlug === TEMPLE_TOKEN_SLUG &&
      operation.toAddress === TEZ_BURN_ADDRESS &&
      amount != null &&
      amount.isNegative()
    );
  });
  const burnAmount = burn && signedAmount(burn)?.abs();
  if (!burn || !burnAmount) return;

  let cashbackOut: TezosTransfer | undefined;
  let cashbackOutAmount: BigNumber | undefined;
  let closestDistance: BigNumber | undefined;

  for (const operation of transfers) {
    if (operation.assetSlug !== TEMPLE_TOKEN_SLUG || !isSwapContract(operation.fromAddress)) continue;
    if (operation.toAddress !== burn.fromAddress) continue;

    const amount = signedAmount(operation);
    if (!amount?.isPositive()) continue;

    const ratio = burnAmount.div(amount);
    if (ratio.lt(MIN_BURN_RATIO) || ratio.gt(MAX_BURN_RATIO)) continue;

    const distance = ratio.minus(TARGET_BURN_RATIO).abs();
    if (closestDistance && distance.gte(closestDistance)) continue;

    closestDistance = distance;
    cashbackOut = operation;
    cashbackOutAmount = amount;
  }

  if (!cashbackOut || !cashbackOutAmount) return;

  const route3Transfers = transfers.filter(
    operation =>
      operation !== burn &&
      operation !== cashbackOut &&
      (isSwapContract(operation.toAddress) || isSwapContract(operation.fromAddress))
  );
  const hidden = new Set<TezosOperation>([burn, cashbackOut, ...route3Transfers]);
  const nets = new Map<string, AssetNet>();

  for (const operation of route3Transfers) {
    const slug = operation.assetSlug;
    const amount = signedAmount(operation);
    if (!slug || !amount || amount.isZero()) continue;

    const net = nets.get(slug) ?? { amount: new BigNumber(0) };
    net.amount = net.amount.plus(amount);
    if (amount.isNegative()) net.outgoing = net.outgoing ?? operation;
    else net.incoming = net.incoming ?? operation;
    nets.set(slug, net);
  }

  const legs: CollapsedTezosOperation[] = [];
  for (const net of nets.values()) {
    if (!net.amount.isNegative() || !net.outgoing) continue;

    legs.push({ operation: { ...net.outgoing, amountSigned: net.amount.toFixed() } });
  }
  for (const net of nets.values()) {
    if (!net.amount.isPositive() || !net.incoming) continue;

    legs.push({ operation: { ...net.incoming, amountSigned: net.amount.toFixed() } });
  }

  const cashback: CollapsedTezosOperation = {
    operation: { ...cashbackOut, amountSigned: cashbackOutAmount.minus(burnAmount).toFixed() },
    title: TEMPLE_CASHBACK_ACTIVITY_TITLE
  };

  const presented: CollapsedTezosOperation[] = [];
  let insertedSwap = false;

  for (const operation of operations) {
    if (hidden.has(operation)) {
      if (!insertedSwap) {
        presented.push(...legs);
        insertedSwap = true;
      }
      continue;
    }

    if (operation.kind === ActivityOperKindEnum.interaction || operation.kind === ActivityOperKindEnum.approve)
      continue;

    presented.push({ operation });
  }

  if (!insertedSwap) presented.push(...legs);

  presented.push(cashback);

  return presented;
};

export const presentTezosActivityOperations = (operations: PresentedTezosOperation[]): PresentedTezosOperation[] => {
  const collapsed: CollapsedTezosOperation[] =
    collapseTempleSwapCashback(operations) ?? operations.map(operation => ({ operation }));

  return collapsed.map(({ operation, title: collapsedTitle }) => {
    const title = collapsedTitle ?? carriedTitle(operation) ?? getTemplePayoutTitle(operation);

    return title ? { ...operation, title } : operation;
  });
};
