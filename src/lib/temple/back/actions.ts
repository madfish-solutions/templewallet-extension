import { DerivationType } from '@taquito/ledger-signer';
import { valueEncoder } from '@taquito/local-forging';
import { TezosOperationError } from '@taquito/taquito';
import { stringToBytes } from '@taquito/utils';
import {
  TempleDAppMessageType,
  TempleDAppErrorType,
  TempleDAppPermissionRequest,
  TempleDAppRequest,
  TempleDAppResponse
} from '@temple-wallet/dapp/dist/types';
import { nanoid } from 'nanoid';
import { TransactionRequest } from 'viem';
import browser, { Runtime } from 'webextension-polyfill';

import {
  CONVERSION_CHECKED_STORAGE_KEY,
  CUSTOM_TEZOS_NETWORKS_STORAGE_KEY,
  EVM_DEFAULT_WALLET_STORAGE_KEY,
  REFERRAL_WALLET_REGISTERED_STORAGE_KEY,
  SHOULD_DISABLE_NOT_ACTIVE_NETWORKS_STORAGE_KEY
} from 'lib/constants';
import { BACKGROUND_IS_WORKER } from 'lib/env';
import type { AlchemyBatchQuote } from 'lib/evm/alchemy/types';
import { putToStorage, removeFromStorage } from 'lib/storage';
import { addLocalOperation } from 'lib/temple/activity';
import * as Beacon from 'lib/temple/beacon';
import { buildFinalTezosOpParams } from 'lib/temple/helpers';
import {
  TempleState,
  TempleMessageType,
  TempleRequest,
  TempleSettings,
  TempleAccountType,
  SaveLedgerAccountInput,
  EIP6963ProviderInfo
} from 'lib/temple/types';
import { PromisesQueue, PromisesQueueCounters, delay } from 'lib/utils';
import { getOutOfTabWindowFromPortName } from 'lib/utils/out-of-tab-window';
import { EVMErrorCodes, evmRpcMethodsNames, GET_DEFAULT_WEB3_PARAMS_METHOD_NAME } from 'temple/evm/constants';
import { ErrorWithCode } from 'temple/evm/types';
import { parseTransactionRequest } from 'temple/evm/utils';
import { EvmChain } from 'temple/front';
import { TezosNetworkEssentials } from 'temple/networks';
import { loadTezosChainId } from 'temple/tezos';
import { TempleChainKind } from 'temple/types';

import { submitAlchemyBatch as submitAlchemySwap } from './alchemy';
import {
  getCurrentPermission,
  init as initTezos,
  requestPermission,
  requestOperation,
  requestSign,
  requestBroadcast,
  removeDApps as removeTezDApps,
  getDApp as getTezosDApp
} from './dapp';
import { intercom } from './defaults';
import type { DryRunResult } from './dryrun';
import { dryRunOpParams } from './dryrun';
import {
  connectEvm,
  getDefaultWeb3Params,
  getEvmPermissions,
  requestEvmPermissions,
  requestEvmPersonalSign,
  requestEvmTypedSign,
  revokeEvmPermissions,
  switchChain,
  removeDApps as removeEvmDApps,
  init as initEvm,
  recoverEvmMessageAddress,
  handleEvmRpcRequest,
  sendEvmTransactionAfterConfirm,
  addChain,
  addAsset
} from './evm-dapp';
import {
  addEthAssetPayloadValidationSchema,
  addEthChainPayloadValidationSchema,
  ethChangePermissionsPayloadValidationSchema,
  ethOldSignTypedDataValidationSchema,
  ethPersonalSignPayloadValidationSchema,
  ethSignTypedDataValidationSchema,
  personalSignRecoverPayloadValidationSchema,
  sendTransactionPayloadValidationSchema,
  switchEthChainPayloadValidationSchema
} from './evm-validation-schemas';
import { decideHandshakePairing, resolveHandshakePairing, shouldDropHandshakeForOrigin } from './handshake-pairing';
import { requestConfirm } from './request-confirm';
import {
  toFront,
  store,
  inited,
  locked,
  unlocked,
  accountsUpdated,
  settingsUpdated,
  withInited,
  withUnlocked,
  dAppQueueCountersUpdated,
  focusLocationChanged,
  popupClosed,
  popupOpened,
  tabOriginUpdated,
  sidebarOpened,
  sidebarClosed
} from './store';
import { SentTezosOperation, Vault } from './vault';

export { switchTezosAccount } from './dapp';
export { switchChain as switchEvmChain, switchAccount as switchEvmAccount } from './evm-dapp';
export { provePossession } from './prove-possession';

const ACCOUNT_OR_GROUP_NAME_PATTERN = /^.{1,16}$/;
const AUTODECLINE_AFTER = 60_000;
const BEACON_ID = `temple_wallet_${browser.runtime.id}`;
let initLocked = false;

