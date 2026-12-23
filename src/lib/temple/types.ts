import type { RawSignResult } from '@taquito/core';
import type { DerivationType } from '@taquito/ledger-signer';
import type { TempleDAppMetadata } from '@temple-wallet/dapp/dist/types';
import BigNumber from 'bignumber.js';
import type { RpcTransactionRequest, SignableMessage, TypedDataDefinition } from 'viem';

import type { DAppsSessionsRecord } from 'app/storage/dapps';
import type { AlchemyBatchQuote } from 'lib/evm/alchemy/types';
import type { NotificationInterface } from 'lib/notifications';
import type { PromisesQueueCounters } from 'lib/utils';
import type { EvmEstimationData, SerializedEvmEstimationData } from 'temple/evm/estimate';
import type { TypedDataV1 } from 'temple/evm/typed-data-v1';
import type { SerializedBigints } from 'temple/evm/utils';
import type { EvmChain } from 'temple/front';
import type {
  EvmNetworkEssentials,
  StoredEvmNetwork,
  StoredTezosNetwork,
  TezosNetworkEssentials
} from 'temple/networks';
import type { TempleChainKind } from 'temple/types';

import type {
  TempleSendPageEventRequest,
  TempleSendPageEventResponse,
  TempleSendTrackEventRequest,
  TempleSendTrackEventResponse
} from './analytics-types';

export { DerivationType };

export interface WalletSpecs {
  name: string;
  createdAt: number;
}

export interface FocusLocation {
  windowId: number | null;
  tabId: number | null;
}

export interface TempleState {
  dAppQueueCounters: PromisesQueueCounters;
  dAppPendingConfirmationId: string | null;
  status: TempleStatus;
  accounts: StoredAccount[];
  settings: TempleSettings | null;
  focusLocation: FocusLocation | null;
  windowsWithPopups: (number | null)[];
  windowsWithSidebars: (number | null)[];
  tabsOrigins: Partial<Record<number, string>>;
}

export const TEZOS_MAINNET_CHAIN_ID = 'NetXdQprcVkpaWU';
export const TEZOS_SHADOWNET_CHAIN_ID = 'NetXsqzbfFenSTS';
export const TEZOS_GHOSTNET_CHAIN_ID = 'NetXnHfVqm9iesp';
const TEZOS_X_CHAIN_ID = 'NetXY2oPPzkxUW1';
export const ETHEREUM_MAINNET_CHAIN_ID = 1;
export const ETHEREUM_HOODI_CHAIN_ID = 560048;
export const ETHERLINK_MAINNET_CHAIN_ID = 42793;
export const COMMON_MAINNET_CHAIN_IDS = {
  polygon: 137,
  bsc: 56,
  avalanche: 43114,
  optimism: 10,
  arbitrum: 42161,
  base: 8453,
  rootstock: 30
} as const;
export const ETH_SEPOLIA_CHAIN_ID = 11155111;
export const COMMON_TESTNET_CHAIN_IDS = {
  polygon: 80002,
  bsc: 97,
  avalanche: 43113,
  optimism: 11155420,
  arbitrum: 421614,
  base: 84532,
  etherlink: 128123,
  rootstock: 31
} as const;

export enum TempleTezosChainId {
  Mainnet = TEZOS_MAINNET_CHAIN_ID,
  Shadownet = TEZOS_SHADOWNET_CHAIN_ID,
  Ghostnet = TEZOS_GHOSTNET_CHAIN_ID,
  Tezlink = 'NetXH1LUfGPNMYw',
  Rio = 'NetXPdgaoabtBth',
  Seoul = 'NetXd56aBs1aeW3',
  Tallinn = 'NetXe8DbhW9A1eS',
  Dcp = 'NetXooyhiru73tk',
  DcpTest = 'NetXZb3Lz8FsrZx',
  TezosX = TEZOS_X_CHAIN_ID
}

export enum TempleStatus {
  Idle,
  Locked,
  Ready
}

type EvmEstimationDataFallback = { gasPrice: bigint; type: 'legacy' | 'eip1559' };

export type EvmEstimationDataWithFallback = EvmEstimationData | EvmEstimationDataFallback;

export type SerializedEvmEstimationDataWithFallback =
  | SerializedEvmEstimationData
  | SerializedBigints<EvmEstimationDataFallback>;

export type StoredAccount =
  | StoredHDAccount
  | StoredImportedAccount
  | StoredLedgerAccount
  | StoredManagedKTAccount
  | StoredWatchOnlyAccount;

interface StoredLedgerAccount extends StoredAccountBase {
  type: TempleAccountType.Ledger;
  chain: TempleChainKind;
  address: string;
  derivationPath: string;
}

export type SaveLedgerAccountInput = Omit<StoredLedgerAccount, 'id' | 'type'> & { publicKey: string };

interface StoredImportedAccount extends StoredAccountBase {
  type: TempleAccountType.Imported;
  chain: TempleChainKind;
  address: string;
}

export interface StoredHDAccount extends StoredAccountBase {
  type: TempleAccountType.HD;
  hdIndex: number;
  tezosAddress: string;
  evmAddress: string;
  walletId: string;
}

interface StoredManagedKTAccount extends StoredAccountBase {
  type: TempleAccountType.ManagedKT;
  tezosAddress: string;
  chainId: string;
  owner: string;
}

interface StoredWatchOnlyAccount extends StoredAccountBase {
  type: TempleAccountType.WatchOnly;
  chain: TempleChainKind;
  address: string;
  /** For contract addresses */
  chainId?: string;
}

export interface StoredAccountBase {
  id: string;
  type: TempleAccountType;
  name: string;
  derivationPath?: string;
  derivationType?: DerivationType;
  hidden?: boolean;
}

export enum TempleAccountType {
  HD,
  Imported,
  Ledger,
  ManagedKT,
  WatchOnly
}

export interface DisplayedGroup {
  id: string;
  name: string;
  accounts: StoredAccount[];
  type: TempleAccountType;
}

export enum EvmDefaultWallet {
  AlwaysAsk = 'always_ask',
  Other = 'other'
}

export interface TempleSettings {
  customTezosNetworks?: StoredTezosNetwork[];
  customEvmNetworks?: StoredEvmNetwork[];
  contacts?: TempleContact[];
  evmDefaultWallet?: EvmDefaultWallet;
  /** @deprecated */
  customNetworks?: StoredTezosNetwork[];
}

export enum TempleSharedStorageKey {
  /** @deprecated */
  DAppEnabled = 'dappenabled', // rm
  /** @deprecated */
  LockUpEnabled = 'lock_up',
  PasswordAttempts = 'passwordAttempts',
  TimeLock = 'timelock'
}

export interface TempleContact {
  address: string;
  name: string;
  addedAt?: number;
  accountInWallet?: boolean;
}

/**
 * Internal confirmation payloads
 */
