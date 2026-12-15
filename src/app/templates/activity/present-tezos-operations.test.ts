import { TEMPLE_BAKERY_PAYOUT_ADDRESS, TEMPLE_REWARDS_PAYOUT_ADDRESS } from 'app/pages/Rewards/constants';
import { ActivityOperKindEnum, ActivityOperTransferType, TezosOperation } from 'lib/activity';
import { TEMPLE_TOKEN_SLUG } from 'lib/assets';
import { TEZ_BURN_ADDRESS } from 'lib/constants';
import { ROUTE3_CONTRACT } from 'lib/route3/constants';

import {
  presentTezosActivityOperations,
  TEMPLE_BAKERY_ACTIVITY_TITLE,
  TEMPLE_CASHBACK_ACTIVITY_TITLE,
  TEMPLE_REWARDS_ACTIVITY_TITLE
} from './present-tezos-operations';

const USER = 'tz1PuoMyzd6YBTdNppANZWWwGXnp2YjyNMCw';
const OUTPUT_TOKEN = 'KT1SjXiUX63QvdNMcM2m492f7kuf8JxXRLp4_0';
const KUSD = 'KT1K9gCRgaLRFKTErYt1wVxA3Frb9FjasjTV_0';
const SIRS = 'KT1AafHA1C1vk959wvHWBispY9Y2f3fxBUUo_0';

const transfer = (
  operation: Omit<Extract<TezosOperation, { kind: ActivityOperKindEnum.transfer }>, 'kind'>
): TezosOperation => ({
  kind: ActivityOperKindEnum.transfer,
  ...operation
});