const dAppQueue = new PromisesQueue();
const unlockQueue = new PromisesQueue();

dAppQueue.on(PromisesQueue.COUNTERS_CHANGE_EVENT_NAME, (counters: PromisesQueueCounters) => {
  dAppQueueCountersUpdated(counters);
});

const pendingPreEnqueueTezosKeys = new Set<string>();
const pendingReconnectOrigins = new Set<string>();

const castWindowId = (windowId: number | nullish) =>
  windowId === browser.windows.WINDOW_ID_NONE ? null : (windowId ?? null);
const onFocusLocationError = (error: unknown) => {
  console.error(error);
  focusLocationChanged(null);
};

let resolveInitedPromise: EmptyFn;
const initedPromise = new Promise<void>(resolve => {
  resolveInitedPromise = () => resolve();
});

export async function init() {
  const vaultExist = await Vault.isExist();
  inited(vaultExist);

  if (initLocked) {
    initLocked = false;
    locked();
  }

  try {
    browser.runtime.onConnect.addListener(port => {
      const window = getOutOfTabWindowFromPortName(port.name);

      if (!window) {
        return;
      }

      const { windowId, type } = window;
      if (type === 'sidebar') {
        sidebarOpened(windowId);
      } else {
        popupOpened(windowId);
      }

      const portPingListener = (message: unknown) => void (message === 'ping' && port.postMessage('pong'));
      port.onMessage.addListener(portPingListener);

      port.onDisconnect.addListener(() => {
        if (type === 'sidebar') {
          sidebarClosed(windowId);
        } else {
          popupClosed(windowId);
        }
        port.onMessage.removeListener(portPingListener);
      });
    });

    const onActiveTabChanged = (windowId?: number | null, tabId?: number | null) => {
      focusLocationChanged({
        windowId: castWindowId(windowId),
        tabId: tabId === browser.tabs.TAB_ID_NONE ? null : (tabId ?? null)
      });
    };
    const onActiveWindowChanged = async (windowId?: number) => {
      const newWindowId = castWindowId(windowId);
      if (newWindowId === null) {
        onActiveTabChanged();
      } else {
        try {
          onActiveTabChanged(
            newWindowId,
            (await browser.windows.get(newWindowId, { populate: true })).tabs?.find(tab => tab.active)?.id
          );
        } catch (e) {
          onFocusLocationError(e);
        }
      }
    };

    const initialWindow = await browser.windows.getCurrent({ populate: true });
    const initialTabId = initialWindow.tabs?.find(tab => tab.active)?.id;
    onActiveWindowChanged(initialWindow.id);
    onActiveTabChanged(initialWindow.id, initialTabId);

    browser.tabs.onActivated.addListener(({ windowId, tabId }) => onActiveTabChanged(windowId, tabId));
    browser.windows.onFocusChanged.addListener(onActiveWindowChanged);
  } catch (e) {
    onFocusLocationError(e);
  }

  initEvm();
  await initTezos();
  resolveInitedPromise();
}

export async function getFrontState(): Promise<TempleState> {
  const state = store.getState();
  if (state.inited) {
    if (BACKGROUND_IS_WORKER) return await unlockQueue.enqueue(async () => toFront(store.getState()));
    else return toFront(state);
  } else {
    await delay(10);

    return getFrontState();
  }
}

export function canInteractWithDApps() {
  return Vault.isExist();
}

export function sendEvmTransaction(accountPkh: HexString, network: EvmChain, txParams: TransactionRequest) {
  return withUnlocked(async ({ vault }) => {
    return await vault.sendEvmTransaction(accountPkh, network, txParams);
  });
}

export function submitAlchemyBatch(accountPkh: HexString, network: EvmChain, quote: AlchemyBatchQuote) {
  return withUnlocked(({ vault }) =>
    submitAlchemySwap(accountPkh, network, quote, () => vault.signAlchemyBatch(accountPkh, network, quote))
  );
}

export function registerNewWallet(password: string, mnemonic?: string) {
  return withInited(async () => {
    const accountPkh = await Vault.spawn(password, mnemonic);
    await unlock(password);

    return accountPkh;
  });
}

export async function lock() {
  if (!(await Vault.isExist())) {
    return;
  }

  if (!store.getState().inited) initLocked = true;
  if (BACKGROUND_IS_WORKER) await Vault.forgetSession();

  return withInited(() => {
    locked();
  });
}

export function unlock(password: string) {
  return withInited(() =>
    unlockQueue.enqueue(async () => {
      const vault = await Vault.setup(password, BACKGROUND_IS_WORKER);
      const accounts = await vault.fetchAccounts();
      const settings = await vault.fetchSettings();
      unlocked({ vault, accounts, settings });
    })
  );
}

