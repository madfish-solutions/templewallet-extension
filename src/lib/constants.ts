import {
  TEZOS_MAINNET_CHAIN_ID,
  TempleTezosChainId,
  COMMON_TESTNET_CHAIN_IDS,
  ETHERLINK_MAINNET_CHAIN_ID
} from './temple/types';

export enum ContentScriptType {
  ExternalLinksActivity = 'ExternalLinksActivity',
  ExternalPageLocation = 'ExternalPageLocation',
  ExternalAdsActivity = 'ExternalAdsActivity',
  RefreshAdSelectors = 'RefreshAdSelectors',
  ResolveAdSelectors = 'ResolveAdSelectors',
  FetchReferralsRules = 'FetchReferralsRules',
  ReferralClick = 'ReferralClick',
  FetchTempleReferralLinkItems = 'FetchTempleReferralLinkItems',
  ResolveTco = 'ResolveTco',
  FetchObjktToken = 'FetchObjktToken',
  FetchThumbnailBlob = 'FetchThumbnailBlob',
  GetCoinsBySymbol = 'GetCoinsBySymbol',
  FetchTokenChart = 'FetchTokenChart',
  OpenFullPage = 'OpenFullPage',
  ResolveAsset = 'ResolveAsset',
  GetBuyPreselect = 'GetBuyPreselect',
  GetChainFunds = 'GetChainFunds',
  WidgetContext = 'WidgetContext',
  WidgetOwnedCount = 'WidgetOwnedCount',
  WebWidgetAdImpression = 'WebWidgetAdImpression',
  AccountNotificationAdContext = 'AccountNotificationAdContext',
  AccountNotificationAdImpression = 'AccountNotificationAdImpression',
  WebWidgetTrackEvent = 'WebWidgetTrackEvent',
  WebWidgetSnooze = 'WebWidgetSnooze',
  WebWidgetDisable = 'WebWidgetDisable',
  FetchMerchantOffers = 'FetchMerchantOffers',
  ActivateMerchantOffer = 'ActivateMerchantOffer',
  MarkMerchantOfferActivated = 'MarkMerchantOfferActivated',
  CheckAndConsumeMerchantOfferActivated = 'CheckAndConsumeMerchantOfferActivated',
  MerchantOfferSnooze = 'MerchantOfferSnooze',
  MerchantOfferDisable = 'MerchantOfferDisable',
  MerchantOfferAnalytics = 'MerchantOfferAnalytics',
  MarkDealsAnnouncementSeen = 'MarkDealsAnnouncementSeen',
  ActivateDealsAnnouncement = 'ActivateDealsAnnouncement',
  DealsAnnouncementAnalytics = 'DealsAnnouncementAnalytics',
  ClaimAiChatbotAdsNudge = 'ClaimAiChatbotAdsNudge',
  ReleaseAiChatbotAdsNudge = 'ReleaseAiChatbotAdsNudge',
  RecordAiChatbotAdsOffer = 'RecordAiChatbotAdsOffer',
  EnableAiChatbotAdsDomain = 'EnableAiChatbotAdsDomain',
  GetAiChatbotAdsNudgeState = 'GetAiChatbotAdsNudgeState',
  UpdateAiChatbotAdsNudgeState = 'UpdateAiChatbotAdsNudgeState'
}

export const APP_TITLE = 'Temple Wallet';

export const WEBSITES_ADS_ENABLED = 'WEBSITES_ANALYTICS_ENABLED';

export const AI_CHATBOT_ADS_ENABLED = 'AI_CHATBOT_ADS_ENABLED';

export const PARTNERS_PROMOTION_STORAGE_KEY = 'persist:root.partnersPromotion';

export const USAGE_ANALYTICS_ENABLED = 'USAGE_ANALYTICS_ENABLED';

export const REPLACE_REFERRALS_ENABLED = 'REPLACE_REFERRALS_ENABLED';

export const WEB_WIDGETS_TOKEN_INSIGHT_ENABLED = 'WEB_WIDGETS_TOKEN_INSIGHT_ENABLED';