interface TempleConfirmationPayloadBase {
  type: string;
  sourcePkh: string;
  network: TezosNetworkEssentials;
}

interface TempleSignConfirmationPayload extends TempleConfirmationPayloadBase {
  type: 'sign';
  bytes: string;
  watermark?: string;
}

interface TempleOpsConfirmationPayload extends TempleConfirmationPayloadBase {
  type: 'operations';
  opParams: any[];
  bytesToSign?: string;
  rawToSign?: any;
  estimates?: SerializedEstimate[];
}

export type TempleConfirmationPayload = TempleSignConfirmationPayload | TempleOpsConfirmationPayload;

/**
 * DApp confirmation payloads
 */

export interface DAppMetadata extends TempleDAppMetadata {
  icon?: string;
}

export interface EIP6963ProviderInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns?: string;
}

/**
 * https://eips.ethereum.org/EIPS/eip-747
 */

export interface WatchAssetParameters {
  type: string; // The asset's interface, e.g. 'ERC20'
  options: WatchAssetOptions;
}

interface WatchAssetOptions {
  address: HexString;
  chainId?: number; // If empty, defaults to the current chain ID.
  name?: string;
  symbol?: string;
  decimals?: number;
}

export interface EvmAssetToAddMetadata extends WatchAssetOptions {
  chainId: number;
}

export interface BlockExplorer {
  name: string;
  url: string;
  id: string;
  default: boolean;
}

/**
 * https://eips.ethereum.org/EIPS/eip-3085
 */

export interface AddEthereumChainParameter {
  chainId: string;
  chainName: string;
  nativeCurrency: {
    symbol: string;
    name: string;
    decimals: number;
  };
  rpcUrls: string[];
  blockExplorerUrls?: string[];
  iconUrls?: string[];
}

export interface EvmChainToAddMetadata {
  chainId: string;
  name: string;
  nativeCurrency: {
    symbol: string;
    name: string;
    decimals: number;
  };
  rpcUrl: string;
  blockExplorerUrl?: string;
}

interface TempleDAppPayloadBase {
  type: string;
  origin: string;
  appMeta: DAppMetadata;
  error?: any;
  chainType?: TempleChainKind;
}

interface TempleTezosDAppPayloadBase extends TempleDAppPayloadBase {
  network: TezosNetworkEssentials;
  chainType?: TempleChainKind.Tezos;
}

interface TempleEvmDAppPayloadBase extends TempleDAppPayloadBase {
  chainId: string;
  chainType: TempleChainKind.EVM;
}

interface TempleTezosDAppConnectPayload extends TempleTezosDAppPayloadBase {
  type: 'connect';
}

interface TempleEvmDAppConnectPayload extends TempleEvmDAppPayloadBase {
  type: 'connect';
  providers?: EIP6963ProviderInfo[];
}

export interface SerializedEstimate {
  minimalFeePerStorageByteMutez: string | number;
  opSize: string | number;
  burnFeeMutez: number;
  consumedMilligas: number;
  gasLimit: number;
  minimalFeeMutez: number;
  storageLimit: number;
  suggestedFeeMutez: number;
  totalCost: number;
  usingBaseFeeMutez: number;
}

interface TempleEvmDAppAddChainPayload extends TempleEvmDAppPayloadBase {
  type: 'add_chain';
  metadata: EvmChainToAddMetadata;
}

interface TempleEvmDAppAddAssetPayload extends TempleEvmDAppPayloadBase {
  type: 'add_asset';
  metadata: EvmAssetToAddMetadata;
}

export interface TempleTezosDAppOperationsPayload extends TempleTezosDAppPayloadBase {
  type: 'confirm_operations';
  sourcePkh: string;
  sourcePublicKey: string;
  opParams: any[];
  bytesToSign?: string;
  rawToSign?: any;
  estimates?: SerializedEstimate[];
}

export interface TempleEvmDAppTransactionPayload extends TempleEvmDAppPayloadBase {
  type: 'confirm_operations';
  req: EvmTransactionRequestWithSender;
  estimationData?: SerializedEvmEstimationDataWithFallback;
}

export interface TempleTezosDAppSignPayload extends TempleTezosDAppPayloadBase {
  type: 'sign';
  sourcePkh: string;
  payload: string;
  preview: any;
}

interface TempleHandshakeDAppPayload extends TempleDAppPayloadBase {
  type: 'handshake';
  /** Beacon public key from the handshake that will replace the stored pairing key. */
  publicKey: string;
  chainType: TempleChainKind.Tezos;
  /** Tezos address from the existing pairing for this origin, when a session exists. */
  pairedAccountPkh?: string;
  /** Pairing timestamp from the stored session, when available. */
  pairedAt?: number;
}

interface TempleEvmDAppSignPayloadBase extends TempleEvmDAppPayloadBase {
  type: string;
  sourcePkh: HexString;
  payload: unknown;
}

export interface TempleEvmDAppSignTypedPayload extends TempleEvmDAppSignPayloadBase {
  type: 'sign_typed';
  payload: TypedDataDefinition | TypedDataV1;
}

export interface TempleEvmDAppPersonalSignPayload extends TempleEvmDAppSignPayloadBase {
  type: 'personal_sign';
  payload: SignableMessage;
}

export type TempleEvmDAppSignPayload = TempleEvmDAppSignTypedPayload | TempleEvmDAppPersonalSignPayload;

export type TempleTezosDAppPayload =
  | TempleTezosDAppConnectPayload
  | TempleTezosDAppOperationsPayload
  | TempleTezosDAppSignPayload
  | TempleHandshakeDAppPayload;

export type TempleEvmDAppPayload =
  | TempleEvmDAppConnectPayload
  | TempleEvmDAppTransactionPayload
  | TempleEvmDAppAddChainPayload
  | TempleEvmDAppAddAssetPayload
  | TempleEvmDAppSignPayload;

export type TempleDAppPayload = TempleTezosDAppPayload | TempleEvmDAppPayload;

/**
 * Messages
 */