export async function unlockFromSession() {
  await unlockQueue.enqueue(async () => {
    const vault = await Vault.recoverFromSession();
    if (vault == null) return;
    const accounts = await vault.fetchAccounts();
    const settings = await vault.fetchSettings();
    unlocked({ vault, accounts, settings });
  });
}

export function findFreeHDAccountIndex(walletId: string) {
  return withUnlocked(({ vault }) => vault.findFreeHDAccountIndex(walletId));
}

export function createHDAccount(walletId: string, name?: string, hdIndex?: number) {
  return withUnlocked(async ({ vault }) => {
    if (name) {
      name = name.trim();
      if (!ACCOUNT_OR_GROUP_NAME_PATTERN.test(name)) {
        throw new Error('Invalid name. It should be 1-16 characters');
      }
    }

    const updatedAccounts = await vault.createHDAccount(walletId, name, hdIndex);
    accountsUpdated(updatedAccounts);
  });
}

export function revealMnemonic(walletId: string, password: string) {
  return withUnlocked(() => Vault.revealMnemonic(walletId, password));
}

export function generateSyncPayload(password: string, walletId: string) {
  return withUnlocked(() => Vault.generateSyncPayload(password, walletId));
}

export function revealPrivateKey(address: string, password: string) {
  return withUnlocked(() => Vault.revealPrivateKey(address, password));
}

export function revealPublicKey(accountAddress: string) {
  return withUnlocked(({ vault }) => vault.revealPublicKey(accountAddress));
}

export function removeAccount(id: string, password: string) {
  return withUnlocked(async () => {
    const { newAccounts } = await Vault.removeAccount(id, password);
    accountsUpdated(newAccounts);
  });
}

export function setAccountHidden(id: string, value: boolean) {
  return withUnlocked(async ({ vault }) => {
    const updatedAccounts = await vault.setAccountHidden(id, value);
    accountsUpdated(updatedAccounts);
  });
}

export function editAccount(id: string, name: string) {
  return withUnlocked(async ({ vault }) => {
    name = name.trim();
    if (!ACCOUNT_OR_GROUP_NAME_PATTERN.test(name)) {
      throw new Error('Invalid name. It should be 1-16 characters');
    }

    const updatedAccounts = await vault.editAccountName(id, name);
    accountsUpdated(updatedAccounts);
  });
}

export function importAccount(chain: TempleChainKind, privateKey: string, encPassword?: string) {
  return withUnlocked(async ({ vault }) => {
    const updatedAccounts = await vault.importAccount(chain, privateKey, encPassword);
    accountsUpdated(updatedAccounts);
  });
}

export function importMnemonicAccount(mnemonic: string, password?: string, derivationPath?: string) {
  return withUnlocked(async ({ vault }) => {
    const updatedAccounts = await vault.importMnemonicAccount(mnemonic, password, derivationPath);
    accountsUpdated(updatedAccounts);
  });
}

export function importWatchOnlyAccount(chain: TempleChainKind, address: string, chainId?: string) {
  return withUnlocked(async ({ vault }) => {
    const updatedAccounts = await vault.importWatchOnlyAccount(chain, address, chainId);
    accountsUpdated(updatedAccounts);
  });
}

export function getLedgerEVMPk(derivationPath?: string) {
  return withUnlocked(async ({ vault }) => await vault.getLedgerEVMPk(derivationPath));
}

export function getLedgerTezosPk(derivationPath?: string, derivationType?: DerivationType) {
  return withUnlocked(async ({ vault }) => await vault.getLedgerTezosPk(derivationPath, derivationType));
}

export function createLedgerAccount(input: SaveLedgerAccountInput) {
  return withUnlocked(async ({ vault }) => {
    const updatedAccounts = await vault.createLedgerAccount(input);
    accountsUpdated(updatedAccounts);
  });
}

export function updateSettings(settings: Partial<TempleSettings>) {
  return withUnlocked(async ({ vault }) => {
    const updatedSettings = await vault.updateSettings(settings);

    putToStorage(CUSTOM_TEZOS_NETWORKS_STORAGE_KEY, updatedSettings.customTezosNetworks);

    if (settings.evmDefaultWallet !== undefined) {
      putToStorage(EVM_DEFAULT_WALLET_STORAGE_KEY, settings.evmDefaultWallet);
      intercom.broadcast({
        type: TempleMessageType.TempleEvmDefaultWalletChanged,
        evmDefaultWallet: settings.evmDefaultWallet
      });
    }

    settingsUpdated(updatedSettings);
  });
}

