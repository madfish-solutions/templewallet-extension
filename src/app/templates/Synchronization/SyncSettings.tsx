import React, { FC, useCallback } from 'react';

import { Controller } from 'react-hook-form';

import { FadeTransition } from 'app/a11y/FadeTransition';
import { CaptionAlert, FormField } from 'app/atoms';
import { ActionsButtonsBox } from 'app/atoms/PageModal/actions-buttons-box';
import { StyledButton } from 'app/atoms/StyledButton';
import { useTempleBackendActionForm } from 'app/hooks/use-temple-backend-action-form';
import { DEFAULT_PASSWORD_INPUT_PLACEHOLDER } from 'lib/constants';
import { T, t } from 'lib/i18n';
import { useTempleClient } from 'lib/temple/front';
import { TempleAccountType } from 'lib/temple/types';
import { useVanishingState } from 'lib/ui/hooks';
import { useShakeOnErrorTrigger } from 'lib/ui/hooks/use-shake-on-error-trigger';
import { shouldDisableSubmitButton } from 'lib/ui/should-disable-submit-button';
import { HistoryAction, navigate } from 'lib/woozie';
import { useAccount } from 'temple/front';

import { QrCodeModal } from './QrCodeModal';
import { SyncSettingsSelectors } from './SyncSettings.selectors';
import { SyncUnavailableModal } from './SyncUnavailableModal';

interface FormData {
  password: string;
}

const defaultFormValues: FormData = {
  password: ''
};

const SyncSettings: FC = () => {
  const account = useAccount();

  return account.type === TempleAccountType.HD ? (
    <SyncSettingsForm walletId={account.walletId} />
  ) : (
    <SyncUnavailableModal onClose={goToSettings} />
  );
};

const goToSettings = () => navigate('/settings', HistoryAction.Replace);

interface SyncSettingsFormProps {
  walletId: string;
}

const SyncSettingsForm = ({ walletId }: SyncSettingsFormProps) => {
  const { generateSyncPayload } = useTempleClient();

  const [payload, setPayload] = useVanishingState();

  const setQrCodePayload = useCallback(
    async ({ password }: FormData) => {
      const syncPayload = await generateSyncPayload(password, walletId);
      setPayload(syncPayload);
    },
    [walletId, generateSyncPayload, setPayload]
  );

  const { control, handleSubmit, formState, onSubmit } = useTempleBackendActionForm<FormData>(
    setQrCodePayload,
    'password',
    {
      mode: 'onSubmit',
      defaultValues: defaultFormValues
    }
  );

  const { errors, isSubmitting, submitCount } = formState;

  const passwordShakeTrigger = useShakeOnErrorTrigger(submitCount, errors.password);

  const resetPayload = useCallback(() => void setPayload(null), [setPayload]);

  return (
    <FadeTransition>
      <div className="flex-1 pt-4 px-4">
        <CaptionAlert type="info" title={t('syncSettingsTitle')} message={t('syncSettingsDescription')} />

        <form id="sync-form" onSubmit={handleSubmit(onSubmit)}>
          <Controller
            name="password"
            control={control}
            rules={{ required: t('required') }}
            render={({ field }) => (
              <FormField
                {...field}
                autoFocus
                type="password"
                id="reveal-secret-password"
                label={t('syncSettingsPassword')}
                placeholder={DEFAULT_PASSWORD_INPUT_PLACEHOLDER}
                errorCaption={errors.password?.message}
                shakeTrigger={passwordShakeTrigger}
                testID={SyncSettingsSelectors.passwordInput}
                containerClassName="mt-6"
              />
            )}
          />
        </form>
      </div>

      <ActionsButtonsBox className="px-4" style={{ backgroundColor: '#FBFBFB' }}>
        <StyledButton
          type="submit"
          form="sync-form"
          size="L"
          color="primary"
          loading={isSubmitting}
          disabled={shouldDisableSubmitButton({ errors, formState })}
          testID={SyncSettingsSelectors.syncButton}
        >
          <T id="sync" />
        </StyledButton>
      </ActionsButtonsBox>

      {payload && <QrCodeModal onClose={resetPayload} payload={payload} />}
    </FadeTransition>
  );
};

export default SyncSettings;
