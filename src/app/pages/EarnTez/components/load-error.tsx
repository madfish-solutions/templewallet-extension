import React from 'react';

import { EmptyState } from 'app/atoms/EmptyState';
import { StyledButton } from 'app/atoms/StyledButton';
import { T, t } from 'lib/i18n';
import { getOnlineStatus } from 'lib/ui/get-online-status';

interface LoadErrorProps {
  text?: string;
  retrying: boolean;
  onRetry: EmptyFn;
  testID: string;
}

export const LoadError = ({ text = getDefaultText(), retrying, onRetry, testID }: LoadErrorProps) => (
  <div className="flex-1 flex flex-col justify-center items-center px-4">
    <EmptyState forSearch={false} text={text} />

    <StyledButton size="S" color="primary-low" loading={retrying} onClick={onRetry} testID={testID}>
      <T id="retry" />
    </StyledButton>
  </div>
);

const getDefaultText = () =>
  getOnlineStatus() ? t('smthWentWrong') : `${t('smthWentWrong')}. ${t('mayHappenBecauseYouAreOffline')}`;