export function removeHdWallet(id: string, password: string) {
  return withUnlocked(async () => {
    const { newAccounts } = await Vault.removeHdWallet(id, password);
    accountsUpdated(newAccounts);
  });
}

export function removeAccountsByType(type: Exclude<TempleAccountType, TempleAccountType.HD>, password: string) {
  return withUnlocked(async () => {
    const newAccounts = await Vault.removeAccountsByType(type, password);
    accountsUpdated(newAccounts);
  });
}

export function createOrImportWallet(mnemonic?: string) {
  return withUnlocked(async ({ vault }) => {
    const { newAccounts } = await vault.createOrImportWallet(mnemonic);
    accountsUpdated(newAccounts);
  });
}

export async function removeDAppSession(origins: string[]) {
  return {
    [TempleChainKind.Tezos]: await removeTezDApps(origins),
    [TempleChainKind.EVM]: await removeEvmDApps(origins)
  };
}

export function sendOperations(
  port: Runtime.Port,
  id: string,
  sourcePkh: string,
  network: TezosNetworkEssentials,
  opParams: any[],
  straightaway?: boolean
): Promise<{ opHash: string; startingBlockLevel: number }> {
  return withUnlocked(async ({ vault }) => {
    const sourcePublicKey = await revealPublicKey(sourcePkh);
    const dryRunResult = await dryRunOpParams({
      opParams,
      network,
      sourcePkh,
      sourcePublicKey,
      apply3RouteGasWorkaround: true
    });
    if (dryRunResult && dryRunResult.result) {
      opParams = dryRunResult.result.opParams;
    }

    return new Promise(async (resolve, reject) => {
      if (straightaway) {
        try {
          const sentOperation = await vault.sendOperations(sourcePkh, network, opParams);

          await safeAddLocalOperation(network.rpcBaseURL, sentOperation);

          resolve({ opHash: sentOperation.hash, startingBlockLevel: sentOperation.startingBlockLevel });
        } catch (err: any) {
          reject(err);
        }
      } else {
        return promisableUnlock(resolve, reject, port, id, sourcePkh, network, opParams, dryRunResult);
      }
    });
  });
}

const promisableUnlock = async (
  resolve: (arg: { opHash: string; startingBlockLevel: number }) => void,
  reject: (err: Error) => void,
  port: Runtime.Port,
  id: string,
  sourcePkh: string,
  network: TezosNetworkEssentials,
  opParams: any[],
  dryRunResult: DryRunResult | null
) => {
  intercom.notify(port, {
    type: TempleMessageType.ConfirmationRequested,
    id,
    payload: {
      type: 'operations',
      sourcePkh,
      network,
      opParams,
      ...((dryRunResult && dryRunResult.result) ?? {})
    },
    ...(dryRunResult && dryRunResult.error ? { error: dryRunResult } : {})
  });

  let closing = false;

  const decline = () => {
    reject(new Error('Declined'));
  };
  const declineAndClose = () => {
    decline();
    closing = close(closing, port, id, stopTimeout, stopRequestListening, stopDisconnectListening);
  };

  const stopRequestListening = intercom.onRequest(async (req: TempleRequest, reqPort) => {
    if (reqPort === port && req?.type === TempleMessageType.ConfirmationRequest && req?.id === id) {
      const { confirmed, modifiedStorageLimit, modifiedTotalFee } = req;
      if (confirmed) {
        try {
          const sentOperation = await withUnlocked(({ vault }) =>
            vault.sendOperations(
              sourcePkh,
              network,
              buildFinalTezosOpParams(opParams, modifiedTotalFee, modifiedStorageLimit)
            )
          );

          await safeAddLocalOperation(network.rpcBaseURL, sentOperation);

          resolve({ opHash: sentOperation.hash, startingBlockLevel: sentOperation.startingBlockLevel });
        } catch (err: any) {
          if (err instanceof TezosOperationError) {
            reject(err);
          } else {
            throw err;
          }
        }
      } else {
        decline();
      }

      closing = close(closing, port, id, stopTimeout, stopRequestListening, stopDisconnectListening);

      return {
        type: TempleMessageType.ConfirmationResponse
      };
    }
    return undefined;
  });

  const stopDisconnectListening = intercom.onDisconnect(port, declineAndClose);

  // Decline after timeout
  const t = setTimeout(declineAndClose, AUTODECLINE_AFTER);
  const stopTimeout = () => clearTimeout(t);
};

const safeAddLocalOperation = async (networkRpc: string, { hash, results }: SentTezosOperation) => {
  if (!results) return;

  try {
    const chainId = await loadTezosChainId(networkRpc);
    await addLocalOperation(chainId, hash, results);
  } catch {}
};

