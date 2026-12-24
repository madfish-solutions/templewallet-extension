import type { AccountInfo } from '@airgap/beacon-types';
import { TemplePageMessage, TemplePageMessageType } from '@temple-wallet/dapp/dist/types';
import { getIntercom } from 'intercom-client';
import browser from 'webextension-polyfill';

import {
  APP_TITLE,
  ContentScriptType,
  DISCONNECT_DAPP_MSG_TYPE,
  EVM_DEFAULT_WALLET_STORAGE_KEY,
  INIT_EVM_PROVIDER_MSG_TYPE,
  PASS_TO_BG_EVENT,
  RESPONSE_FROM_BG_MSG_TYPE,
  SWITCH_EVM_ACCOUNT_MSG_TYPE,
  SWITCH_CHAIN_MSG_TYPE,
  TEMPLE_SET_DEFAULT_PROVIDER_MSG_TYPE,
  TEMPLE_SWITCH_PROVIDER_EVENT,
  WEBSITES_ADS_ENABLED
} from 'lib/constants';
import { serealizeError } from 'lib/intercom/helpers';
import { EvmDefaultWallet, TempleMessageType, TempleNotification, TempleResponse } from 'lib/temple/types';
import type { PassToBgEventDetail } from 'temple/evm/web3-provider';
import { TempleChainKind } from 'temple/types';

const TRACK_URL_CHANGE_INTERVAL = 5000;

enum BeaconMessageTarget {
  Page = 'toPage',
  Extension = 'toExtension'
}

type BeaconMessage =
  | {
      target: BeaconMessageTarget;
      payload: any;
    }
  | {
      target: BeaconMessageTarget;
      encryptedPayload: any;
    };
type BeaconPageMessage = BeaconMessage | { message: BeaconMessage; sender: { id: string } };

// Prevents the script from running in an Iframe
if (window.frameElement === null) {
  browser.storage.local.get(WEBSITES_ADS_ENABLED).then(storage => {
    if (storage[WEBSITES_ADS_ENABLED]) {
      let oldHref = '';

      const trackUrlChange = () => {
        let newHref: string;
        try {
          newHref = window.parent.location.href;
        } catch {
          newHref = window.location.href;
        }
        if (oldHref !== newHref) {
          oldHref = newHref;

          browser.runtime.sendMessage({
            type: ContentScriptType.ExternalLinksActivity,
            url: newHref
          });
        }
      };

      trackUrlChange();

      // Track url changes without page reload
      setInterval(trackUrlChange, TRACK_URL_CHANGE_INTERVAL);
    }
  });

  let oldHref = '';
  const sendNewLocation = () => {
    const newHref = window.location.href;

    if (oldHref === newHref) return;

    browser.runtime.sendMessage({
      type: ContentScriptType.ExternalPageLocation,
      url: newHref
    });
    oldHref = newHref;
  };
  sendNewLocation();

  setInterval(sendNewLocation, 1000);

  const resendPrerenderedOrRestoredPageLocation = () => {
    if (document.visibilityState !== 'visible') return;

    oldHref = '';
    sendNewLocation();
  };
  document.addEventListener('visibilitychange', resendPrerenderedOrRestoredPageLocation);
}

const SENDER = {
  id: browser.runtime.id,
  name: APP_TITLE,
  iconUrl: 'https://templewallet.com/logo.png'
};

