import { identity } from 'lodash';
import browser, { Runtime } from 'webextension-polyfill';

import { DAPP_SUCCESS_SETTLE_DELAY_MS } from 'lib/constants';
import { IS_SIDE_PANEL_AVAILABLE } from 'lib/env';
import { TempleDAppPayload, TempleMessageType, TempleRequest } from 'lib/temple/types';

import { intercom } from './defaults';
import { dAppPendingConfirmationIdUpdated, sidebarClosed, store } from './store';

const detachedConfirmationIds = new Set<string>();

export function markConfirmationWindowDetached(id: string) {
  detachedConfirmationIds.add(id);
}

function isConfirmationWindowDetached(id: string) {
  return detachedConfirmationIds.has(id);
}

function clearConfirmationWindowDetached(id: string) {
  detachedConfirmationIds.delete(id);
}

export interface RequestConfirmParams<T extends TempleDAppPayload> {
  id: string;
  payload: T;
  onDecline: () => void;
  transformPayload?: (payload: T) => Promise<T>;
  handleIntercomRequest: (req: TempleRequest, decline: () => void) => Promise<any>;
}

const CONFIRM_WINDOW_WIDTH = 384;
const CONFIRM_WINDOW_HEIGHT = 600;
const AUTODECLINE_AFTER = 120_000;
const DAPP_SUCCESS_SCREEN_DURATION_MS = 3000;
const DAPP_SUCCESS_CLOSE_DELAY_MS = DAPP_SUCCESS_SETTLE_DELAY_MS + DAPP_SUCCESS_SCREEN_DURATION_MS;

const isObjectResult = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * INTERCOM reconnects replace the Port object, but the confirmation document stays the same.
 * Prefer documentId, then the full sender URL (includes the confirmation id hash).
 */
export function getConfirmationClientKey(port: Runtime.Port): string | undefined {
  const sender = port.sender;
  if (sender?.id !== browser.runtime.id) {
    return undefined;
  }

  if (sender.documentId) {
    return `document:${sender.documentId}`;
  }

  if (sender.url) {
    return `url:${sender.url}`;
  }

  return undefined;
}

export function isSameConfirmationClient(
  knownPort: Runtime.Port | undefined,
  knownClientKey: string | undefined,
  port: Runtime.Port
): boolean {
  if (knownPort === port) {
    return true;
  }

  if (!knownClientKey) {
    return false;
  }

  return getConfirmationClientKey(port) === knownClientKey;
}