export function sign(
  port: Runtime.Port,
  id: string,
  sourcePkh: string,
  network: TezosNetworkEssentials,
  bytes: string,
  watermark?: string
) {
  return withUnlocked(
    () =>
      new Promise(async (resolve, reject) => {
        intercom.notify(port, {
          type: TempleMessageType.ConfirmationRequested,
          id,
          payload: {
            type: 'sign',
            sourcePkh,
            network,
            bytes,
            watermark
          }
        });

        let closing = false;

        const decline = () => {
          reject(new Error('Declined'));
        };
        const declineAndClose = () => {
          decline();
          closing = close(closing, port, id, stopTimeout, stopRequestListening, stopDisconnectListening);
        };

        const stopRequestListening = intercom.onRequest(async (req: TempleRequest, reqPort) => {
          if (reqPort === port && req?.type === TempleMessageType.ConfirmationRequest && req?.id === id) {
            if (req.confirmed) {
              const result = await withUnlocked(({ vault }) => vault.sign(sourcePkh, bytes, watermark));
              resolve(result);
            } else {
              decline();
            }

            closing = close(closing, port, id, stopTimeout, stopRequestListening, stopDisconnectListening);

            return {
              type: TempleMessageType.ConfirmationResponse
            };
          }
          return undefined;
        });

        const stopDisconnectListening = intercom.onDisconnect(port, declineAndClose);

        // Decline after timeout
        const t = setTimeout(declineAndClose, AUTODECLINE_AFTER);
        const stopTimeout = () => clearTimeout(t);
      })
  );
}

export async function silentSign(accountPkh: string, message: string, watermark?: string) {
  const bytes = '05' + valueEncoder({ string: message });

  return withUnlocked(({ vault }) => vault.sign(accountPkh, bytes, watermark));
}

export async function silentEvmSign(accountPkh: string, message: string) {
  return withUnlocked(({ vault }) => vault.signEvmMessage(accountPkh, message));
}

export async function processDApp(origin: string, req: TempleDAppRequest): Promise<TempleDAppResponse | void> {
  switch (req?.type) {
    case TempleDAppMessageType.GetCurrentPermissionRequest:
      return withInited(() => getCurrentPermission(origin));

    case TempleDAppMessageType.PermissionRequest:
      return withInited(() => dAppQueue.enqueue(() => requestPermission(origin, req)));

    case TempleDAppMessageType.OperationRequest: {
      const tezosKey = ['tezos_ops_pre-enqueue', origin, req.sourcePkh, JSON.stringify(req.opParams)].join('|');

      if (pendingPreEnqueueTezosKeys.has(tezosKey)) {
        throw new Error(TempleDAppErrorType.NotGranted);
      }
      pendingPreEnqueueTezosKeys.add(tezosKey);

      const promise = withInited(() => dAppQueue.enqueue(() => requestOperation(origin, req)));
      promise.finally(() => pendingPreEnqueueTezosKeys.delete(tezosKey));
      return promise;
    }

    case TempleDAppMessageType.SignRequest:
      return withInited(() => dAppQueue.enqueue(() => requestSign(origin, req)));

    case TempleDAppMessageType.BroadcastRequest:
      return withInited(() => requestBroadcast(origin, req));
  }
}

interface EvmRequestPayload {
  method: string;
  params: unknown;
}

