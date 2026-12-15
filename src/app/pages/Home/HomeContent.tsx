import { useEffect } from 'react';

import { SuspenseContainer } from 'app/atoms/SuspenseContainer';
import { ErrorTrigger } from 'app/ErrorBoundary';
import { useSearchParamsBoolean } from 'app/hooks/use-search-params-boolean';
import PageLayout from 'app/layouts/PageLayout';
import { AppHeader } from 'app/templates/AppHeader';
import { DAppConnectionRefsProvider } from 'app/templates/DAppConnection/dapp-connection-refs';
import { DepositModal } from 'app/templates/DepositModal';
import { ExploreActionButtonsBar } from 'app/templates/ExploreActionButtons';
import { KoloCardWidgetModal } from 'app/templates/KoloCard/KoloCardWidgetModal';
import { toastSuccess } from 'app/toaster';
import { CRYPTO_CARD_MODAL_PARAM } from 'lib/constants';
import { IS_DEV_ENV } from 'lib/env';
import { useInitToastParams } from 'lib/temple/front/toasts-context';
import { useBooleanState } from 'lib/ui/hooks';

import { ContentBody } from './content-body';
import { IncomeDashboard } from './income-dashboard';
import { NotificationBanner } from './notification-banner';
import { TotalEquityBanner } from './total-equity-banner';

export const HomeContent = () => {
  const [initToastParams, setInitToastParams] = useInitToastParams();

  const [depositModalOpened, openDepositModal, closeDepositModal] = useBooleanState(false);
  const [cryptoCardModalOpened, openCryptoCardModal, closeCryptoCardModal] = useBooleanState(false);
  const { value: openCardFromLink, setFalse: clearOpenCardFromLink } = useSearchParamsBoolean(CRYPTO_CARD_MODAL_PARAM);

  const handleCryptoCardClose = (): void => {
    closeCryptoCardModal();
    if (openCardFromLink) clearOpenCardFromLink();
  };

  useEffect(() => {
    if (!initToastParams) return;

    const timeout = setTimeout(() => {
      const { title, textBold, txDataOrLink } = initToastParams;
      setInitToastParams(undefined);
      toastSuccess(title, textBold, txDataOrLink);
    }, 100);

    return () => clearTimeout(timeout);
  }, [initToastParams, setInitToastParams]);

  return (
    <PageLayout Header={AppHeader} bgWhite={false} contentPadding={false}>
      <div className="flex flex-col pt-2 pb-6 px-4">
        <TotalEquityBanner />

        <ExploreActionButtonsBar additionalButtonType="activity" onDepositClick={openDepositModal} className="mt-4" />
      </div>

      <NotificationBanner />

      <IncomeDashboard />

      <SuspenseContainer>
        {IS_DEV_ENV && <ErrorTrigger code="Digit2" />}
        <DAppConnectionRefsProvider>
          <ContentBody onCryptoCardClick={openCryptoCardModal} />
        </DAppConnectionRefsProvider>
      </SuspenseContainer>

      <KoloCardWidgetModal opened={cryptoCardModalOpened || openCardFromLink} onRequestClose={handleCryptoCardClose} />
      <DepositModal opened={depositModalOpened} onRequestClose={closeDepositModal} />
    </PageLayout>
  );
};
