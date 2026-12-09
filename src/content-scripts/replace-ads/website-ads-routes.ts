import { CHATGPT_DOMAIN } from 'lib/ads-constants/ads-constants';

import type { FeedAdsOptions, FeedAdTarget } from './feed-ads';

const X_LEGACY_POST_SELECTOR =
  '[data-testid="cellInnerDiv"] [data-testid$="impression-pixel"] + article[data-testid="tweet"]';
const X_LINKED_POST_SELECTOR = 'div[role="link"][data-href][data-navigation-stop] > article';
const X_POST_PATH_PATTERN = /^\/\w+\/status\/\d+$/;
const X_AD_MENU_SELECTOR = 'a[href] + button[data-slot="xds-menu-trigger"][aria-haspopup="menu"]';
const REDDIT_AD_SELECTOR = 'shreddit-ad-post[promoted][post-id]';

const getXAdPath = (post: HTMLElement): string | undefined => {
  if (!post.matches(X_LINKED_POST_SELECTOR)) return undefined;

  const path = post.parentElement?.getAttribute('data-href');
  if (!path || !X_POST_PATH_PATTERN.test(path)) return undefined;

  const hasAdLabel = Array.from(post.querySelectorAll(X_AD_MENU_SELECTOR)).some(
    menu => menu.previousElementSibling?.textContent?.trim() === 'Ad'
  );
  return hasAdLabel ? path : undefined;
};

const resolveXAd = (post: HTMLElement): FeedAdTarget | undefined => {
  if (post.matches(X_LEGACY_POST_SELECTOR)) {
    const original = post.firstElementChild;
    if (!(original instanceof HTMLElement)) return undefined;

    return {
      original,
      sizeSource: post.children.length === 1 ? post : original,
      key: 'legacy',
      matches: mount => post.firstElementChild === mount && post.matches(X_LEGACY_POST_SELECTOR)
    };
  }

  const path = getXAdPath(post);
  if (!path) return undefined;

  return {
    original: post,
    sizeSource: post,
    key: path,
    matches: () => !post.matches(X_LEGACY_POST_SELECTOR) && getXAdPath(post) === path
  };
};

const resolveRedditAd = (post: HTMLElement): FeedAdTarget | undefined => {
  const postId = post.getAttribute('post-id');
  if (!postId) return undefined;

  return {
    original: post,
    sizeSource: post,
    key: postId,
    matches: () => post.matches(REDDIT_AD_SELECTOR) && post.getAttribute('post-id') === postId
  };
};

const xFeed: FeedAdsOptions = {
  postSelector: `${X_LEGACY_POST_SELECTOR}, ${X_LINKED_POST_SELECTOR}`,
  resolveTarget: resolveXAd,
  fontSampleSelector: 'nav[role="navigation"] [role="tablist"] span, nav[role="navigation"] [role="tablist"] p',
  observedAttributes: [
    'data-testid',
    'data-href',
    'data-navigation-stop',
    'role',
    'href',
    'data-slot',
    'aria-haspopup'
  ],
  resolveTextMutationRoot: (target): HTMLElement | undefined => {
    const label = target.closest<HTMLElement>('a[href]');
    return label?.nextElementSibling?.matches(X_AD_MENU_SELECTOR)
      ? (label.closest<HTMLElement>(X_LINKED_POST_SELECTOR) ?? undefined)
      : undefined;
  }
};

const redditFeed: FeedAdsOptions = {
  postSelector: REDDIT_AD_SELECTOR,
  resolveTarget: resolveRedditAd,
  fontSampleSelector: 'shreddit-ad-post [slot="title"]',
  observedAttributes: ['promoted', 'post-id']
};

interface DedicatedAdsSite {
  domains: string[];
  includeSubdomains?: boolean;
  feed?: FeedAdsOptions;
}

type WebsiteAdsRoute = { type: 'generic' } | { type: 'dedicated' } | { type: 'feed'; options: FeedAdsOptions };

const dedicatedSites: DedicatedAdsSite[] = [
  { domains: ['x.com', 'twitter.com'], includeSubdomains: true, feed: xFeed },
  { domains: ['reddit.com'], feed: redditFeed },
  { domains: ['youtube.com', CHATGPT_DOMAIN], includeSubdomains: true }
];

export const getWebsiteAdsRoute = (hostname: string): WebsiteAdsRoute => {
  const hostWithoutWww = hostname.replace(/^www\./, '');

  for (const { domains, includeSubdomains, feed } of dedicatedSites) {
    const domain = domains.find(
      domain => domain === hostWithoutWww || (includeSubdomains && hostname.endsWith(`.${domain}`))
    );
    if (!domain) continue;

    return feed && domain === hostWithoutWww ? { type: 'feed', options: feed } : { type: 'dedicated' };
  }

  return { type: 'generic' };
};