export async function processEvmDApp(
  origin: string,
  payload: EvmRequestPayload,
  chainId: string,
  iconUrl?: string,
  providers?: EIP6963ProviderInfo[]
) {
  const { method, params } = payload;
  let methodHandler: () => Promise<any>;
  let requiresConfirm = true;

  switch (method) {
    case GET_DEFAULT_WEB3_PARAMS_METHOD_NAME:
      methodHandler = () => getDefaultWeb3Params(origin);
      requiresConfirm = false;
      break;
    case evmRpcMethodsNames.eth_requestAccounts:
      methodHandler = () => connectEvm(origin, chainId, iconUrl, providers);
      break;
    case evmRpcMethodsNames.wallet_watchAsset:
      const validatedParams = addEthAssetPayloadValidationSchema.validateSync(params);
      methodHandler = () => addAsset(origin, chainId, validatedParams);
      break;
    case evmRpcMethodsNames.wallet_addEthereumChain:
      const [chainMetadata] = addEthChainPayloadValidationSchema.validateSync(params);
      methodHandler = () => addChain(origin, chainId, chainMetadata);
      break;
    case evmRpcMethodsNames.wallet_switchEthereumChain:
      const [{ chainId: destinationChainId }] = switchEthChainPayloadValidationSchema.validateSync(params);
      methodHandler = () => switchChain(origin, destinationChainId, false);
      requiresConfirm = false;
      break;
    case evmRpcMethodsNames.eth_signTypedData:
    case evmRpcMethodsNames.eth_signTypedData_v1:
      const [oldTypedData, oldTypedSignerPkh] = ethOldSignTypedDataValidationSchema.validateSync(params);
      methodHandler = () => requestEvmTypedSign(origin, oldTypedSignerPkh, chainId, oldTypedData, iconUrl);
      break;
    case evmRpcMethodsNames.eth_signTypedData_v3:
    case evmRpcMethodsNames.eth_signTypedData_v4:
      const [typedSignerPkh, typedData] = ethSignTypedDataValidationSchema.validateSync(params);
      methodHandler = () => requestEvmTypedSign(origin, typedSignerPkh, chainId, typedData, iconUrl);
      break;
    case evmRpcMethodsNames.personal_sign:
      const [personalSignData, personalSignerPkh] = ethPersonalSignPayloadValidationSchema.validateSync(params);
      methodHandler = () =>
        requestEvmPersonalSign(origin, personalSignerPkh, chainId, { raw: personalSignData }, iconUrl);
      break;
    case evmRpcMethodsNames.wallet_getPermissions:
      methodHandler = () => getEvmPermissions(origin);
      requiresConfirm = false;
      break;
    case evmRpcMethodsNames.wallet_requestPermissions:
      const [requestPermissionsPayload] = ethChangePermissionsPayloadValidationSchema.validateSync(params);
      methodHandler = () => requestEvmPermissions(origin, chainId, requestPermissionsPayload, iconUrl, providers);
      break;
    case evmRpcMethodsNames.wallet_revokePermissions:
      const [revokePermissionsPayload] = ethChangePermissionsPayloadValidationSchema.validateSync(params);
      methodHandler = () => revokeEvmPermissions(origin, revokePermissionsPayload);
      break;
    case evmRpcMethodsNames.personal_ecRecover:
      const [message, signature] = personalSignRecoverPayloadValidationSchema.validateSync(params);
      methodHandler = () => recoverEvmMessageAddress(message, signature);
      requiresConfirm = false;
      break;
    case evmRpcMethodsNames.wallet_sendTransaction:
    case evmRpcMethodsNames.eth_sendTransaction:
      let req: TransactionRequest;
      try {
        req = parseTransactionRequest(sendTransactionPayloadValidationSchema.validateSync(params)[0]);
      } catch (e: any) {
        throw new ErrorWithCode(EVMErrorCodes.INVALID_PARAMS, e.message ?? 'Invalid transaction request');
      }
      methodHandler = () => sendEvmTransactionAfterConfirm(origin, chainId, req, iconUrl);
      break;
    default:
      methodHandler = () => handleEvmRpcRequest(origin, payload, chainId);
      requiresConfirm = false;
  }

  return requiresConfirm ? withInited(() => dAppQueue.enqueue(methodHandler)) : methodHandler();
}

export async function getBeaconMessage(origin: string, msg: string, encrypted = false) {
  return Beacon.openBeaconMessage(origin, msg, encrypted);
}

type ProcessedBeaconMessage = {
  payload: string;
  encrypted?: boolean;
};

function confirmHandshakeRequest(
  origin: string,
  req: Beacon.PostMessagePairingRequest,
  session: { pkh: string; pairedAt?: number }
) {
  const id = nanoid();

  return new Promise<boolean>(resolve => {
    let settled = false;
    const finish = (confirmed: boolean) => {
      if (settled) return;
      settled = true;
      resolve(confirmed);
    };

    void requestConfirm({
      id,
      payload: {
        type: 'handshake',
        origin,
        chainType: TempleChainKind.Tezos,
        appMeta: {
          name: (typeof req.name === 'string' && req.name.trim()) || origin,
          ...(typeof req.icon === 'string' ? { icon: req.icon } : {})
        },
        publicKey: req.publicKey,
        pairedAccountPkh: session.pkh,
        ...(session.pairedAt != null ? { pairedAt: session.pairedAt } : {})
      },
      onDecline: async () => {
        const connectedDApp = await getTezosDApp(origin).catch(() => null);
        if (connectedDApp === undefined) {
          Beacon.removeDAppPublicKey(origin);
        }
        finish(false);
      },
      handleIntercomRequest: async (confirmReq, decline) => {
        if (confirmReq?.type !== TempleMessageType.DAppHandshakeConfirmationRequest || confirmReq.id !== id) {
          return undefined;
        }

        if (confirmReq.confirmed) {
          finish(true);
        } else {
          decline();
        }

        return {
          type: TempleMessageType.DAppHandshakeConfirmationResponse,
          keepConfirmationWindowOpen: confirmReq.confirmed
        };
      }
    }).catch(() => finish(false));
  });
}

