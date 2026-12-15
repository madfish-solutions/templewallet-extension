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
  resolveTextMutationRoot?: (target: HTMLElement) => HTMLElement | undefined;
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

const getFeedPosts = (selector: string, roots?: HTMLElement[]): Iterable<HTMLElement> => {
  if (!roots) return document.querySelectorAll<HTMLElement>(selector);

  const posts = new Set<HTMLElement>();
  for (const root of roots) {
    if (!root.isConnected) continue;

    const ancestor = root.closest<HTMLElement>(selector);
    if (ancestor) posts.add(ancestor);
    // X can identify an ad by the marker immediately before the post.
    const sibling = root.nextElementSibling;
    if (sibling instanceof HTMLElement && sibling.matches(selector)) posts.add(sibling);
    for (const post of root.querySelectorAll<HTMLElement>(selector)) posts.add(post);
  }
  return posts;
};

export const replaceFeedAds = async (
  { postSelector, resolveTarget, fontSampleSelector }: FeedAdsOptions,
  executeAdsActions: ExecuteAdsActions,
  href: string,
  roots?: HTMLElement[]
): Promise<PromiseSettledResult<void>[]> => {
  for (const [post, placement] of placements) {
    const affected =
      !roots || roots.some(root => root.contains(post) || post.contains(root) || root.nextElementSibling === post);
    if ((!post.isConnected || affected) && !placement.isCurrent()) placement.dispose();
  }

  const candidates = Array.from(getFeedPosts(postSelector, roots)).flatMap(post => {
    if (placements.has(post)) return [];

    const target = resolveTarget(post);
    if (!target || target.original.hasAttribute('twa') || attempted.get(target.original) === target.key) return [];

    const { width, height } = target.sizeSource.getBoundingClientRect();
    return width >= 2 && height >= 2 ? [{ post, target, width, height }] : [];
  });
  const results = await Promise.all(
    candidates.map(({ post, target, width, height }) =>
      renderFeedAd(post, target, width, height, fontSampleSelector, executeAdsActions, href)
    )
  );
  return results.flat();
};

const renderFeedAd = async (
  post: HTMLElement,
  { original, key, matches }: FeedAdTarget,
  width: number,
  height: number,
  fontSampleSelector: string,
  executeAdsActions: ExecuteAdsActions,
  href: string
): Promise<PromiseSettledResult<void>[]> => {
  const parent = original.parentElement;
  if (!parent) return [];
  const adsMetadata = buildNativeAdsMeta(width, height, href).filter(
    ({ source }) => source.providerName === 'HypeLab' && source.native && source.slug
  );
  if (!adsMetadata.length) return [];

  const mount = document.createElement('div');
  mount.setAttribute('twa', 'true');
  mount.style.display = 'contents';

  let loadedIframe: HTMLIFrameElement | undefined;
  let restoreOriginal: (() => void) | undefined;
  const isCurrent = (): boolean =>
    post.isConnected &&
    mount.parentElement === parent &&
    mount.nextElementSibling === original &&
    (!loadedIframe || mount.contains(loadedIframe)) &&
    matches(mount);
  const observer = new MutationObserver(() => {
    if (!isCurrent()) dispose();
  });
  const dispose = (): void => {
    if (placements.get(post) !== placement) return;
    if (loadedIframe && !mount.contains(loadedIframe)) attempted.set(original, key);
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
  const onAdLoad = (_wrapper: HTMLElement, insertionPoint: HTMLElement): void => {
    if (placements.get(post) !== placement || restoreOriginal) return;
    if (window.location.href !== href || !isCurrent()) {
      dispose();
      return;
    }
    const iframe = insertionPoint.querySelector<HTMLIFrameElement>('iframe[twa]');
    if (!iframe || !mount.contains(iframe)) {
      stop();
      return;
    }
    loadedIframe = iframe;
    observer.observe(mount, { childList: true, subtree: true });
    restoreOriginal = hideOriginal(original);
  };

  const placement = { isCurrent, dispose };
  placements.set(post, placement);
  try {
    observer.observe(parent, { childList: true });
    parent.insertBefore(mount, original);
    const results: PromiseSettledResult<void>[] = await executeAdsActions(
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
