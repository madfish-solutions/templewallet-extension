import React, { memo, useCallback, useMemo } from 'react';

import clsx from 'clsx';
import ReactJson from 'react-json-view';

import { Alert } from 'app/atoms';
import { TextButton } from 'app/atoms/TextButton';
import { ReactComponent as CopyIcon } from 'app/icons/base/copy.svg';
import { AccountsModal } from 'app/templates/AccountsModal';
import { toastSuccess } from 'app/toaster';
import { T, t } from 'lib/i18n';
import { getConfirmationErrorMessage } from 'lib/temple/error-messages/confirmation';
import { TempleEvmDAppSignPayload, TempleTezosDAppSignPayload } from 'lib/temple/types';
import { useBooleanState } from 'lib/ui/hooks';
import useCopyToClipboard from 'lib/ui/useCopyToClipboard';
import { equalsIgnoreCase } from 'lib/utils';
import { getAccountAddressForEvm, getAccountAddressForTezos } from 'temple/accounts';
import { useAllAccounts, useCurrentAccountId } from 'temple/front';
import { TempleChainKind } from 'temple/types';

import { AccountCard } from './account-card';

interface SignPayloadViewProps {
  payload: TempleEvmDAppSignPayload | TempleTezosDAppSignPayload;
  error?: any;
  onErrorClose?: EmptyFn;
}

export const SignPayloadView = memo<SignPayloadViewProps>(({ payload, error }) => {
  const accounts = useAllAccounts();
  const currentAccountId = useCurrentAccountId();

  const [accountsModalIsOpen, openAccountsModal, closeAccountsModal] = useBooleanState(false);

  const signingAccount = useMemo(
    () =>
      accounts.find(
        acc =>
          equalsIgnoreCase(getAccountAddressForEvm(acc), payload.sourcePkh) ||
          getAccountAddressForTezos(acc) === payload.sourcePkh
      ),
    [accounts, payload.sourcePkh]
  );

  const selectedAccountId = useMemo(
    () => (accounts.some(account => account.id === currentAccountId) ? currentAccountId : accounts[0].id),
    [accounts, currentAccountId]
  );

  const { fieldRef, copy } = useCopyToClipboard<HTMLTextAreaElement>();

  const previewSource = useMemo(() => {
    if (
      payload.chainType === TempleChainKind.EVM &&
      typeof payload.payload === 'object' &&
      'raw' in payload.payload &&
      typeof payload.payload.raw === 'string'
    ) {
      try {
        const result = new TextDecoder('UTF-8', { fatal: true }).decode(
          Buffer.from(payload.payload.raw.slice(2), 'hex')
        );

        return result;
      } catch {
        return payload.payload.raw;
      }
    }

    if (payload.chainType === TempleChainKind.EVM) {
      return payload.payload;
    }

    return payload.preview ?? payload.payload;
  }, [payload]);
  const text = useMemo(
    () => (typeof previewSource === 'string' ? previewSource : JSON.stringify(previewSource, null, 2)),
    [previewSource]
  );

  const handleCopyPress = useCallback(() => {
    copy();
    toastSuccess(t('copiedHash'));
  }, [copy]);

  return (
    <>
      <AccountCard
        showCompactDownIcon
        account={signingAccount!}
        isCurrent={false}
        attractSelf={false}
        searchValue=""
        showRadioOnHover={false}
        alwaysShowAddresses
        onClick={openAccountsModal}
      />

      {error && (
        <Alert
          type="error"
          description={getConfirmationErrorMessage(error) ?? error?.message ?? t('smthWentWrong')}
          className="mt-6"
          autoFocus
        />
      )}

      <div
        className={clsx('rounded-lg p-4 bg-white border-0.5 border-lines flex flex-col gap-2', error ? 'mt-4' : 'mt-6')}
      >
        <div className="flex gap-2 items-center">
          <span className="flex-1 text-font-description-bold text-grey-2">
            {payload.chainType !== TempleChainKind.EVM && typeof previewSource !== 'string' ? (
              <T id="transaction" />
            ) : (
              <T id="message" />
            )}
          </span>

          <TextButton color="blue" Icon={CopyIcon} onClick={handleCopyPress}>
            <T id="copy" />
          </TextButton>

          <textarea ref={fieldRef} value={text} readOnly className="sr-only" />
        </div>

        <div
          className={clsx('max-h-44 overflow-auto', typeof previewSource !== 'string' && 'bg-input-low rounded-lg p-3')}
        >
          {typeof previewSource === 'string' ? (
            <span className="text-font-medium whitespace-pre-wrap">{previewSource}</span>
          ) : (
            <ReactJson
              src={previewSource}
              name={null}
              iconStyle="square"
              indentWidth={2}
              collapsed={3}
              collapseStringsAfterLength={36}
              enableClipboard={false}
              displayObjectSize={false}
              displayDataTypes={false}
            />
          )}
        </div>
      </div>
      <AccountsModal
        accounts={accounts}
        currentAccountId={selectedAccountId}
        opened={accountsModalIsOpen}
        onRequestClose={closeAccountsModal}
      />
    </>
  );
});