export enum TempleMessageType {
  // Acknowledge
  Acknowledge = 'TEMPLE_CONNECT_AKNOWLEDGE',
  // Notifications
  StateUpdated = 'TEMPLE_STATE_UPDATED',
  ConfirmationRequested = 'TEMPLE_CONFIRMATION_REQUESTED',
  ConfirmationExpired = 'TEMPLE_CONFIRMATION_EXPIRED',
  SelectedAccountChanged = 'TEMPLE_SELECTED_ACCOUNT_CHANGED',
  TempleEvmDAppsDisconnected = 'TEMPLE_EVM_DAPPS_DISCONNECTED',
  TempleEvmDefaultWalletChanged = 'TEMPLE_EVM_DEFAULT_WALLET_CHANGED',
  TempleTezosDAppsDisconnected = 'TEMPLE_TEZOS_DAPPS_DISCONNECTED',
  TempleEvmChainSwitched = 'TEMPLE_SWITCH_EVM_CHAIN',
  TempleEvmAccountSwitched = 'TEMPLE_SWITCH_EVM_ACCOUNT',
  TempleTezosAccountSwitched = 'TEMPLE_SWITCH_TEZOS_ACCOUNT',
  TempleSwitchEvmProvider = 'TEMPLE_SWITCH_EVM_PROVIDER',
  TempleDAppTransactionSent = 'TEMPLE_DAPP_TRANSACTION_SENT',
  AccountNotificationReceived = 'TEMPLE_ACCOUNT_NOTIFICATION_RECEIVED',
  /** Fetched notification window for the Redux store. Content scripts ignore this. */
  AccountNotificationsSync = 'TEMPLE_ACCOUNT_NOTIFICATIONS_SYNC',
  AccountNotificationsListenRequest = 'TEMPLE_ACCOUNT_NOTIFICATIONS_LISTEN_REQUEST',
  AccountNotificationsListenResponse = 'TEMPLE_ACCOUNT_NOTIFICATIONS_LISTEN_RESPONSE',
  AccountNotificationsUnlistenRequest = 'TEMPLE_ACCOUNT_NOTIFICATIONS_UNLISTEN_REQUEST',
  AccountNotificationsUnlistenResponse = 'TEMPLE_ACCOUNT_NOTIFICATIONS_UNLISTEN_RESPONSE',
  // Request-Response pairs
  GetStateRequest = 'TEMPLE_GET_STATE_REQUEST',
  GetStateResponse = 'TEMPLE_GET_STATE_RESPONSE',
  NewWalletRequest = 'TEMPLE_NEW_WALLET_REQUEST',
  NewWalletResponse = 'TEMPLE_NEW_WALLET_RESPONSE',
  UnlockRequest = 'TEMPLE_UNLOCK_REQUEST',
  UnlockResponse = 'TEMPLE_UNLOCK_RESPONSE',
  LockRequest = 'TEMPLE_LOCK_REQUEST',
  LockResponse = 'TEMPLE_LOCK_RESPONSE',
  FindFreeHDAccountIndexRequest = 'TEMPLE_FIND_FREE_HD_ACCOUNT_INDEX_REQUEST',
  FindFreeHDAccountIndexResponse = 'TEMPLE_FIND_FREE_HD_ACCOUNT_INDEX_RESPONSE',
  CreateAccountRequest = 'TEMPLE_CREATE_ACCOUNT_REQUEST',
  CreateAccountResponse = 'TEMPLE_CREATE_ACCOUNT_RESPONSE',
  RevealPublicKeyRequest = 'TEMPLE_REVEAL_PUBLIC_KEY_REQUEST',
  RevealPublicKeyResponse = 'TEMPLE_REVEAL_PUBLIC_KEY_RESPONSE',
  RevealPrivateKeyRequest = 'TEMPLE_REVEAL_PRIVATE_KEY_REQUEST',
  RevealPrivateKeyResponse = 'TEMPLE_REVEAL_PRIVATE_KEY_RESPONSE',
  RevealMnemonicRequest = 'TEMPLE_REVEAL_MNEMONIC_REQUEST',
  RevealMnemonicResponse = 'TEMPLE_REVEAL_MNEMONIC_RESPONSE',
  GenerateSyncPayloadRequest = 'TEMPLE_GENERATE_SYNC_PAYLOAD_REQUEST',
  GenerateSyncPayloadResponse = 'TEMPLE_GENERATE_SYNC_PAYLOAD_RESPONSE',
  RemoveAccountRequest = 'TEMPLE_REMOVE_ACCOUNT_REQUEST',
  RemoveAccountResponse = 'TEMPLE_REMOVE_ACCOUNT_RESPONSE',
  EditAccountRequest = 'TEMPLE_EDIT_ACCOUNT_REQUEST',
  EditAccountResponse = 'TEMPLE_EDIT_ACCOUNT_RESPONSE',
  SetAccountHiddenRequest = 'TEMPLE_SET_ACCOUNT_HIDDEN_REQUEST',
  SetAccountHiddenResponse = 'TEMPLE_SET_ACCOUNT_HIDDEN_RESPONSE',
  ImportAccountRequest = 'TEMPLE_IMPORT_ACCOUNT_REQUEST',
  ImportAccountResponse = 'TEMPLE_IMPORT_ACCOUNT_RESPONSE',
  ImportMnemonicAccountRequest = 'TEMPLE_IMPORT_MNEMONIC_ACCOUNT_REQUEST',
  ImportMnemonicAccountResponse = 'TEMPLE_IMPORT_MNEMONIC_ACCOUNT_RESPONSE',
  ImportWatchOnlyAccountRequest = 'TEMPLE_IMPORT_WATCH_ONLY_ACCOUNT_REQUEST',
  ImportWatchOnlyAccountResponse = 'TEMPLE_IMPORT_WATCH_ONLY_ACCOUNT_RESPONSE',
  GetLedgerTezosPkRequest = 'TEMPLE_GET_LEDGER_TEZOS_PK_REQUEST',
  GetLedgerTezosPkResponse = 'TEMPLE_GET_LEDGER_TEZOS_PK_RESPONSE',
  GetLedgerEVMPkRequest = 'TEMPLE_GET_LEDGER_EVM_PK_REQUEST',
  GetLedgerEVMPkResponse = 'TEMPLE_GET_LEDGER_EVM_PK_RESPONSE',
  CreateLedgerAccountRequest = 'TEMPLE_CREATE_LEDGER_ACCOUNT_REQUEST',
  CreateLedgerAccountResponse = 'TEMPLE_CREATE_LEDGER_ACCOUNT_RESPONSE',
  UpdateSettingsRequest = 'TEMPLE_UPDATE_SETTINGS_REQUEST',
  UpdateSettingsResponse = 'TEMPLE_UPDATE_SETTINGS_RESPONSE',
  RemoveHdWalletRequest = 'TEMPLE_REMOVE_HD_WALLET_REQUEST',
  RemoveHdWalletResponse = 'TEMPLE_REMOVE_HD_WALLET_RESPONSE',
  RemoveAccountsByTypeRequest = 'TEMPLE_REMOVE_ACCOUNTS_BY_TYPE_REQUEST',
  RemoveAccountsByTypeResponse = 'TEMPLE_REMOVE_ACCOUNTS_BY_TYPE_RESPONSE',
  CreateOrImportWalletRequest = 'TEMPLE_CREATE_OR_IMPORT_WALLET_REQUEST',
  CreateOrImportWalletResponse = 'TEMPLE_CREATE_OR_IMPORT_WALLET_RESPONSE',
  OperationsRequest = 'TEMPLE_OPERATIONS_REQUEST',
  OperationsResponse = 'TEMPLE_OPERATIONS_RESPONSE',
  SignRequest = 'TEMPLE_SIGN_REQUEST',
  SignResponse = 'TEMPLE_SIGN_RESPONSE',
  SilentSignRequest = 'TEMPLE_SILENT_SIGN_REQUEST',
  SilentSignResponse = 'TEMPLE_SILENT_SIGN_RESPONSE',
  ConfirmationRequest = 'TEMPLE_CONFIRMATION_REQUEST',
  ConfirmationResponse = 'TEMPLE_CONFIRMATION_RESPONSE',
  ConfirmationWindowDetachRequest = 'TEMPLE_CONFIRMATION_WINDOW_DETACH_REQUEST',
  ConfirmationWindowDetachResponse = 'TEMPLE_CONFIRMATION_WINDOW_DETACH_RESPONSE',
  PageRequest = 'TEMPLE_PAGE_REQUEST',
  PageResponse = 'TEMPLE_PAGE_RESPONSE',
  DAppGetPayloadRequest = 'TEMPLE_DAPP_GET_PAYLOAD_REQUEST',
  DAppGetPayloadResponse = 'TEMPLE_DAPP_GET_PAYLOAD_RESPONSE',
  DAppPermConfirmationRequest = 'TEMPLE_DAPP_PERM_CONFIRMATION_REQUEST',
  DAppPermConfirmationResponse = 'TEMPLE_DAPP_PERM_CONFIRMATION_RESPONSE',
  DAppTezosOpsConfirmationRequest = 'TEMPLE_DAPP_TEZOS_OPS_CONFIRMATION_REQUEST',
  DAppEvmOpsConfirmationRequest = 'TEMPLE_DAPP_EVM_OPS_CONFIRMATION_REQUEST',
  DAppOpsConfirmationResponse = 'TEMPLE_DAPP_OPS_CONFIRMATION_RESPONSE',
  DAppSignConfirmationRequest = 'TEMPLE_DAPP_SIGN_CONFIRMATION_REQUEST',
  DAppSignConfirmationResponse = 'TEMPLE_DAPP_SIGN_CONFIRMATION_RESPONSE',
  DAppHandshakeConfirmationRequest = 'TEMPLE_DAPP_HANDSHAKE_CONFIRMATION_REQUEST',
  DAppHandshakeConfirmationResponse = 'TEMPLE_DAPP_HANDSHAKE_CONFIRMATION_RESPONSE',
  DAppRemoveSessionRequest = 'TEMPLE_DAPP_REMOVE_SESSION_REQUEST',
  DAppRemoveSessionResponse = 'TEMPLE_DAPP_REMOVE_SESSION_RESPONSE',
  DAppAddEvmAssetRequest = 'TEMPLE_DAPP_ADD_EVM_ASSET_REQUEST',
  DAppAddEvmAssetResponse = 'TEMPLE_DAPP_ADD_EVM_ASSET_RESPONSE',
  DAppAddEvmChainRequest = 'TEMPLE_DAPP_ADD_EVM_CHAIN_REQUEST',
  DAppAddEvmChainResponse = 'TEMPLE_DAPP_ADD_EVM_CHAIN_RESPONSE',
  DAppSwitchEvmChainRequest = 'TEMPLE_DAPP_SWITCH_EVM_CHAIN_REQUEST',
  DAppSwitchEvmChainResponse = 'TEMPLE_DAPP_SWITCH_EVM_CHAIN_RESPONSE',
  DAppSwitchEvmAccountRequest = 'TEMPLE_DAPP_SWITCH_EVM_ACCOUNT_REQUEST',
  DAppSwitchEvmAccountResponse = 'TEMPLE_DAPP_SWITCH_EVM_ACCOUNT_RESPONSE',
  DAppSwitchTezosAccountRequest = 'TEMPLE_DAPP_SWITCH_TEZOS_ACCOUNT_REQUEST',
  DAppSwitchTezosAccountResponse = 'TEMPLE_DAPP_SWITCH_TEZOS_ACCOUNT_RESPONSE',
  DAppSelectOtherWalletRequest = 'TEMPLE_DAPP_SELECT_OTHER_WALLET_REQUEST',
  DAppSelectOtherWalletResponse = 'TEMPLE_DAPP_SELECT_OTHER_WALLET_RESPONSE',
  SendTrackEventRequest = 'SEND_TRACK_EVENT_REQUEST',
  SendTrackEventResponse = 'SEND_TRACK_EVENT_RESPONSE',
  SendPageEventRequest = 'SEND_PAGE_EVENT_REQUEST',
  SendPageEventResponse = 'SEND_PAGE_EVENT_RESPONSE',
  SendEvmTransactionRequest = 'SEND_EVM_TRANSACTION_REQUEST',
  SendEvmTransactionResponse = 'SEND_EVM_TRANSACTION_RESPONSE',
  SubmitAlchemyBatchRequest = 'SUBMIT_ALCHEMY_BATCH_REQUEST',
  SubmitAlchemyBatchResponse = 'SUBMIT_ALCHEMY_BATCH_RESPONSE',
  ResetExtensionRequest = 'RESET_EXTENSION_REQUEST',
  ResetExtensionResponse = 'RESET_EXTENSION_RESPONSE',
  SetWindowPopupStateRequest = 'SET_WINDOW_POPUP_STATE_REQUEST',
  SetWindowPopupStateResponse = 'SET_WINDOW_POPUP_STATE_RESPONSE',
  SetWindowSidebarStateRequest = 'SET_WINDOW_SIDEBAR_STATE_REQUEST',
  SetWindowSidebarStateResponse = 'SET_WINDOW_SIDEBAR_STATE_RESPONSE',
  ProvePossessionRequest = 'PROVE_POSSESSION_REQUEST',
  ProvePossessionResponse = 'PROVE_POSSESSION_RESPONSE',
  AnalyzeYoutubeSearchPageRequest = 'ANALYZE_YOUTUBE_SEARCH_PAGE_REQUEST',
  AnalyzeYoutubeSearchPageResponse = 'ANALYZE_YOUTUBE_SEARCH_PAGE_RESPONSE',
  AnalyzeYoutubeWatchPageRequest = 'ANALYZE_YOUTUBE_WATCH_PAGE_REQUEST',
  AnalyzeYoutubeWatchPageResponse = 'ANALYZE_YOUTUBE_WATCH_PAGE_RESPONSE'
}

