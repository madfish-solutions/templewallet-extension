import { buildNativeAdsMeta } from 'lib/ads/configure-ads';
import { importExtensionAdsModule } from 'lib/ads/import-extension-ads-module';

type AdsModule = Awaited<ReturnType<typeof importExtensionAdsModule>>;

export const X_ADS_DOMAINS = ['x.com', 'twitter.com'];

const LEGACY_PROMOTED_POST_SELECTOR =
  '[data-testid="cellInnerDiv"] [data-testid$="impression-pixel"] + article[data-testid="tweet"]';
const LINKED_POST_SELECTOR = 'div[role="link"][data-href][data-navigation-stop] > article';
const POST_SELECTOR = `${LEGACY_PROMOTED_POST_SELECTOR}, ${LINKED_POST_SELECTOR}`;
const POST_PATH_PATTERN = /^\/\w+\/status\/\d+$/;
const AD_LABEL_SELECTOR = 'a[href] + button[data-slot="xds-menu-trigger"][aria-haspopup="menu"]';
const FONT_SAMPLE_SELECTOR = 'nav[role="navigation"] [role="tablist"] span, nav[role="navigation"] [role="tablist"] p';

enum AdActionType {
  SimpleInsertAd = 'simple-insert-ad'
}

interface XAdPlacement {
  isCurrent: () => boolean;
  dispose: () => void;
}

const placements = new Map<HTMLElement, XAdPlacement>();
let attempted = new WeakMap<HTMLElement, string | null>();

const getPromotedPostPath = (post: HTMLElement): string | null | undefined => {
  if (post.matches(LEGACY_PROMOTED_POST_SELECTOR)) return null;
  if (!post.matches(LINKED_POST_SELECTOR)) return undefined;

  const path = post.parentElement?.getAttribute('data-href');
  if (!path || !POST_PATH_PATTERN.test(path)) return undefined;

  const hasAdLabel = Array.from(post.querySelectorAll(AD_LABEL_SELECTOR)).some(
    menu => menu.previousElementSibling?.textContent?.trim() === 'Ad'
  );
  return hasAdLabel ? path : undefined;
};

export const isXAdsHost = (hostname: string): boolean => X_ADS_DOMAINS.includes(hostname.replace(/^www\./, ''));

export const restoreXAds = (): void => {
  for (const placement of placements.values()) placement.dispose();
  attempted = new WeakMap();
};

export const replaceXAds = async (
  { executeAdsActions }: AdsModule,
  href: string
): Promise<PromiseSettledResult<void>[]> => {
  for (const placement of placements.values()) {
    if (!placement.isCurrent()) placement.dispose();
  }

  const results = await Promise.all(
    Array.from(document.querySelectorAll<HTMLElement>(POST_SELECTOR), async post => {
      if (placements.has(post)) return [];
      const postPath = getPromotedPostPath(post);
      if (postPath === undefined) return [];

      const original = postPath === null ? post.firstElementChild : post;
      if (!(original instanceof HTMLElement) || original.hasAttribute('twa')) return [];
      const parent = original.parentElement;
      if (!parent || attempted.get(original) === postPath) return [];

      const measure = postPath === null && post.children.length === 1 ? post : original;
      const { width, height } = measure.getBoundingClientRect();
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
        post.isConnected &&
        mount.parentElement === parent &&
        mount.nextElementSibling === original &&
        (postPath !== null || post.firstElementChild === mount) &&
        getPromotedPostPath(post) === postPath;
      const observer = new MutationObserver(() => {
        if (!isCurrent()) dispose();
      });
      const dispose = (): void => {
        if (placements.get(post)?.dispose !== dispose) return;
        observer.disconnect();
        placements.delete(post);
        mount.remove();
        restoreOriginal?.();
      };
      const stop = (): void => {
        if (placements.get(post)?.dispose !== dispose) return;
        attempted.set(original, postPath);
        dispose();
      };

      placements.set(post, { isCurrent, dispose });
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
              fontSampleSelector: FONT_SAMPLE_SELECTOR,
              adsMetadata,
              adCategories: ['crypto'],
              originalWidth: width,
              originalHeight: height
            }
          ],
          {
            onAdLoad: () => {
              if (placements.get(post)?.dispose !== dispose || restoreOriginal) return;
              if (window.location.href !== href || !isCurrent()) {
                dispose();
                return;
              }
              const display = original.style.getPropertyValue('display');
              const priority = original.style.getPropertyPriority('display');
              original.style.setProperty('display', 'none', 'important');
              restoreOriginal = () => {
                if (
                  original.style.getPropertyValue('display') === 'none' &&
                  original.style.getPropertyPriority('display') === 'important'
                ) {
                  if (display) original.style.setProperty('display', display, priority);
                  else original.style.removeProperty('display');
                }
              };
            },
            onAdError: stop,
            onClose: stop
          }
        );
        if (results.some(result => result.status === 'rejected')) stop();
        return results;
      } catch (reason) {
        stop();
        const result: PromiseRejectedResult = { status: 'rejected', reason };
        return [result];
      }
    })
  );
  return results.flat();
};