getIntercom().subscribe((msg?: TempleNotification) => {
  switch (msg?.type) {
    case TempleMessageType.TempleEvmDAppsDisconnected:
      const { origins } = msg;

      if (origins.some(origin => window.origin === origin)) {
        window.postMessage({ type: DISCONNECT_DAPP_MSG_TYPE }, window.origin);
      }
      break;
    case TempleMessageType.TempleTezosDAppsDisconnected:
      const { messagePayloads } = msg;

      if (messagePayloads[window.origin]) {
        const message = {
          target: BeaconMessageTarget.Page,
          encryptedPayload: messagePayloads[window.origin]
        };
        send({ message, sender: { id: SENDER.id } }, window.origin);
      }
      break;
    case TempleMessageType.TempleEvmChainSwitched:
      const { origin, type, ...chainSwitchPayload } = msg;
      if (origin === window.origin) {
        window.postMessage({ type: SWITCH_CHAIN_MSG_TYPE, ...chainSwitchPayload }, window.origin);
      }
      break;
    case TempleMessageType.TempleEvmAccountSwitched:
      const { origin: accountSwitchOrigin, account } = msg;
      if (accountSwitchOrigin === window.origin) {
        window.postMessage({ type: SWITCH_EVM_ACCOUNT_MSG_TYPE, account }, window.origin);
      }
      break;
    case TempleMessageType.TempleTezosAccountSwitched:
      const { messagePayload, origin: tezosAccountSwitchOrigin } = msg;
      if (window.origin === tezosAccountSwitchOrigin) {
        send(
          {
            message: { target: BeaconMessageTarget.Page, encryptedPayload: messagePayload },
            sender: { id: SENDER.id }
          },
          window.origin
        );
      }
      break;
    case TempleMessageType.TempleSwitchEvmProvider:
      if (msg.origin === window.origin) {
        try {
          const evt = new CustomEvent(TEMPLE_SWITCH_PROVIDER_EVENT, {
            detail: { ...msg },
            bubbles: true,
            composed: true
          });
          document.dispatchEvent(evt);
        } catch {}
      }
      break;
    case TempleMessageType.TempleEvmDefaultWalletChanged:
      const templeOnWindowEthereum = msg.evmDefaultWallet !== EvmDefaultWallet.Other;
      window.postMessage({ type: TEMPLE_SET_DEFAULT_PROVIDER_MSG_TYPE, templeOnWindowEthereum }, window.origin);
      break;
  }
});

window.addEventListener(PASS_TO_BG_EVENT, evt => {
  const { args: payload, chainId, iconUrl, requestId, providers } = (evt as CustomEvent<PassToBgEventDetail>).detail;
  getIntercom()
    .request({
      type: TempleMessageType.PageRequest,
      origin: window.origin,
      iconUrl,
      payload,
      chainId,
      chainType: TempleChainKind.EVM,
      providers
    })
    .then((res: TempleResponse) => {
      if (res?.type === TempleMessageType.PageResponse && res.payload) {
        window.postMessage({ type: RESPONSE_FROM_BG_MSG_TYPE, payload: res.payload, requestId }, window.origin);
      }
    })
    .catch(err => console.error(err));
});

window.addEventListener(
  'message',
  evt => {
    if (evt.source !== window) return;
    if (evt.origin !== window.origin) return;

    const isTempleRequest = evt.data?.type === TemplePageMessageType.Request;
    const isBeaconRequest =
      evt.data?.target === BeaconMessageTarget.Extension && (evt.data?.targetId === SENDER.id || !evt.data?.targetId);

    if (isTempleRequest) {
      templeRequest(evt);
    } else if (isBeaconRequest) {
      beaconRequest(evt);
    } else {
      return;
    }
  },
  false
);

function templeRequest(evt: MessageEvent) {
  const { payload, reqId } = evt.data as TemplePageMessage;

  getIntercom()
    .request({
      type: TempleMessageType.PageRequest,
      origin: evt.origin,
      payload
    })
    .then((res: TempleResponse) => {
      if (res?.type === TempleMessageType.PageResponse) {
        send(
          {
            type: TemplePageMessageType.Response,
            payload: res.payload,
            reqId
          },
          evt.origin
        );
      }
    })
    .catch(err => {
      send(
        {
          type: TemplePageMessageType.ErrorResponse,
          payload: serealizeError(err),
          reqId
        },
        evt.origin
      );
    });
}