export type TempleNotification =
  | TempleStateUpdated
  | TempleConfirmationRequested
  | TempleConfirmationExpired
  | TempleSelectedAccountChanged
  | TempleEvmDAppsDisconnected
  | TempleEvmDefaultWalletChanged
  | TempleTezosDAppsDisconnected
  | TempleEvmChainSwitched
  | TempleSwitchEvmProvider
  | TempleEvmAccountSwitched
  | TempleTezosAccountSwitched
  | TempleDAppTransactionSent
  | TempleAccountNotificationReceived
  | TempleAccountNotificationsSync;

export type TempleRequest =
  | TempleSubmitAlchemyBatchRequest
  | TempleAcknowledgeRequest
  | TempleGetStateRequest
  | TempleAccountNotificationsListenRequest
  | TempleAccountNotificationsUnlistenRequest
  | TempleNewWalletRequest
  | TempleUnlockRequest
  | TempleLockRequest
  | TempleFreeHDAccountIndexRequest
  | TempleCreateAccountRequest
  | TempleRevealPublicKeyRequest
  | TempleRevealPrivateKeyRequest
  | TempleRevealMnemonicRequest
  | TempleGenerateSyncPayloadRequest
  | TempleSetAccountHiddenRequest
  | TempleEditAccountRequest
  | TempleImportAccountRequest
  | TempleImportMnemonicAccountRequest
  | TempleImportWatchOnlyAccountRequest
  | TempleGetLedgerTezosPkRequest
  | TempleGetLedgerEVMPkRequest
  | TempleCreateLedgerAccountRequest
  | TempleOperationsRequest
  | TempleSignRequest
  | TempleSilentSignRequest
  | TempleConfirmationRequest
  | TempleConfirmationWindowDetachRequest
  | TempleRemoveAccountRequest
  | TempleRemoveHdWalletRequest
  | TempleRemoveAccountsByTypeRequest
  | TempleCreateOrImportWalletRequest
  | TemplePageRequest
  | TempleDAppGetPayloadRequest
  | TempleDAppPermConfirmationRequest
  | TempleTezosDAppOpsConfirmationRequest
  | TempleEvmDAppOpsConfirmationRequest
  | TempleDAppSignConfirmationRequest
  | TempleDAppHandshakeConfirmationRequest
  | TempleUpdateSettingsRequest
  | TempleRemoveDAppSessionRequest
  | TempleAddDAppEvmChainRequest
  | TempleAddDAppEvmAssetRequest
  | TempleSwitchDAppEvmChainRequest
  | TempleSwitchDAppEvmAccountRequest
  | TempleSwitchDAppTezosAccountRequest
  | TempleSelectOtherWalletRequest
  | TempleSendTrackEventRequest
  | TempleSendPageEventRequest
  | TempleSendEvmTransactionRequest
  | TempleResetExtensionRequest
  | TempleProvePossessionRequest
  | TempleAnalyzeYoutubeSearchPageRequest
  | TempleAnalyzeYoutubeWatchPageRequest;