export async function requestConfirm<T extends TempleDAppPayload>({
  id,
  payload,
  onDecline,
  transformPayload = identity,
  handleIntercomRequest
}: RequestConfirmParams<T>) {
  dAppPendingConfirmationIdUpdated(id);
  let closing = false;
  let stopViewClosedListening: EmptyFn | undefined;
  let closeView: (() => Promise<void>) | undefined;
  let successCloseTimeout: ReturnType<typeof setTimeout> | undefined;
  const close = async () => {
    if (closing) return;
    closing = true;
    if (store.getState().dAppPendingConfirmationId === id) {
      dAppPendingConfirmationIdUpdated(null);
    }

    try {
      clearConfirmationWindowDetached(id);

      if (successCloseTimeout) {
        clearTimeout(successCloseTimeout);
      }
      stopTimeout();
      stopRequestListening();
      stopViewClosedListening?.();

      await closeView?.();
    } catch (_err) {}
  };

  const declineAndClose = () => {
    onDecline();
    close();
  };

  let knownPort: Runtime.Port | undefined;
  let knownClientKey: string | undefined;
  const stopRequestListening = intercom.onRequest(async (req: TempleRequest, port) => {
    if (req?.type === TempleMessageType.DAppGetPayloadRequest && req.id === id) {
      knownPort = port;
      knownClientKey = getConfirmationClientKey(port);

      return {
        type: TempleMessageType.DAppGetPayloadResponse,
        payload: await transformPayload(payload)
      };
    } else {
      Promise.resolve({
        title: 'toofta 1',
        knownPortName: knownPort?.name,
        knownPortSender: knownPort?.sender,
        portName: port.name,
        portSender: port.sender
      }).then(console.log);
      if (!isSameConfirmationClient(knownPort, knownClientKey, port)) return;

      knownPort = port;

      const result = await handleIntercomRequest(req, onDecline);
      if (result) {
        const shouldKeepConfirmationWindowOpen = isObjectResult(result) && result.keepConfirmationWindowOpen === true;

        if (shouldKeepConfirmationWindowOpen) {
          successCloseTimeout = setTimeout(close, DAPP_SUCCESS_CLOSE_DELAY_MS);
        } else {
          close();
        }

        if (isObjectResult(result)) {
          const { keepConfirmationWindowOpen: _ignored, ...response } = result;
          return response;
        }

        return result;
      }
    }
  });

  const openedSidebarWindows = store.getState().windowsWithSidebars.filter(Boolean) as number[];

  const sidePanelBehaviorEnabled =
    IS_SIDE_PANEL_AVAILABLE &&
    Boolean(chrome?.sidePanel) &&
    (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick;

  const shouldUseSidePanel = openedSidebarWindows.length > 0 && sidePanelBehaviorEnabled;

  if (shouldUseSidePanel) {
    const targetWindowId =
      openedSidebarWindows[openedSidebarWindows.length - 1] ??
      (await browser.windows.getLastFocused().then(window => window.id));

    await chrome.sidePanel.setOptions({ path: browser.runtime.getURL(`sidebar.html#/?id=${id}`) });

    const sub = store.watch(sidebarClosed, (_, closedSidebarWindowId) => {
      if (closedSidebarWindowId === (targetWindowId ?? null)) {
        if (isConfirmationWindowDetached(id)) {
          clearConfirmationWindowDetached(id);
          return;
        }

        declineAndClose();
      }
    });
    stopViewClosedListening = () => sub.unsubscribe();
    /**
     * Don't use setOptions to navigate - it causes sidebar reload which disconnects the port.
     * The sidebar will naturally update via woozie router when confirmation completes.
     */
    closeView = undefined;
  } else {
    const confirmWin = await createConfirmationWindow(id);

    closeView = async () => {
      if (confirmWin.id) {
        const win = await browser.windows.get(confirmWin.id);
        if (win.id) {
          await browser.windows.remove(win.id);
        }
      }
    };

    const handleWinRemoved = (winId: number) => {
      if (winId === confirmWin?.id) {
        if (isConfirmationWindowDetached(id)) {
          clearConfirmationWindowDetached(id);
          return;
        }

        declineAndClose();
      }
    };
    browser.windows.onRemoved.addListener(handleWinRemoved);
    stopViewClosedListening = () => browser.windows.onRemoved.removeListener(handleWinRemoved);
  }

  // Decline after timeout
  const t = setTimeout(declineAndClose, AUTODECLINE_AFTER);
  const stopTimeout = () => clearTimeout(t);
}

async function createConfirmationWindow(confirmationId: string) {
  const isWin = (await browser.runtime.getPlatformInfo()).os === 'win';

  const height = isWin ? CONFIRM_WINDOW_HEIGHT + 17 : CONFIRM_WINDOW_HEIGHT;
  const width = isWin ? CONFIRM_WINDOW_WIDTH + 16 : CONFIRM_WINDOW_WIDTH;

  const [top, left] = (await getTopRightPositionForWindow(width)) || [];

  const options: browser.Windows.CreateCreateDataType = {
    type: 'popup',
    url: browser.runtime.getURL(`confirm.html#?id=${confirmationId}`),
    width,
    height
  };

  try {
    /* Trying, because must have 50% of window in a viewport. Otherwise, error thrown. */
    const confirmWin = await browser.windows.create({ ...options, top, left });

    // Firefox currently ignores left/top for create, but it works for update
    if (left != null && confirmWin.id && confirmWin.state !== 'fullscreen' && confirmWin.left !== left)
      await browser.windows.update(confirmWin.id, { left, top }).catch(() => void 0);

    return confirmWin;
  } catch {
    return await browser.windows.create(options);
  }
}

/** Position window within the top right edge of lastFocused window */
async function getTopRightPositionForWindow(width: number): Promise<[number, number] | undefined> {
  const lastFocused = await browser.windows.getLastFocused().catch(() => void 0);

  if (lastFocused == null || lastFocused.width == null) return;

  const top = Math.round(lastFocused.top!);
  const left = Math.round(lastFocused.left! + lastFocused.width! - width);

  return [top, left];
}