export const WEB_WIDGETS_LOCAL_AD_PERMIT = 'WEB_WIDGETS_LOCAL_AD_PERMIT';

export const WEB_WIDGETS_SNOOZE_UNTIL = 'WEB_WIDGETS_SNOOZE_UNTIL';

export const WEB_WIDGETS_SNOOZE_DURATION_MS = 24 * 60 * 60 * 1000;

/** @deprecated */
export const ACCOUNT_PKH_STORAGE_KEY = 'account_publickeyhash';

/** @deprecated */
export const ADS_VIEWER_ADDRESS_STORAGE_KEY = 'ADS_VIEWER_ADDRESS';

export const ADS_VIEWER_DATA_STORAGE_KEY = 'ADS_VIEWER_DATA';

/** Tezos addresses used to keep account-notification WS subscribed while the wallet is locked. */
export const ACCOUNT_NOTIFICATION_ADDRESSES_STORAGE_KEY = 'ACCOUNT_NOTIFICATION_ADDRESSES';

/** Latest notifications fetch saved while no extension page is listening. */
export const ACCOUNT_NOTIFICATIONS_PENDING_STORAGE_KEY = 'ACCOUNT_NOTIFICATIONS_PENDING';

export const ADS_DISABLING_TIMESTAMPS_STORAGE_KEY = 'ADS_DISABLING_TIMESTAMPS';

export const REWARDS_ACCOUNT_DATA_STORAGE_KEY = 'REWARDS_ACCOUNT_DATA';

/** @deprecated */
export const CUSTOM_NETWORKS_SNAPSHOT_STORAGE_KEY = 'custom_networks_snapshot';

/** @deprecated */
export const HIDE_ZERO_BALANCES_STORAGE_KEY = 'tokens-list:hide-zero-balances';

export const CUSTOM_TEZOS_NETWORKS_STORAGE_KEY = 'CUSTOM_TEZOS_NETWORKS';

export const TEZOS_CHAINS_SPECS_STORAGE_KEY = 'TEZOS_CHAINS_SPECS';
export const EVM_CHAINS_SPECS_STORAGE_KEY = 'EVM_CHAINS_SPECS';

export const BLOCKCHAIN_EXPLORERS_OVERRIDES_STORAGE_KEY = 'BLOCKCHAIN_EXPLORERS_OVERRIDES';

export const ANALYTICS_USER_ID_STORAGE_KEY = 'analytics_user_id';

export const AD_SELECTORS_STORAGE_KEY = 'AD_SELECTORS_V1';
export const AD_SELECTOR_REFRESH_STORAGE_KEY = 'AD_SELECTOR_REFRESH';

export const AD_CAMPAIGN_POLICY_STORAGE_KEY = 'AD_CAMPAIGN_POLICY';

export const AD_RULES_REFRESH_INTERVAL = 5 * 60_000;

export const AD_HIDING_TIMEOUT = 12 * 3600 * 1000;

export const MAX_NOTIFICATION_ACCOUNT_ADDRESSES = 100;

export const TERMS_OF_USE_URL = 'https://www.templewallet.com/terms';

export const PRIVACY_POLICY_URL = 'https://www.templewallet.com/privacy';

export const PROMO_PRIVACY_POLICY_URL =
  'https://www.templewallet.com/privacy-policy#:~:text=What%20Personal%20Data%20is%20Collected';

const isMacOS = /Mac OS/.test(navigator.userAgent);
export const searchHotkey = ` (${isMacOS ? '⌘' : 'Ctrl + '}K)`;

export const ACCOUNT_ALREADY_EXISTS_ERR_MSG = 'Account already exists';

export const AT_LEAST_ONE_HD_ACCOUNT_ERR_MSG = 'At least one HD account should remain';

export const ACCOUNT_NAME_COLLISION_ERR_MSG = 'An account with the same name already exists in the group';

export const DEFAULT_TEZOS_DERIVATION_PATH = "m/44'/1729'/0'/0'";