export type TempleResponse =
  | TempleSubmitAlchemyBatchResponse
  | TempleGetStateResponse
  | TempleAccountNotificationsListenResponse
  | TempleAccountNotificationsUnlistenResponse
  | TempleAcknowledgeResponse
  | TempleNewWalletResponse
  | TempleUnlockResponse
  | TempleLockResponse
  | TempleFreeHDAccountIndexResponse
  | TempleCreateAccountResponse
  | TempleRevealPublicKeyResponse
  | TempleRevealPrivateKeyResponse
  | TempleRevealMnemonicResponse
  | TempleGenerateSyncPayloadResponse
  | TempleSetAccountHiddenResponse
  | TempleEditAccountResponse
  | TempleImportAccountResponse
  | TempleImportMnemonicAccountResponse
  | TempleImportWatchOnlyAccountResponse
  | TempleGetLedgerTezosPkResponse
  | TempleGetLedgerEVMPkResponse
  | TempleCreateLedgerAccountResponse
  | TempleOperationsResponse
  | TempleSignResponse
  | TempleSilentSignResponse
  | TempleConfirmationResponse
  | TempleConfirmationWindowDetachResponse
  | TempleRemoveAccountResponse
  | TempleRemoveHdWalletResponse
  | TempleRemoveAccountsByTypeResponse
  | TempleCreateOrImportWalletResponse
  | TemplePageResponse
  | TempleDAppGetPayloadResponse
  | TempleDAppPermConfirmationResponse
  | TempleDAppOpsConfirmationResponse
  | TempleDAppSignConfirmationResponse
  | TempleDAppHandshakeConfirmationResponse
  | TempleUpdateSettingsResponse
  | TempleRemoveDAppSessionResponse
  | TempleAddDAppEvmChainResponse
  | TempleAddDAppEvmAssetResponse
  | TempleSwitchDAppEvmChainResponse
  | TempleSwitchDAppEvmAccountResponse
  | TempleSwitchDAppTezosAccountResponse
  | TempleSelectOtherWalletResponse
  | TempleSendTrackEventResponse
  | TempleSendPageEventResponse
  | TempleSendEvmTransactionResponse
  | TempleResetExtensionResponse
  | TempleProvePossessionResponse
  | TempleAnalyzeYoutubeSearchPageResponse
  | TempleAnalyzeYoutubeWatchPageResponse;

export interface TempleMessageBase {
  type: TempleMessageType;
}

interface TempleStateUpdated extends TempleMessageBase {
  type: TempleMessageType.StateUpdated;
}

interface TempleConfirmationRequested extends TempleMessageBase {
  type: TempleMessageType.ConfirmationRequested;
  id: string;
  payload: TempleConfirmationPayload;
  error?: any;
}

interface TempleConfirmationExpired extends TempleMessageBase {
  type: TempleMessageType.ConfirmationExpired;
  id: string;
}

interface TempleSelectedAccountChanged extends TempleMessageBase {
  type: TempleMessageType.SelectedAccountChanged;
  accountPublicKeyHash: string;
}

interface TempleEvmDAppsDisconnected extends TempleMessageBase {
  type: TempleMessageType.TempleEvmDAppsDisconnected;
  origins: string[];
}

interface TempleEvmDefaultWalletChanged extends TempleMessageBase {
  type: TempleMessageType.TempleEvmDefaultWalletChanged;
  evmDefaultWallet: EvmDefaultWallet;
}

interface TempleTezosDAppsDisconnected extends TempleMessageBase {
  type: TempleMessageType.TempleTezosDAppsDisconnected;
  messagePayloads: StringRecord;
}

interface TempleEvmChainSwitched extends TempleMessageBase {
  type: TempleMessageType.TempleEvmChainSwitched;
  origin: string;
  chainId: number;
}

interface TempleEvmAccountSwitched extends TempleMessageBase {
  type: TempleMessageType.TempleEvmAccountSwitched;
  origin: string;
  account: HexString;
}

interface TempleTezosAccountSwitched extends TempleMessageBase {
  type: TempleMessageType.TempleTezosAccountSwitched;
  origin: string;
  messagePayload: string;
}

interface TempleSwitchEvmProvider extends TempleMessageBase {
  type: TempleMessageType.TempleSwitchEvmProvider;
  origin: string;
}