function beaconRequest(evt: MessageEvent) {
  const { origin, data } = evt;
  const encrypted = Boolean(data.encryptedPayload);
  getIntercom()
    .request({
      type: TempleMessageType.PageRequest,
      origin: origin,
      payload: data.encryptedPayload ?? data.payload,
      beacon: true,
      encrypted: Boolean(data.encryptedPayload)
    })
    .then((res: TempleResponse) => {
      if (res?.type === TempleMessageType.PageResponse && res.payload) {
        const message = {
          target: BeaconMessageTarget.Page,
          ...(res.encrypted ? { encryptedPayload: res.payload } : { payload: res.payload })
        };
        send(
          res.payload === 'pong'
            ? { ...message, sender: SENDER }
            : {
                message,
                sender: { id: SENDER.id }
              },
          origin
        );
      }
    })
    .catch(err => console.error(err));

  getIntercom()
    .request({
      type: TempleMessageType.Acknowledge,
      origin: origin,
      payload: data.encryptedPayload ?? data.payload,
      beacon: true,
      encrypted: encrypted
    })
    .then((res: TempleResponse) => {
      if (res?.type === TempleMessageType.Acknowledge) {
        const acknowledgeMessage = {
          target: BeaconMessageTarget.Page,
          ...(res.encrypted ? { encryptedPayload: res.payload } : { payload: res.payload })
        };
        send(
          {
            message: acknowledgeMessage,
            sender: { id: SENDER.id }
          },
          origin
        );
      }
    })
    .catch(err => console.error(err));
}

function send(msg: TemplePageMessage | BeaconPageMessage, targetOrigin: string) {
  if (!targetOrigin || targetOrigin === '*') return;
  window.postMessage(msg, targetOrigin);
}

const TRACK_BEACON_DISCONNECTION_INTERVAL = 1000;
function beaconIsConnected() {
  try {
    const activeAccountId = localStorage.getItem('beacon:active-account');
    const accounts: AccountInfo[] = JSON.parse(localStorage.getItem('beacon:accounts') || '[]');

    if (!Array.isArray(accounts)) return false;

    const account = accounts.find(acc => acc.accountIdentifier === activeAccountId);

    return account?.origin?.id === browser.runtime.id;
  } catch {
    return false;
  }
}

let beaconWasConnected = beaconIsConnected();
setInterval(async () => {
  const isConnected = beaconIsConnected();
  if (!isConnected && beaconWasConnected) {
    beaconRequest(
      new MessageEvent('message', {
        data: {
          // {"type":"disconnect"} in base58 encoding
          payload: 'rYiNcfGAJNzHCNK4eUj1VPy1xAWiwkXfRN',
          target: BeaconMessageTarget.Extension,
          targetId: SENDER.id
        },
        origin: window.location.origin
      })
    );
  }
  beaconWasConnected = isConnected;
}, TRACK_BEACON_DISCONNECTION_INTERVAL);

browser.storage.local.get(EVM_DEFAULT_WALLET_STORAGE_KEY).then(storage => {
  const setting = storage[EVM_DEFAULT_WALLET_STORAGE_KEY];
  const templeOnWindowEthereum = setting !== EvmDefaultWallet.Other;
  window.postMessage({ type: TEMPLE_SET_DEFAULT_PROVIDER_MSG_TYPE, templeOnWindowEthereum }, window.origin);
});

getIntercom()
  .request({
    type: TempleMessageType.PageRequest,
    origin: window.origin,
    payload: { method: 'getDefaultRpc', params: null },
    chainType: TempleChainKind.EVM
  })
  .then((res: TempleResponse) => {
    if (res?.type === TempleMessageType.PageResponse && res.payload?.data) {
      const { chainId, accounts } = res.payload.data;
      window.postMessage({ type: INIT_EVM_PROVIDER_MSG_TYPE, chainId, accounts }, window.origin);
    }
  })
  .catch(err => console.error(err));
