import { buildNativeAdsMeta } from 'lib/ads/configure-ads';
import type { importExtensionAdsModule } from 'lib/ads/import-extension-ads-module';

type AdsModule = Awaited<ReturnType<typeof importExtensionAdsModule>>;
type ExecuteAdsActions = AdsModule['executeAdsActions'];

enum AdActionType {
  SimpleInsertAd = 'simple-insert-ad'
}

export interface FeedAdTarget {
  original: HTMLElement;
  sizeSource: HTMLElement;
  key: string;
  matches: (mount: HTMLElement) => boolean;
}

export interface FeedAdsOptions {
  postSelector: string;
  resolveTarget: (post: HTMLElement) => FeedAdTarget | undefined;
  fontSampleSelector: string;
  observedAttributes: string[];
}

interface FeedAdPlacement {
  isCurrent: () => boolean;
  dispose: () => void;
}

const placements = new Map<HTMLElement, FeedAdPlacement>();
let attempted = new WeakMap<HTMLElement, string>();

export const restoreFeedAds = (): void => {
  for (const placement of placements.values()) placement.dispose();
  attempted = new WeakMap();
};

export const replaceFeedAds = async (
  { postSelector, resolveTarget, fontSampleSelector }: FeedAdsOptions,
  executeAdsActions: ExecuteAdsActions,
  href: string
): Promise<PromiseSettledResult<void>[]> => {
  for (const placement of placements.values()) {
    if (!placement.isCurrent()) placement.dispose();
  }

  const results = await Promise.all(
    Array.from(document.querySelectorAll<HTMLElement>(postSelector), async post => {
      if (placements.has(post)) return [];

      const target = resolveTarget(post);
      if (!target) return [];

      return renderFeedAd(post, target, fontSampleSelector, executeAdsActions, href);
    })
  );
  return results.flat();
};

const renderFeedAd = async (
  post: HTMLElement,
  { original, sizeSource, key, matches }: FeedAdTarget,
  fontSampleSelector: string,
  executeAdsActions: ExecuteAdsActions,
  href: string
): Promise<PromiseSettledResult<void>[]> => {
  const parent = original.parentElement;
  if (!parent || original.hasAttribute('twa') || attempted.get(original) === key) return [];

  const { width, height } = sizeSource.getBoundingClientRect();
  if (width < 2 || height < 2) return [];
  const adsMetadata = buildNativeAdsMeta(width, height, href).filter(
    ({ source }) => source.providerName === 'HypeLab' && source.native && source.slug
  );
  if (!adsMetadata.length) return [];

  const mount = document.createElement('div');
  mount.setAttribute('twa', 'true');
  mount.style.display = 'contents';

  let restoreOriginal: (() => void) | undefined;
  const isCurrent = (): boolean =>
    post.isConnected && mount.parentElement === parent && mount.nextElementSibling === original && matches(mount);
  const observer = new MutationObserver(() => {
    if (!isCurrent()) dispose();
  });
  const dispose = (): void => {
    if (placements.get(post) !== placement) return;
    observer.disconnect();
    placements.delete(post);
    mount.remove();
    restoreOriginal?.();
  };
  const stop = (): void => {
    if (placements.get(post) !== placement) return;
    attempted.set(original, key);
    dispose();
  };
  const onAdLoad = (): void => {
    if (placements.get(post) !== placement || restoreOriginal) return;
    if (window.location.href !== href || !isCurrent()) {
      dispose();
      return;
    }
    restoreOriginal = hideOriginal(original);
  };

  const placement = { isCurrent, dispose };
  placements.set(post, placement);
  try {
    observer.observe(parent, { childList: true });
    parent.insertBefore(mount, original);
    const results = await executeAdsActions(
      [
        {
          type: AdActionType.SimpleInsertAd,
          parent: mount,
          insertionIndex: 0,
          isSiblingReplacement: false,
          wrapperStyle: { display: 'contents' },
          supportsTheming: true,
          fontSampleSelector,
          adsMetadata,
          adCategories: ['crypto'],
          originalWidth: width,
          originalHeight: height
        }
      ],
      { onAdLoad, onAdError: stop, onClose: stop }
    );
    if (results.some(result => result.status === 'rejected')) stop();
    return results;
  } catch (reason) {
    stop();
    return [{ status: 'rejected', reason }];
  }
};

const hideOriginal = ({ style }: HTMLElement): (() => void) => {
  const display = style.getPropertyValue('display');
  const priority = style.getPropertyPriority('display');
  style.setProperty('display', 'none', 'important');

  return () => {
    if (style.getPropertyValue('display') !== 'none' || style.getPropertyPriority('display') !== 'important') return;

    if (display) style.setProperty('display', display, priority);
    else style.removeProperty('display');
  };
};