interface TempleDAppTransactionSentBase<T extends TempleChainKind> extends TempleMessageBase {
  type: TempleMessageType.TempleDAppTransactionSent;
  origin: string;
  chainType: T;
  network: TezosNetworkEssentials | EvmNetworkEssentials;
  txHash: string;
  accountPkh: string;
}

interface TempleEvmDAppTransactionSent extends TempleDAppTransactionSentBase<TempleChainKind.EVM> {
  network: EvmNetworkEssentials;
  txHash: HexString;
  accountPkh: HexString;
}

interface TempleTezosDAppTransactionSent extends TempleDAppTransactionSentBase<TempleChainKind.Tezos> {
  network: TezosNetworkEssentials;
  startingBlockLevel: number;
}

type TempleDAppTransactionSent = TempleEvmDAppTransactionSent | TempleTezosDAppTransactionSent;

interface TempleAccountNotificationReceived extends TempleMessageBase {
  type: TempleMessageType.AccountNotificationReceived;
  notifications: NotificationInterface[];
}

interface TempleAccountNotificationsSync extends TempleMessageBase {
  type: TempleMessageType.AccountNotificationsSync;
  notifications: NotificationInterface[];
}

interface TempleAccountNotificationsListenRequest extends TempleMessageBase {
  type: TempleMessageType.AccountNotificationsListenRequest;
}

interface TempleAccountNotificationsListenResponse extends TempleMessageBase {
  type: TempleMessageType.AccountNotificationsListenResponse;
  notifications: NotificationInterface[];
}

interface TempleAccountNotificationsUnlistenRequest extends TempleMessageBase {
  type: TempleMessageType.AccountNotificationsUnlistenRequest;
}

interface TempleAccountNotificationsUnlistenResponse extends TempleMessageBase {
  type: TempleMessageType.AccountNotificationsUnlistenResponse;
}

interface TempleGetStateRequest extends TempleMessageBase {
  type: TempleMessageType.GetStateRequest;
}

interface TempleGetStateResponse extends TempleMessageBase {
  type: TempleMessageType.GetStateResponse;
  state: TempleState;
}

interface TempleAcknowledgeResponse extends TempleMessageBase {
  type: TempleMessageType.Acknowledge;
  payload: string;
  encrypted?: boolean;
}

interface TempleNewWalletRequest extends TempleMessageBase {
  type: TempleMessageType.NewWalletRequest;
  password: string;
  mnemonic?: string;
}

interface TempleNewWalletResponse extends TempleMessageBase {
  type: TempleMessageType.NewWalletResponse;
  accountPkh: string;
}

interface TempleUnlockRequest extends TempleMessageBase {
  type: TempleMessageType.UnlockRequest;
  password: string;
}

interface TempleUnlockResponse extends TempleMessageBase {
  type: TempleMessageType.UnlockResponse;
}

interface TempleLockRequest extends TempleMessageBase {
  type: TempleMessageType.LockRequest;
}

interface TempleLockResponse extends TempleMessageBase {
  type: TempleMessageType.LockResponse;
}

interface TempleFreeHDAccountIndexRequest extends TempleMessageBase {
  type: TempleMessageType.FindFreeHDAccountIndexRequest;
  walletId: string;
}

interface TempleFreeHDAccountIndexResponse extends TempleMessageBase {
  type: TempleMessageType.FindFreeHDAccountIndexResponse;
  hdIndex: number;
  firstSkippedAccount: StoredAccount | undefined;
}

interface TempleCreateAccountRequest extends TempleMessageBase {
  type: TempleMessageType.CreateAccountRequest;
  walletId: string;
  name?: string;
  hdIndex?: number;
}

interface TempleCreateAccountResponse extends TempleMessageBase {
  type: TempleMessageType.CreateAccountResponse;
}

interface TempleRevealPublicKeyRequest extends TempleMessageBase {
  type: TempleMessageType.RevealPublicKeyRequest;
  accountAddress: string;
}

interface TempleRevealPublicKeyResponse extends TempleMessageBase {
  type: TempleMessageType.RevealPublicKeyResponse;
  publicKey: string;
}

interface TempleRevealPrivateKeyRequest extends TempleMessageBase {
  type: TempleMessageType.RevealPrivateKeyRequest;
  address: string;
  password: string;
}

interface TempleRevealPrivateKeyResponse extends TempleMessageBase {
  type: TempleMessageType.RevealPrivateKeyResponse;
  privateKey: string;
}

interface TempleRevealMnemonicRequest extends TempleMessageBase {
  type: TempleMessageType.RevealMnemonicRequest;
  walletId: string;
  password: string;
}

interface TempleRevealMnemonicResponse extends TempleMessageBase {
  type: TempleMessageType.RevealMnemonicResponse;
  mnemonic: string;
}

interface TempleGenerateSyncPayloadRequest extends TempleMessageBase {
  type: TempleMessageType.GenerateSyncPayloadRequest;
  password: string;
  walletId: string;
}

interface TempleGenerateSyncPayloadResponse extends TempleMessageBase {
  type: TempleMessageType.GenerateSyncPayloadResponse;
  payload: string;
}

interface TempleRemoveAccountRequest extends TempleMessageBase {
  type: TempleMessageType.RemoveAccountRequest;
  id: string;
  password: string;
}

interface TempleRemoveAccountResponse extends TempleMessageBase {
  type: TempleMessageType.RemoveAccountResponse;
}

interface TempleEditAccountRequest extends TempleMessageBase {
  type: TempleMessageType.EditAccountRequest;
  id: string;
  name: string;
}

interface TempleEditAccountResponse extends TempleMessageBase {
  type: TempleMessageType.EditAccountResponse;
}

interface TempleSetAccountHiddenRequest extends TempleMessageBase {
  type: TempleMessageType.SetAccountHiddenRequest;
  id: string;
  value: boolean;
}

interface TempleSetAccountHiddenResponse extends TempleMessageBase {
  type: TempleMessageType.SetAccountHiddenResponse;
}

interface TempleImportAccountRequest extends TempleMessageBase {
  type: TempleMessageType.ImportAccountRequest;
  chain: TempleChainKind;
  privateKey: string;
  encPassword?: string;
}

interface TempleImportAccountResponse extends TempleMessageBase {
  type: TempleMessageType.ImportAccountResponse;
}

interface TempleImportMnemonicAccountRequest extends TempleMessageBase {
  type: TempleMessageType.ImportMnemonicAccountRequest;
  mnemonic: string;
  password?: string;
  derivationPath?: string;
}

interface TempleImportMnemonicAccountResponse extends TempleMessageBase {
  type: TempleMessageType.ImportMnemonicAccountResponse;
}

interface TempleImportWatchOnlyAccountRequest extends TempleMessageBase {
  type: TempleMessageType.ImportWatchOnlyAccountRequest;
  address: string;
  chain: TempleChainKind;
  chainId?: string;
}