async function acceptHandshakePairing(origin: string, req: Beacon.PostMessagePairingRequest) {
  const storedPublicKey = (await Beacon.getDAppPublicKey(origin)) ?? undefined;
  const connectedDApp = await getTezosDApp(origin);

  return resolveHandshakePairing({
    origin,
    requestPublicKey: req.publicKey,
    storedPublicKey,
    session: connectedDApp,
    confirmReconnect: session => withInited(() => confirmHandshakeRequest(origin, req, session)),
    savePublicKey: Beacon.saveDAppPublicKey
  });
}

async function abortHandshakeResponse(
  resBase: { version: string; id: string; beaconId?: string; senderId?: string },
  encrypted: boolean,
  recipientPubKey: string | null
) {
  const errorMsg = Beacon.encodeMessage<Beacon.Response>({
    ...resBase,
    type: Beacon.MessageType.Error,
    errorType: Beacon.ErrorType.ABORTED_ERROR
  });

  return makeOptionallyEncryptedResponse(errorMsg, encrypted, recipientPubKey);
}

async function makeOptionallyEncryptedResponse(payload: string, encrypted: boolean, recipientPubKey: string | null) {
  if (encrypted && recipientPubKey) {
    return {
      payload: await Beacon.encryptMessage(payload, recipientPubKey),
      encrypted: true
    };
  }

  return { payload };
}

export function resetExtension(password: string) {
  return withUnlocked(async () =>
    Promise.all([
      Vault.reset(password),
      removeFromStorage([
        CONVERSION_CHECKED_STORAGE_KEY,
        REFERRAL_WALLET_REGISTERED_STORAGE_KEY,
        SHOULD_DISABLE_NOT_ACTIVE_NETWORKS_STORAGE_KEY
      ])
    ])
  );
}

export async function processBeacon(
  origin: string,
  msg: string,
  encrypted = false
): Promise<ProcessedBeaconMessage | undefined> {
  await initedPromise;

  const { req, recipientPubKey, payload } = await getBeaconMessage(origin, msg, encrypted);
  if (payload) {
    return payload;
  }
  if (!req) {
    return;
  }

  // Process Disconnect
  if (req.type === Beacon.MessageType.Disconnect) {
    await removeTezDApps([origin]);
    return;
  }

  const resBase = {
    version: req.version,
    id: req.id,
    ...(req.beaconId ? { beaconId: BEACON_ID } : { senderId: await Beacon.getSenderId() })
  };

  // Process handshake
  if (req.type === Beacon.MessageType.HandshakeRequest) {
    if (shouldDropHandshakeForOrigin(origin, pendingReconnectOrigins)) {
      return abortHandshakeResponse(resBase, encrypted, recipientPubKey);
    }

    const storedPublicKey = (await Beacon.getDAppPublicKey(origin)) ?? undefined;
    const connectedDApp = await getTezosDApp(origin);
    const handshakeDecision = decideHandshakePairing({
      storedPublicKey,
      requestPublicKey: req.publicKey,
      hasSession: Boolean(connectedDApp)
    });

    if (handshakeDecision === 'reconnect') {
      if (shouldDropHandshakeForOrigin(origin, pendingReconnectOrigins)) {
        return abortHandshakeResponse(resBase, encrypted, recipientPubKey);
      }
      pendingReconnectOrigins.add(origin);
    }

    try {
      const newKeyPair = await Beacon.getOrCreateKeyPair();
      const newCryptobox = await Beacon.sealCryptobox(
        JSON.stringify({
          ...resBase,
          ...Beacon.PAIRING_RESPONSE_BASE,
          publicKey: Beacon.toHex(newKeyPair.publicKey)
        }),
        Beacon.fromHex(req.publicKey)
      );

      const keysHaveBeenWritten = await dAppQueue.enqueue(() => acceptHandshakePairing(origin, req));

      if (keysHaveBeenWritten) {
        return { payload: newCryptobox };
      }

      return abortHandshakeResponse(resBase, encrypted, recipientPubKey);
    } finally {
      if (handshakeDecision === 'reconnect') {
        pendingReconnectOrigins.delete(origin);
      }
    }
  }

  const res = await getBeaconResponse(req, resBase, origin);

  const resMsg = Beacon.encodeMessage<Beacon.Response>(res);

  return makeOptionallyEncryptedResponse(resMsg, encrypted, recipientPubKey);
}

