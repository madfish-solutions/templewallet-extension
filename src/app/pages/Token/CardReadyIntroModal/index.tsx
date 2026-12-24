import { FC, useState } from 'react';

import { ActionsButtonsBox } from 'app/atoms/PageModal';
import { MiniPageModal } from 'app/atoms/PageModal/mini-page-modal';
import { StyledButton } from 'app/atoms/StyledButton';
import { AnalyticsEventCategory, useAnalytics } from 'lib/analytics';
import { CARD_READY_INTRO_SHOWN_STORAGE_KEY } from 'lib/constants';
import { T } from 'lib/i18n';
import { useStorage } from 'lib/temple/front';
import { useDidMount } from 'lib/ui/hooks';

import { TokenPageSelectors } from '../selectors';

import templeCardImgSrc from './assets/temple-card.png';

interface CardReadyIntroModalProps {
  onOpenCardClick: EmptyFn;
}

export const CardReadyIntroModal: FC<CardReadyIntroModalProps> = ({ onOpenCardClick }) => {
  const [shown, setShown] = useStorage<boolean>(CARD_READY_INTRO_SHOWN_STORAGE_KEY, false);
  const [opened, setOpened] = useState(!shown);
  const { trackEvent } = useAnalytics();

  useDidMount(() => {
    if (!opened) return;

    void setShown(true);
    trackEvent(TokenPageSelectors.cardReadyIntroView, AnalyticsEventCategory.PageOpened);
  });

  const close = (): void => setOpened(false);

  const handleOpenCardClick = (): void => {
    close();
    onOpenCardClick();
  };

  return (
    <MiniPageModal
      opened={opened}
      title={<T id="cardReady" />}
      onRequestClose={close}
      closeTestID={TokenPageSelectors.cardReadyIntroCloseButton}
    >
      <div className="flex flex-col items-center gap-6 px-4 pt-4 pb-2">
        <img src={templeCardImgSrc} alt="" className="w-63 h-33.5" />

        <div className="flex flex-col gap-6 px-4 text-center">
          <p className="text-font-medium">
            <T id="cardReadyIntroDescription" />
          </p>

          <p className="text-font-description text-grey-1">
            <T id="cardReadyIntroDisclaimer" />
          </p>
        </div>
      </div>

      <ActionsButtonsBox shouldChangeBottomShift={false}>
        <StyledButton
          size="L"
          color="primary"
          onClick={handleOpenCardClick}
          testID={TokenPageSelectors.cardReadyIntroOpenCardButton}
        >
          <T id="openTempleCard" />
        </StyledButton>
      </ActionsButtonsBox>
    </MiniPageModal>
  );
};