describe('presentTezosActivityOperations', () => {
  it('labels incoming TKEY from the ads rewards and bakery payout accounts', () => {
    const rewards = transfer({
      type: ActivityOperTransferType.receiveFromAccount,
      fromAddress: TEMPLE_REWARDS_PAYOUT_ADDRESS,
      toAddress: USER,
      assetSlug: TEMPLE_TOKEN_SLUG,
      amountSigned: '1000'
    });
    const bakery = transfer({
      type: ActivityOperTransferType.receiveFromAccount,
      fromAddress: TEMPLE_BAKERY_PAYOUT_ADDRESS,
      toAddress: USER,
      assetSlug: TEMPLE_TOKEN_SLUG,
      amountSigned: '2000'
    });
    const otherToken = transfer({
      type: ActivityOperTransferType.receiveFromAccount,
      fromAddress: TEMPLE_REWARDS_PAYOUT_ADDRESS,
      toAddress: USER,
      assetSlug: KUSD,
      amountSigned: '3000'
    });
    const outgoing = transfer({
      type: ActivityOperTransferType.sendToAccount,
      fromAddress: USER,
      toAddress: TEMPLE_REWARDS_PAYOUT_ADDRESS,
      assetSlug: TEMPLE_TOKEN_SLUG,
      amountSigned: '-1000'
    });

    const presented = presentTezosActivityOperations([rewards, bakery, otherToken, outgoing]);

    expect(presented).toEqual([
      { ...rewards, title: TEMPLE_REWARDS_ACTIVITY_TITLE },
      { ...bakery, title: TEMPLE_BAKERY_ACTIVITY_TITLE },
      otherToken,
      outgoing
    ]);
    expect(presentTezosActivityOperations(presented)).toEqual(presented);
  });

  it('shows a cashback swap as one summed swap and the TKEY left after the burn', () => {
    // ooCMusQjaGGNqzGhU2q73DC9kVLT3wCre58sELftuzYacJXDsvm
    const cashbackInput = transfer({
      type: ActivityOperTransferType.send,
      fromAddress: USER,
      toAddress: ROUTE3_CONTRACT,
      assetSlug: 'tez',
      amountSigned: '-606000'
    });
    const cashbackOutput = transfer({
      type: ActivityOperTransferType.receive,
      fromAddress: ROUTE3_CONTRACT,
      toAddress: USER,
      assetSlug: TEMPLE_TOKEN_SLUG,
      amountSigned: '27340458741705668282'
    });
    const burn = transfer({
      type: ActivityOperTransferType.sendToAccount,
      fromAddress: USER,
      toAddress: TEZ_BURN_ADDRESS,
      assetSlug: TEMPLE_TOKEN_SLUG,
      amountSigned: '-13601867124163600712'
    });
    const swapInput = transfer({
      type: ActivityOperTransferType.send,
      fromAddress: USER,
      toAddress: ROUTE3_CONTRACT,
      assetSlug: 'tez',
      amountSigned: '-100394000'
    });
    const swapOutput = transfer({
      type: ActivityOperTransferType.receive,
      fromAddress: ROUTE3_CONTRACT,
      toAddress: USER,
      assetSlug: OUTPUT_TOKEN,
      amountSigned: '201386440'
    });
    const hop = { kind: ActivityOperKindEnum.interaction, withAddress: 'KT1Hop' } satisfies TezosOperation;
    const approve = {
      kind: ActivityOperKindEnum.approve,
      spenderAddress: ROUTE3_CONTRACT,
      assetSlug: OUTPUT_TOKEN,
      amountSigned: '1'
    } satisfies TezosOperation;

    const presented = presentTezosActivityOperations([
      cashbackInput,
      hop,
      cashbackOutput,
      burn,
      approve,
      swapInput,
      hop,
      swapOutput
    ]);

    expect(presented).toEqual([
      {
        kind: ActivityOperKindEnum.transfer,
        type: ActivityOperTransferType.send,
        fromAddress: USER,
        toAddress: ROUTE3_CONTRACT,
        assetSlug: 'tez',
        amountSigned: '-101000000'
      },
      {
        kind: ActivityOperKindEnum.transfer,
        type: ActivityOperTransferType.receive,
        fromAddress: ROUTE3_CONTRACT,
        toAddress: USER,
        assetSlug: OUTPUT_TOKEN,
        amountSigned: '201386440'
      },
      {
        kind: ActivityOperKindEnum.transfer,
        type: ActivityOperTransferType.receive,
        fromAddress: ROUTE3_CONTRACT,
        toAddress: USER,
        assetSlug: TEMPLE_TOKEN_SLUG,
        amountSigned: '13738591617542067570',
        title: TEMPLE_CASHBACK_ACTIVITY_TITLE
      }
    ]);
    expect(presentTezosActivityOperations([presented[2]!])).toEqual([presented[2]]);
  });

  it('nets a fee taken from the swap output into that swap and keeps the unburnt TKEY as cashback', () => {
    const input = transfer({
      type: ActivityOperTransferType.send,
      fromAddress: USER,
      toAddress: ROUTE3_CONTRACT,
      assetSlug: KUSD,
      amountSigned: '-1000'
    });
    const output = transfer({
      type: ActivityOperTransferType.receive,
      fromAddress: ROUTE3_CONTRACT,
      toAddress: USER,
      assetSlug: SIRS,
      amountSigned: '500'
    });
    const cashbackInput = transfer({
      type: ActivityOperTransferType.send,
      fromAddress: USER,
      toAddress: ROUTE3_CONTRACT,
      assetSlug: SIRS,
      amountSigned: '-20'
    });
    const cashbackOutput = transfer({
      type: ActivityOperTransferType.receive,
      fromAddress: ROUTE3_CONTRACT,
      toAddress: USER,
      assetSlug: TEMPLE_TOKEN_SLUG,
      amountSigned: '100'
    });
    const burn = transfer({
      type: ActivityOperTransferType.sendToAccount,
      fromAddress: USER,
      toAddress: TEZ_BURN_ADDRESS,
      assetSlug: TEMPLE_TOKEN_SLUG,
      amountSigned: '-50'
    });

    const presented = presentTezosActivityOperations([input, output, cashbackInput, cashbackOutput, burn]);

    expect(presented.map(item => [item.assetSlug, item.amountSigned, item.title])).toEqual([
      [KUSD, '-1000', undefined],
      [SIRS, '480', undefined],
      [TEMPLE_TOKEN_SLUG, '50', TEMPLE_CASHBACK_ACTIVITY_TITLE]
    ]);
  });

  it('leaves a swap that burns only the routing fee share of its TKEY output unchanged', () => {
    const input = transfer({
      type: ActivityOperTransferType.send,
      fromAddress: USER,
      toAddress: ROUTE3_CONTRACT,
      assetSlug: 'tez',
      amountSigned: '-100000000'
    });
    const output = transfer({
      type: ActivityOperTransferType.receive,
      fromAddress: ROUTE3_CONTRACT,
      toAddress: USER,
      assetSlug: TEMPLE_TOKEN_SLUG,
      amountSigned: '100000000000000000000'
    });
    const burn = transfer({
      type: ActivityOperTransferType.sendToAccount,
      fromAddress: USER,
      toAddress: TEZ_BURN_ADDRESS,
      assetSlug: TEMPLE_TOKEN_SLUG,
      amountSigned: '-300000000000000000'
    });

    expect(presentTezosActivityOperations([input, output, burn])).toEqual([input, output, burn]);
  });
});
