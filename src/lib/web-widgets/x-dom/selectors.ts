const LEGACY_TWEET = 'article[data-testid="tweet"]';
const POST_AVATAR = 'article > div > div > [data-post-avatar]';
const LEGACY_TWEET_TEXT = '[data-testid="tweetText"]';
const POST_TEXT_WITH_LANGUAGE = ':scope > div > div > div > div[dir="auto"][lang]';

export const USER_NAME = '[data-testid="User-Name"]';

export const CANDIDATE_LINK = 'a[role="link"][href^="https://t.co/"]';

export const DIRECT_OBJKT_LINK = 'a[role="link"][href^="https://objkt.com/"]';

export const findPosts = (root: ParentNode): Set<HTMLElement> => {
  const posts = new Set<HTMLElement>();
  for (const match of root.querySelectorAll(`${LEGACY_TWEET}, ${POST_AVATAR}`)) {
    const post = match.closest<HTMLElement>('article');
    if (post) posts.add(post);
  }
  return posts;
};

export const findPostText = (post: HTMLElement): HTMLElement | null =>
  post.querySelector(post.matches(LEGACY_TWEET) ? LEGACY_TWEET_TEXT : POST_TEXT_WITH_LANGUAGE);

export const parseStatusId = (post: HTMLElement): string | undefined => {
  const time = post.querySelector('time');
  const anchor = time?.closest('a[href*="/status/"]') ?? post.querySelector('a[href*="/status/"]');
  const href = anchor?.getAttribute('href');
  const match = href?.match(/\/status\/(\d+)/);
  return match?.[1];
};