interface TempleImportWatchOnlyAccountResponse extends TempleMessageBase {
  type: TempleMessageType.ImportWatchOnlyAccountResponse;
}

interface TempleGetLedgerTezosPkRequest extends TempleMessageBase {
  type: TempleMessageType.GetLedgerTezosPkRequest;
  derivationPath?: string;
  derivationType?: DerivationType;
}

interface TempleGetLedgerTezosPkResponse extends TempleMessageBase {
  type: TempleMessageType.GetLedgerTezosPkResponse;
  publicKey: string;
}

interface TempleGetLedgerEVMPkRequest extends TempleMessageBase {
  type: TempleMessageType.GetLedgerEVMPkRequest;
  derivationPath?: string;
}

interface TempleGetLedgerEVMPkResponse extends TempleMessageBase {
  type: TempleMessageType.GetLedgerEVMPkResponse;
  publicKey: HexString;
}

interface TempleCreateLedgerAccountRequest extends TempleMessageBase {
  type: TempleMessageType.CreateLedgerAccountRequest;
  input: SaveLedgerAccountInput;
}

interface TempleCreateLedgerAccountResponse extends TempleMessageBase {
  type: TempleMessageType.CreateLedgerAccountResponse;
}

interface TempleUpdateSettingsRequest extends TempleMessageBase {
  type: TempleMessageType.UpdateSettingsRequest;
  settings: Partial<TempleSettings>;
}

interface TempleUpdateSettingsResponse extends TempleMessageBase {
  type: TempleMessageType.UpdateSettingsResponse;
}

interface TempleRemoveHdWalletRequest extends TempleMessageBase {
  type: TempleMessageType.RemoveHdWalletRequest;
  id: string;
  password: string;
}

interface TempleRemoveHdWalletResponse extends TempleMessageBase {
  type: TempleMessageType.RemoveHdWalletResponse;
}

interface TempleRemoveAccountsByTypeRequest extends TempleMessageBase {
  type: TempleMessageType.RemoveAccountsByTypeRequest;
  accountsType: Exclude<TempleAccountType, TempleAccountType.HD>;
  password: string;
}

interface TempleRemoveAccountsByTypeResponse extends TempleMessageBase {
  type: TempleMessageType.RemoveAccountsByTypeResponse;
}

interface TempleCreateOrImportWalletRequest extends TempleMessageBase {
  type: TempleMessageType.CreateOrImportWalletRequest;
  mnemonic?: string;
}

interface TempleCreateOrImportWalletResponse extends TempleMessageBase {
  type: TempleMessageType.CreateOrImportWalletResponse;
}

interface TempleOperationsRequest extends TempleMessageBase {
  type: TempleMessageType.OperationsRequest;
  id: string;
  sourcePkh: string;
  network: TezosNetworkEssentials;
  opParams: any[];
  /** send operations without old confirmation page */
  straightaway?: boolean;
}

interface TempleOperationsResponse extends TempleMessageBase {
  type: TempleMessageType.OperationsResponse;
  opHash: string;
  startingBlockLevel: number;
}

interface TempleSignRequest extends TempleMessageBase {
  type: TempleMessageType.SignRequest;
  id: string;
  sourcePkh: string;
  network: TezosNetworkEssentials;
  bytes: string;
  watermark?: string;
}

interface TempleSignResponse extends TempleMessageBase {
  type: TempleMessageType.SignResponse;
  result: any;
}

interface TempleSilentSignRequest extends TempleMessageBase {
  type: TempleMessageType.SilentSignRequest;
  accountPkh: string;
  message: string;
  watermark?: string;
}

interface TempleSilentSignResponse extends TempleMessageBase {
  type: TempleMessageType.SilentSignResponse;
  result: string;
}

interface TempleConfirmationRequest extends TempleMessageBase {
  type: TempleMessageType.ConfirmationRequest;
  id: string;
  confirmed: boolean;
  modifiedTotalFee?: number;
  modifiedStorageLimit?: number;
}

interface TempleConfirmationResponse extends TempleMessageBase {
  type: TempleMessageType.ConfirmationResponse;
}

interface TempleConfirmationWindowDetachRequest extends TempleMessageBase {
  type: TempleMessageType.ConfirmationWindowDetachRequest;
  id: string;
}

interface TempleConfirmationWindowDetachResponse extends TempleMessageBase {
  type: TempleMessageType.ConfirmationWindowDetachResponse;
}

interface TempleSendEvmTransactionRequest extends TempleMessageBase {
  type: TempleMessageType.SendEvmTransactionRequest;
  accountPkh: HexString;
  network: EvmChain;
  txParams: RpcTransactionRequest;
  spender?: HexString;
  tokenAddress?: HexString;
  fromAmount?: BigNumber;
}

interface TempleSubmitAlchemyBatchRequest extends TempleMessageBase {
  type: TempleMessageType.SubmitAlchemyBatchRequest;
  accountPkh: HexString;
  network: EvmChain;
  quote: AlchemyBatchQuote;
}

interface TempleSubmitAlchemyBatchResponse extends TempleMessageBase {
  type: TempleMessageType.SubmitAlchemyBatchResponse;
  callId: HexString;
}

interface TempleSendEvmTransactionResponse extends TempleMessageBase {
  type: TempleMessageType.SendEvmTransactionResponse;
  txHash: HexString;
}

interface TemplePageRequestBase extends TempleMessageBase {
  type: TempleMessageType.PageRequest;
  origin: string;
  payload: any;
  iconUrl?: string;
  chainType?: TempleChainKind;
}

interface TempleTezosPageRequest extends TemplePageRequestBase {
  chainType?: TempleChainKind.Tezos;
  beacon?: boolean;
  encrypted?: boolean;
}

interface TempleEvmPageRequest extends TemplePageRequestBase {
  chainType: TempleChainKind.EVM;
  chainId: string;
  providers?: EIP6963ProviderInfo[];
}

type TemplePageRequest = TempleTezosPageRequest | TempleEvmPageRequest;

interface TempleAcknowledgeRequest extends TempleMessageBase {
  type: TempleMessageType.Acknowledge;
  origin: string;
  payload: any;
  beacon?: boolean;
  encrypted?: boolean;
}

interface TemplePageResponse extends TempleMessageBase {
  type: TempleMessageType.PageResponse;
  payload: any;
  encrypted?: boolean;
}

interface TempleDAppGetPayloadRequest extends TempleMessageBase {
  type: TempleMessageType.DAppGetPayloadRequest;
  id: string;
}

interface TempleDAppGetPayloadResponse extends TempleMessageBase {
  type: TempleMessageType.DAppGetPayloadResponse;
  payload: TempleDAppPayload;
}

