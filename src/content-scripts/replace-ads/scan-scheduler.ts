export interface AdsScanRequest {
  roots?: HTMLElement[];
}

export interface AdsScanScheduler {
  request: (root?: HTMLElement, delay?: number) => void;
  requestMutations: (roots: HTMLElement[]) => void;
  dispose: () => void;
}

const FALLBACK_INTERVAL = 25_000;
const MAX_DIRTY_ROOTS = 50;
const SCAN_DELAY = 40;
const OFFSCREEN_SCAN_DELAY = 700;

export const createAdsScanScheduler = (
  scan: (request: AdsScanRequest) => Promise<void>,
  onError: (error: unknown) => void,
  ownerDocument: Document = document
): AdsScanScheduler => {
  let disposed = false;
  let active = false;
  let dirty = false;
  let fullScan = false;
  let roots: HTMLElement[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dueAt = Infinity;
  let mutationDeadline: number | undefined;
  let requestedDirectly = false;

  const viewportObserver =
    typeof IntersectionObserver === 'undefined'
      ? undefined
      : new IntersectionObserver(
          entries => {
            if (!entries.some(entry => entry.isIntersecting && roots.some(root => root === entry.target))) return;
            mutationDeadline = Math.min(mutationDeadline ?? Infinity, Date.now() + SCAN_DELAY);
            scheduleMutationScan();
          },
          { rootMargin: '200px 0px' }
        );

  const schedule = (delay: number) => {
    if (disposed || active || ownerDocument.visibilityState === 'hidden') return;
    const nextDueAt = Date.now() + delay;
    if (timer && dueAt <= nextDueAt) return;
    if (timer) clearTimeout(timer);
    dueAt = nextDueAt;
    timer = setTimeout(() => void run(), delay);
  };

  const addRoot = (root?: HTMLElement): void => {
    dirty = true;
    if (fullScan) return;
    if (!root) {
      fullScan = true;
      roots = [];
      viewportObserver?.disconnect();
    } else if (!roots.some(existing => existing.contains(root))) {
      roots = roots.filter(existing => {
        if (!root.contains(existing)) return true;
        viewportObserver?.unobserve(existing);
        return false;
      });
      roots.push(root);
      viewportObserver?.observe(root);
      if (roots.length > MAX_DIRTY_ROOTS) {
        fullScan = true;
        roots = [];
        viewportObserver?.disconnect();
      }
    }
  };

  const request = (root?: HTMLElement, delay = SCAN_DELAY): void => {
    if (disposed) return;
    addRoot(root);
    requestedDirectly = true;
    schedule(delay);
  };

  const requestMutations = (changedRoots: HTMLElement[]): void => {
    if (disposed || changedRoots.length === 0) return;
    changedRoots.forEach(addRoot);
    mutationDeadline ??= Date.now() + OFFSCREEN_SCAN_DELAY;
    scheduleMutationScan();
  };

  const scheduleMutationScan = (): void => {
    if (requestedDirectly) return;
    schedule(fullScan || !viewportObserver ? SCAN_DELAY : Math.max(0, (mutationDeadline ?? Date.now()) - Date.now()));
  };

  const run = async () => {
    timer = undefined;
    dueAt = Infinity;
    if (disposed || active || !dirty || ownerDocument.visibilityState === 'hidden') return;
    const requestRoots = fullScan ? undefined : roots.filter(root => root.isConnected);
    viewportObserver?.disconnect();
    dirty = false;
    fullScan = false;
    roots = [];
    mutationDeadline = undefined;
    requestedDirectly = false;
    active = true;
    try {
      await scan({ roots: requestRoots });
    } catch (error) {
      onError(error);
    } finally {
      active = false;
      if (requestedDirectly) schedule(SCAN_DELAY);
      else if (dirty) scheduleMutationScan();
    }
  };

  const onVisibilityChange = () => {
    if (ownerDocument.visibilityState === 'hidden') {
      if (timer) clearTimeout(timer);
      timer = undefined;
      dueAt = Infinity;
    } else {
      request();
    }
  };
  ownerDocument.addEventListener('visibilitychange', onVisibilityChange);
  const fallback = setInterval(() => request(undefined, 0), FALLBACK_INTERVAL);
  request(undefined, 50);

  return {
    request,
    requestMutations,
    dispose: () => {
      disposed = true;
      viewportObserver?.disconnect();
      if (timer) clearTimeout(timer);
      clearInterval(fallback);
      ownerDocument.removeEventListener('visibilitychange', onVisibilityChange);
      roots = [];
      dirty = false;
    }
  };
};

const isOwnedNode = (node: Node): boolean => {
  const element = node instanceof Element ? node : node.parentElement;
  return Boolean(element?.closest('[twa]'));
};

export const getPublisherMutationRoots = (
  mutations: MutationRecord[],
  resolveTextMutationRoot?: (target: HTMLElement) => HTMLElement | undefined
): HTMLElement[] => {
  const roots = new Set<HTMLElement>();
  for (const mutation of mutations) {
    if (isOwnedNode(mutation.target)) continue;
    let target = mutation.target instanceof Element ? mutation.target : mutation.target.parentElement;
    while (target && !(target instanceof HTMLElement)) target = target.parentElement;
    if (mutation.type === 'characterData') {
      const root = target instanceof HTMLElement ? resolveTextMutationRoot?.(target) : undefined;
      if (root) roots.add(root);
      continue;
    }
    if (mutation.type === 'attributes') {
      if (target instanceof HTMLElement) roots.add(target);
      continue;
    }
    const publisherNodes = [...mutation.addedNodes, ...mutation.removedNodes].filter(node => !isOwnedNode(node));
    if (publisherNodes.length === 0) continue;
    if (target instanceof HTMLElement) roots.add(target);
    else {
      for (const node of publisherNodes) {
        if (node instanceof HTMLElement && node.isConnected) roots.add(node);
      }
    }
  }
  return [...roots];
};
