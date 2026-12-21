import { FC, useEffect, useState } from 'react';

import { ActionsButtonsBox } from 'app/atoms/PageModal';
import { MiniPageModal } from 'app/atoms/PageModal/mini-page-modal';
import { StyledButton } from 'app/atoms/StyledButton';
import { CARD_READY_INTRO_SHOWN_STORAGE_KEY } from 'lib/constants';
import { T } from 'lib/i18n';
import { useStorage } from 'lib/temple/front';

import { TokenPageSelectors } from '../selectors';

import templeCardImgSrc from './assets/temple-card.png';

interface CardReadyIntroModalProps {
  onOpenCardClick: EmptyFn;
}

export const CardReadyIntroModal: FC<CardReadyIntroModalProps> = ({ onOpenCardClick }) => {
  const [shown, setShown] = useStorage<boolean>(CARD_READY_INTRO_SHOWN_STORAGE_KEY, false);
  const [opened, setOpened] = useState(!shown);

  useEffect(() => {
    if (opened) void setShown(true);
  }, [opened, setShown]);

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
        <div className="relative w-63 h-33.5 overflow-hidden">
          <img src={templeCardImgSrc} alt="" className="absolute left-0 top-[-9.56%] w-full h-[126.04%] max-w-none" />
        </div>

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
