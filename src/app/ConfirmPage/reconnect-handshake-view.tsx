import { FC } from 'react';

import { Anchor, CaptionAlert, HashShortView, IconBase, Name } from 'app/atoms';
import { AccountAvatar } from 'app/atoms/AccountAvatar';
import { Button } from 'app/atoms/Button';
import DAppLogo from 'app/atoms/DAppLogo';
import { TezNetworkLogo } from 'app/atoms/NetworksLogos';
import { ReactComponent as OutLinkIcon } from 'app/icons/base/outLink.svg';
import { formatDate, T, t } from 'lib/i18n';
import { TempleTezosDAppPayload } from 'lib/temple/types';
import { useCopyText } from 'lib/ui/hooks/use-copy-text';
import { equalsIgnoreCase } from 'lib/utils';
import { getAccountForTezos } from 'temple/accounts';
import { useAllAccounts } from 'temple/front';

type HandshakePayload = Extract<TempleTezosDAppPayload, { type: 'handshake' }>;

interface ReconnectHandshakeViewProps {
  payload: HandshakePayload;
}

const getOriginHostname = (origin: string) => {
  try {
    return new URL(origin).hostname;
  } catch {
    return origin;
  }
};

export const ReconnectHandshakeView: FC<ReconnectHandshakeViewProps> = ({ payload }) => {
  const accounts = useAllAccounts();
  const pairedAccount = accounts.find(account =>
    equalsIgnoreCase(getAccountForTezos(account)?.address, payload.pairedAccountPkh)
  );
  const hostname = getOriginHostname(payload.origin);
  const copyAddress = useCopyText(payload.pairedAccountPkh, true);

  return (
    <div className="flex flex-col gap-4 items-center w-full">
      <div className="flex flex-col gap-2 items-center w-full">
        <div className="flex flex-col items-center">
          <div className="flex items-center justify-center size-10">
            <DAppLogo size={30} icon={payload.appMeta.icon} origin={payload.origin} className="rounded-full" />
          </div>

          <Anchor className="flex pl-1 items-center" href={payload.origin}>
            <span className="text-font-description-bold">{hostname}</span>
            <IconBase Icon={OutLinkIcon} size={16} className="text-secondary" />
          </Anchor>
        </div>

        <p className="text-font-medium text-center w-full">
          <T id="reconnectHandshakeDescription" />
        </p>
      </div>

      <CaptionAlert
        type="warning"
        title={t('securityRecommendation')}
        message={t('reconnectSecurityRecommendation')}
        className="w-full"
      />

      <div className="flex flex-col gap-1 items-start w-full">
        <div className="flex gap-2 items-center w-full">
          <span className="text-font-description-bold py-1">
            <T id="connected" />
          </span>

          {payload.pairedAt != null && (
            <div className="bg-success flex items-center h-5 px-1 rounded">
              <span className="text-font-small-bold text-white">
                <T id="sinceDate" substitutions={formatDate(payload.pairedAt, 'PP')} />
              </span>
            </div>
          )}
        </div>

        <div className="bg-white border-0.5 border-lines rounded-lg p-4 flex items-center justify-between w-full">
          <div className="flex gap-1 items-center min-w-0">
            <AccountAvatar seed={pairedAccount?.id ?? payload.pairedAccountPkh} size={24} borderColor="gray" />
            <Name className="text-font-description-bold">{pairedAccount?.name ?? payload.pairedAccountPkh}</Name>
          </div>

          <Button className="flex gap-0.5 py-0.5 items-center" onClick={copyAddress}>
            <TezNetworkLogo size={16} />
            <span className="text-font-description text-grey-1 hover:text-secondary">
              <HashShortView hash={payload.pairedAccountPkh} firstCharsCount={2} lastCharsCount={4} />
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
};