interface TempleDAppPermConfirmationRequest extends TempleMessageBase {
  type: TempleMessageType.DAppPermConfirmationRequest;
  id: string;
  confirmed: boolean;
  accountPublicKey: string;
  accountPublicKeyHash: string;
  /** When set, indicates the user chose to connect with another wallet provider (by rdns) */
  forwardToProvider?: string;
}

interface TempleDAppPermConfirmationResponse extends TempleMessageBase {
  type: TempleMessageType.DAppPermConfirmationResponse;
}

interface TempleDAppOpsConfirmationRequestBase extends TempleMessageBase {
  type: TempleMessageType.DAppTezosOpsConfirmationRequest | TempleMessageType.DAppEvmOpsConfirmationRequest;
  id: string;
  confirmed: boolean;
}

interface TempleTezosDAppOpsConfirmationRequest extends TempleDAppOpsConfirmationRequestBase {
  type: TempleMessageType.DAppTezosOpsConfirmationRequest;
  modifiedTotalFee?: number;
  modifiedStorageLimit?: number;
}

interface TempleEvmDAppOpsConfirmationRequest extends TempleDAppOpsConfirmationRequestBase {
  type: TempleMessageType.DAppEvmOpsConfirmationRequest;
  modifiedReq: EvmTransactionRequestWithSender;
}

interface TempleDAppOpsConfirmationResponse extends TempleMessageBase {
  type: TempleMessageType.DAppOpsConfirmationResponse;
}

interface TempleDAppSignConfirmationRequest extends TempleMessageBase {
  type: TempleMessageType.DAppSignConfirmationRequest;
  id: string;
  confirmed: boolean;
}

interface TempleDAppSignConfirmationResponse extends TempleMessageBase {
  type: TempleMessageType.DAppSignConfirmationResponse;
}

interface TempleDAppHandshakeConfirmationRequest extends TempleMessageBase {
  type: TempleMessageType.DAppHandshakeConfirmationRequest;
  id: string;
  confirmed: boolean;
}

interface TempleDAppHandshakeConfirmationResponse extends TempleMessageBase {
  type: TempleMessageType.DAppHandshakeConfirmationResponse;
}

interface TempleRemoveDAppSessionRequest extends TempleMessageBase {
  type: TempleMessageType.DAppRemoveSessionRequest;
  origins: string[];
}

interface TempleRemoveDAppSessionResponse extends TempleMessageBase {
  type: TempleMessageType.DAppRemoveSessionResponse;
  sessions: {
    [k in TempleChainKind]: DAppsSessionsRecord<k>;
  };
}

interface TempleAddDAppEvmAssetRequest extends TempleMessageBase {
  type: TempleMessageType.DAppAddEvmAssetRequest;
  id: string;
  confirmed: boolean;
}

interface TempleAddDAppEvmChainRequest extends TempleMessageBase {
  type: TempleMessageType.DAppAddEvmChainRequest;
  id: string;
  confirmed: boolean;
  testnet: boolean;
}

interface TempleSwitchDAppEvmChainRequest extends TempleMessageBase {
  type: TempleMessageType.DAppSwitchEvmChainRequest;
  origin: string;
  chainId: number;
}

interface TempleSwitchDAppEvmAccountRequest extends TempleMessageBase {
  type: TempleMessageType.DAppSwitchEvmAccountRequest;
  origin: string;
  account: HexString;
}

interface TempleSwitchDAppTezosAccountRequest extends TempleMessageBase {
  type: TempleMessageType.DAppSwitchTezosAccountRequest;
  origin: string;
  account: string;
  publicKey: string;
}

interface TempleAddDAppEvmAssetResponse extends TempleMessageBase {
  type: TempleMessageType.DAppAddEvmAssetResponse;
}

interface TempleAddDAppEvmChainResponse extends TempleMessageBase {
  type: TempleMessageType.DAppAddEvmChainResponse;
}

interface TempleSwitchDAppEvmChainResponse extends TempleMessageBase {
  type: TempleMessageType.DAppSwitchEvmChainResponse;
}

interface TempleSwitchDAppEvmAccountResponse extends TempleMessageBase {
  type: TempleMessageType.DAppSwitchEvmAccountResponse;
}

interface TempleSwitchDAppTezosAccountResponse extends TempleMessageBase {
  type: TempleMessageType.DAppSwitchTezosAccountResponse;
}

interface TempleSelectOtherWalletRequest extends TempleMessageBase {
  type: TempleMessageType.DAppSelectOtherWalletRequest;
  origin: string;
  rdns?: string;
  uuid?: string;
}

interface TempleSelectOtherWalletResponse extends TempleMessageBase {
  type: TempleMessageType.DAppSelectOtherWalletResponse;
}

interface TempleResetExtensionRequest extends TempleMessageBase {
  type: TempleMessageType.ResetExtensionRequest;
  password: string;
}

interface TempleResetExtensionResponse extends TempleMessageBase {
  type: TempleMessageType.ResetExtensionResponse;
}

interface TempleProvePossessionRequest extends TempleMessageBase {
  type: TempleMessageType.ProvePossessionRequest;
  sourcePkh: string;
}

interface TempleProvePossessionResponse extends TempleMessageBase {
  type: TempleMessageType.ProvePossessionResponse;
  result: RawSignResult;
}

interface YoutubeVideo {
  title: string;
  channelName: string;
  channelId: string;
  description: string;
}

interface YoutubeChannel {
  name: string;
  id: string;
  description: string;
}

export interface TempleAnalyzeYoutubeSearchPageData {
  query: string;
  results: (YoutubeVideo | YoutubeChannel)[];
}

interface TempleAnalyzeYoutubeSearchPageRequest extends TempleMessageBase {
  type: TempleMessageType.AnalyzeYoutubeSearchPageRequest;
  data: TempleAnalyzeYoutubeSearchPageData;
}

export interface TempleAnalyzeYoutubeWatchPageData {
  title: string;
  description: string;
  channelName: string;
  channelId: string;
  hashtags: string[];
}

interface TempleAnalyzeYoutubeWatchPageRequest extends TempleMessageBase {
  type: TempleMessageType.AnalyzeYoutubeWatchPageRequest;
  data: TempleAnalyzeYoutubeWatchPageData;
}

interface YoutubePageAnalysisResponse {
  isCryptoRelated: boolean;
  confidence: number;
}

interface TempleAnalyzeYoutubeSearchPageResponse extends TempleMessageBase {
  type: TempleMessageType.AnalyzeYoutubeSearchPageResponse;
  data: YoutubePageAnalysisResponse;
}

interface TempleAnalyzeYoutubeWatchPageResponse extends TempleMessageBase {
  type: TempleMessageType.AnalyzeYoutubeWatchPageResponse;
  data: YoutubePageAnalysisResponse;
}

export type EvmTransactionRequestWithSender = RpcTransactionRequest & { from: HexString };

export type OperationsPreview = any[] | { branch: string; contents: any[] };