export const DEFAULT_EVM_DERIVATION_PATH = "m/44'/60'/0'/0/0";

export const WALLETS_SPECS_STORAGE_KEY = 'WALLETS_SPECS';

export const ACCOUNT_EXISTS_SHOWN_WARNINGS_STORAGE_KEY = 'ACCOUNT_EXISTS_SHOWN_WARNINGS';

export const SHOULD_BACKUP_MNEMONIC_STORAGE_KEY = 'SHOULD_BACKUP_MNEMONIC';

export const SHOULD_SHOW_V2_INTRO_MODAL_STORAGE_KEY = 'SHOULD_SHOW_V2_INTRO_MODAL';

export const FIREFOX_DATA_CONSENT_STORAGE_KEY = 'FIREFOX_DATA_CONSENT_STORAGE_KEY';

export const SHOULD_OPEN_LETS_EXCHANGE_MODAL_STORAGE_KEY = 'SHOULD_OPEN_LETS_EXCHANGE_MODAL';

export const SHOULD_SHOW_EARN_ETH_INTRO_MODAL_STORAGE_KEY = 'SHOULD_SHOW_EARN_ETH_INTRO_MODAL';

export const SHOULD_PROMOTE_ROOTSTOCK_STORAGE_KEY = 'SHOULD_PROMOTE_ROOTSTOCK';

/** @deprecated */
// ts-prune-ignore-next
export const SHOULD_SHOW_REWARDS_PUSH_STORAGE_KEY = 'SHOULD_SHOW_REWARDS_PUSH';

export const DEALS_ANNOUNCEMENT_SHOWN_STORAGE_KEY = 'DEALS_ANNOUNCEMENT_SHOWN';

/** @deprecated Migrated into partnersPromotion.aiChatAdsEnabled */
export const AI_CHATBOT_ADS_ENABLED_DOMAINS_STORAGE_KEY = 'AI_CHATBOT_ADS_ENABLED_DOMAINS';

export const AI_CHATBOT_ADS_NUDGE_STATE_STORAGE_KEY = 'AI_CHATBOT_ADS_NUDGE_STATE';

export const AI_CHATBOT_ADS_NUDGE_SESSION_STORAGE_KEY = 'AI_CHATBOT_ADS_NUDGE_SESSION';

export const SHOULD_SHOW_WELCOME_REWARDS_MODAL_STORAGE_KEY = 'SHOULD_SHOW_WELCOME_REWARDS_MODAL';

export const SHOULD_SHOW_NEW_DAPPS_MODAL_STORAGE_KEY = 'SHOULD_SHOW_NEW_DAPPS_MODAL';

export const SHOULD_SHOW_FINE_TUNE_REWARDS_MODAL_STORAGE_KEY = 'SHOULD_SHOW_FINE_TUNE_REWARDS_MODAL';

export const AUTOLOCK_TIME_STORAGE_KEY = 'AUTOLOCK_TIME';

export const REFERRAL_WALLET_REGISTERED_STORAGE_KEY = 'REFERRAL_WALLET_REGISTERED';

export const CONVERSION_CHECKED_STORAGE_KEY = 'CONVERSION_CHECKED';

export const SIDE_VIEW_WAS_FORCED_STORAGE_KEY = 'SIDE_VIEW_WAS_FORCED';

export const REWARDS_BADGE_STATE_STORAGE_KEY = 'REWARDS_BADGE_STATE';

export const SHOULD_DISABLE_NOT_ACTIVE_NETWORKS_STORAGE_KEY = 'SHOULD_DISABLE_NOT_ACTIVE_NETWORKS';

export const ACCOUNTS_FOR_REENABLING_NETWORKS_STORAGE_KEY = 'ACCOUNTS_FOR_REENABLING_NETWORKS';

export const SHOULD_HIDE_ENABLE_ADS_BANNER_STORAGE_KEY = 'SHOULD_HIDE_ENABLE_ADS_BANNER';

export const ADS_IMPRESSIONS_LINKED_V2_STORAGE_KEY = 'ADS_IMPRESSIONS_LINKED_V2';