const getBeaconResponse = async (req: Beacon.Request, resBase: any, origin: string): Promise<Beacon.Response> => {
  try {
    try {
      return await formatTempleReq(getTempleReq(req), req, resBase, origin);
    } catch (err: any) {
      if (err instanceof TezosOperationError) {
        throw err;
      }

      // Map Temple DApp error to Beacon error
      const beaconErrorType = (() => {
        switch (err?.message) {
          case TempleDAppErrorType.InvalidParams:
            return Beacon.ErrorType.PARAMETERS_INVALID_ERROR;

          case TempleDAppErrorType.NotFound:
          case TempleDAppErrorType.NotGranted:
            return req.beaconId ? Beacon.ErrorType.NOT_GRANTED_ERROR : Beacon.ErrorType.ABORTED_ERROR;

          default:
            return err?.message;
        }
      })();

      throw new Error(beaconErrorType);
    }
  } catch (err: any) {
    return {
      ...resBase,
      type: Beacon.MessageType.Error,
      errorType: (() => {
        switch (true) {
          case err instanceof TezosOperationError:
            return Beacon.ErrorType.TRANSACTION_INVALID_ERROR;

          case err?.message in Beacon.ErrorType:
            return err.message;

          default:
            return Beacon.ErrorType.UNKNOWN_ERROR;
        }
      })(),
      errorData: getErrorData(err)
    };
  }
};

const getTempleReq = (req: Beacon.Request): TempleDAppRequest | void => {
  switch (req.type) {
    case Beacon.MessageType.PermissionRequest:
      const network =
        req.network.type === Beacon.NetworkType.CUSTOM
          ? {
              name: req.network.name!,
              rpc: req.network.rpcUrl!
            }
          : (req.network.type as TempleDAppPermissionRequest['network']);

      return {
        type: TempleDAppMessageType.PermissionRequest,
        network: network,
        appMeta: req.appMetadata,
        force: true
      };

    case Beacon.MessageType.OperationRequest:
      return {
        type: TempleDAppMessageType.OperationRequest,
        sourcePkh: req.sourceAddress,
        opParams: req.operationDetails.map(Beacon.formatOpParams)
      };

    case Beacon.MessageType.SignPayloadRequest:
      return {
        type: TempleDAppMessageType.SignRequest,
        sourcePkh: req.sourceAddress,
        payload: req.signingType === Beacon.SigningType.RAW ? generateRawPayloadBytes(req.payload) : req.payload
      };

    case Beacon.MessageType.BroadcastRequest:
      return {
        type: TempleDAppMessageType.BroadcastRequest,
        signedOpBytes: req.signedTransaction
      };
  }
};

const formatTempleReq = async (
  templeReq: TempleDAppRequest | void,
  req: Beacon.Request,
  resBase: any,
  origin: string
) => {
  if (templeReq) {
    const templeRes = await processDApp(origin, templeReq);

    if (templeRes) {
      // Map Temple DApp response to Beacon response
      switch (templeRes.type) {
        case TempleDAppMessageType.PermissionResponse:
          return {
            ...resBase,
            type: Beacon.MessageType.PermissionResponse,
            walletType: 'implicit',
            publicKey: templeRes.publicKey,
            network: (req as Beacon.PermissionRequest).network,
            scopes: [Beacon.PermissionScope.OPERATION_REQUEST, Beacon.PermissionScope.SIGN]
          };

        case TempleDAppMessageType.OperationResponse:
          return {
            ...resBase,
            type: Beacon.MessageType.OperationResponse,
            transactionHash: templeRes.opHash
          };

        case TempleDAppMessageType.SignResponse:
          return {
            ...resBase,
            type: Beacon.MessageType.SignPayloadResponse,
            signature: templeRes.signature,
            signingType: req.type === Beacon.MessageType.SignPayloadRequest ? req.signingType : undefined
          };

        case TempleDAppMessageType.BroadcastResponse:
          return {
            ...resBase,
            type: Beacon.MessageType.BroadcastResponse,
            transactionHash: templeRes.opHash
          };
      }
    }
  }

  throw new Error(Beacon.ErrorType.UNKNOWN_ERROR);
};

function getErrorData(err: any) {
  return err instanceof TezosOperationError ? err.errors.map(({ contract_code, ...rest }: any) => rest) : undefined;
}

function generateRawPayloadBytes(payload: string) {
  const bytes = stringToBytes(Buffer.from(payload, 'utf8').toString('hex'));
  // https://tezostaquito.io/docs/signing/
  return `0501${stringToBytes(String(bytes.length))}${bytes}`;
}

const close = (
  closing: boolean,
  port: Runtime.Port,
  id: string,
  stopTimeout: any,
  stopRequestListening: any,
  stopDisconnectListening: any
) => {
  let innerClosing = closing;
  if (innerClosing) return innerClosing;
  innerClosing = true;

  try {
    stopTimeout();
    stopRequestListening();
    stopDisconnectListening();

    intercom.notify(port, {
      type: TempleMessageType.ConfirmationExpired,
      id
    });
  } catch (_err) {}
  return innerClosing;
};

export function setTabOrigin(tabId: number, origin: string) {
  tabOriginUpdated({ tabId, origin });
}