export const KOLO_FORCE_LOGOUT_ON_NEXT_OPEN_STORAGE_KEY = 'KOLO_FORCE_LOGOUT_ON_NEXT_OPEN';
export const CRYPTO_CARD_MODAL_PARAM = 'cryptoCardModal';
export const CARD_READY_INTRO_SHOWN_STORAGE_KEY = 'CARD_READY_INTRO_SHOWN';

export const TKEY_REWARDS_STATS_STORAGE_KEY = 'TKEY_REWARDS_STATS';

export const TEMPLE_BAKERY_REWARDS_STATS_STORAGE_KEY = 'TEMPLE_BAKERY_REWARDS_STATS';

export const DEALS_REWARDS_STATS_STORAGE_KEY = 'DEALS_REWARDS_STATS';

// Browser storage cannot set a value to Infinity
export const NEVER_AUTOLOCK_VALUE = Number.MAX_SAFE_INTEGER;

export const DEFAULT_SEED_PHRASE_WORDS_AMOUNT = 12;

export const DEFAULT_PASSWORD_INPUT_PLACEHOLDER = '••••••••••';

export const MAIN_CHAINS_IDS: Array<string | number> = [
  TEZOS_MAINNET_CHAIN_ID,
  TempleTezosChainId.Ghostnet,
  ETHERLINK_MAINNET_CHAIN_ID,
  COMMON_TESTNET_CHAIN_IDS.etherlink
];

export const PASS_TO_BG_EVENT = 'templePassToBackground';

export const RESPONSE_FROM_BG_MSG_TYPE = 'templeResponseFromBackground';

export const DISCONNECT_DAPP_MSG_TYPE = 'templeDisconnectDApp';

export const SWITCH_EVM_ACCOUNT_MSG_TYPE = 'templeSwitchEvmAccount';

export const SWITCH_CHAIN_MSG_TYPE = 'templeSwitchChain';

export const TEMPLE_SWITCH_PROVIDER_EVENT = 'templeSwitchProvider';

export const TEMPLE_SET_DEFAULT_PROVIDER_MSG_TYPE = 'templeSetDefaultProvider';

export const INIT_EVM_PROVIDER_MSG_TYPE = 'templeInitEvmProvider';

export const EVM_DEFAULT_WALLET_STORAGE_KEY = 'EVM_DEFAULT_WALLET';

export const FEE_PER_GAS_UNIT = 0.1;
export const RECOMMENDED_ADD_TEZ_GAS_FEE = 0.00015;

export const SEND_ETH_GAS_LIMIT = 21000n;

export const MAX_EVM_ALLOWANCE = 2n ** 256n - 1n;

export const LEDGER_USB_VENDOR_ID = '0x2c97';

export const TEZOS_APY = '6.5';
export const ETHEREUM_APR = '3.4-10';

export const TEZ_BURN_ADDRESS = 'tz1burnburnburnburnburnburnburjAYjjX';

export const EVM_ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export const VITALIK_ADDRESS = '0xAb5801a7D398351b8bE11C439e05C5B3259aeC9B';

export const ASSET_HUGE_AMOUNT = 1e18;

export const REACTIVATION_APPLIED_AT_KEY = 'ADS_REACTIVATION_APPLIED_AT';

export const MIN_ETH_EVERSTAKE_CLAIMABLE_AMOUNT = 1e-6;

export const DAPP_SUCCESS_SETTLE_DELAY_MS = 1200;

export const CONFIRMATION_IN_PROGRESS_ERROR_MESSAGE = 'Confirmation is already being processed';

export const DOUBLE_REWARDS_ENGAGEMENT_LAST_OPENED_VERSION_STORAGE_KEY =
  'DOUBLE_REWARDS_ENGAGEMENT_LAST_OPENED_VERSION';
export const DOUBLE_REWARDS_ENGAGEMENT_PROMO_STATE_STORAGE_KEY = 'DOUBLE_REWARDS_ENGAGEMENT_PROMO_STATE';
