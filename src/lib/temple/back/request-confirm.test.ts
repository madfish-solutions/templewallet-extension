import browser, { Runtime } from 'webextension-polyfill';

import { CONFIRMATION_IN_PROGRESS_ERROR_MESSAGE } from 'lib/constants';
import { TempleDAppPayload, TempleMessageType, TempleRequest } from 'lib/temple/types';
import { TempleChainKind } from 'temple/types';

import { intercom } from './defaults';
import { requestConfirm } from './request-confirm';
import { locked, store } from './store';

const EXTENSION_URL = 'chrome-extension://mocked_id/';
const CONFIRMATION_ID = 'confirmation-1';

const makePort = (url: string) => ({ sender: { id: browser.runtime.id, url } }) as Runtime.Port;

const popupPort = makePort(`${EXTENSION_URL}confirm.html#?id=${CONFIRMATION_ID}`);
const sidebarPort = makePort(`${EXTENSION_URL}sidebar.html`);
const dAppPort = makePort('https://dapp.example/');

const payload: TempleDAppPayload = {
  type: 'connect',
  chainType: TempleChainKind.Tezos,
  origin: 'https://dapp.example',
  network: { chainId: 'NetXdQprcVkpaWU', rpcBaseURL: 'https://rpc.example' },
  appMeta: { name: 'Test dApp' }
};

const loadRequest: TempleRequest = { type: TempleMessageType.DAppGetPayloadRequest, id: CONFIRMATION_ID };
const answerRequest: TempleRequest = {
  type: TempleMessageType.DAppSignConfirmationRequest,
  id: CONFIRMATION_ID,
  confirmed: true
};
const answerResponse = { type: TempleMessageType.DAppSignConfirmationResponse };

const setup = async (handleIntercomRequest: jest.Mock, onDecline = jest.fn()) => {
  const onRequest = jest.spyOn(intercom, 'onRequest').mockReturnValue(() => undefined);
  await requestConfirm({ id: CONFIRMATION_ID, payload, onDecline, handleIntercomRequest });

  return onRequest.mock.calls[0][0];
};

describe('requestConfirm', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(browser.runtime, 'getURL').mockImplementation(path => `${EXTENSION_URL}${path}`);
    Object.assign(chrome.runtime, { getPlatformInfo: (callback: SyncFn<object>) => callback({ os: 'mac' }) });
    Object.assign(chrome, {
      windows: {
        getLastFocused: (callback: SyncFn<object>) => callback({}),
        create: (_options: object, callback: SyncFn<object>) => callback({ id: 1 }),
        get: (id: number, callback: SyncFn<object>) => callback({ id }),
        remove: (_id: number, callback: EmptyFn) => callback(),
        onRemoved: { addListener: jest.fn(), removeListener: jest.fn() }
      }
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('accepts the answer from any Temple window, not only from the last one that loaded the request', async () => {
    const handleIntercomRequest = jest.fn().mockResolvedValue(answerResponse);
    const send = await setup(handleIntercomRequest);

    await send(loadRequest, popupPort);
    await send(loadRequest, sidebarPort);

    await expect(send(answerRequest, popupPort)).resolves.toEqual(answerResponse);
  });

  it('neither shows the request to a web page nor accepts its answer', async () => {
    const handleIntercomRequest = jest.fn().mockResolvedValue(answerResponse);
    const send = await setup(handleIntercomRequest);

    await expect(send(loadRequest, dAppPort)).resolves.toBeUndefined();
    await expect(send(answerRequest, dAppPort)).resolves.toBeUndefined();
    expect(handleIntercomRequest).not.toHaveBeenCalled();
  });

  it('processes a single answer when two windows answer at once', async () => {
    const handleIntercomRequest = jest.fn().mockResolvedValue(answerResponse);
    const send = await setup(handleIntercomRequest);

    const answers = await Promise.allSettled([send(answerRequest, popupPort), send(answerRequest, sidebarPort)]);

    expect(answers).toEqual([
      { status: 'fulfilled', value: answerResponse },
      { status: 'rejected', reason: new Error(CONFIRMATION_IN_PROGRESS_ERROR_MESSAGE) }
    ]);
    expect(handleIntercomRequest).toHaveBeenCalledTimes(1);
  });

  it('lets the user try again after a failed answer', async () => {
    const handleIntercomRequest = jest
      .fn()
      .mockRejectedValueOnce(new Error('Node is down'))
      .mockResolvedValue(answerResponse);
    const send = await setup(handleIntercomRequest);

    await expect(send(answerRequest, popupPort)).rejects.toThrow('Node is down');
    await expect(send(answerRequest, sidebarPort)).resolves.toEqual(answerResponse);
  });

  it('does not decline the request when its window is closed while the answer is being processed', async () => {
    const onDecline = jest.fn();
    const handleIntercomRequest = jest.fn(
      () => new Promise(resolve => setTimeout(() => resolve(answerResponse), 1000))
    );
    const addWindowRemovedListener = jest.spyOn(browser.windows.onRemoved, 'addListener').mockClear();
    const send = await setup(handleIntercomRequest, onDecline);
    const [[closeWindow]] = addWindowRemovedListener.mock.calls;

    const answer = send(answerRequest, sidebarPort);
    closeWindow(1);
    jest.advanceTimersByTime(1000);

    await expect(answer).resolves.toEqual(answerResponse);
    expect(onDecline).not.toHaveBeenCalled();
  });

  it('declines the request when the answer fails after its window was closed', async () => {
    const onDecline = jest.fn();
    const handleIntercomRequest = jest.fn(
      () => new Promise((_, reject) => setTimeout(() => reject(new Error('Node is down')), 1000))
    );
    const addWindowRemovedListener = jest.spyOn(browser.windows.onRemoved, 'addListener').mockClear();
    const send = await setup(handleIntercomRequest, onDecline);
    const [[closeWindow]] = addWindowRemovedListener.mock.calls;

    const answer = send(answerRequest, sidebarPort);
    closeWindow(1);
    expect(onDecline).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);

    await expect(answer).rejects.toThrow('Node is down');
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it('releases the request at once when its window is closed after a successful answer', async () => {
    const onDecline = jest.fn();
    const handleIntercomRequest = jest.fn().mockResolvedValue({ ...answerResponse, keepConfirmationWindowOpen: true });
    const addWindowRemovedListener = jest.spyOn(browser.windows.onRemoved, 'addListener').mockClear();
    const send = await setup(handleIntercomRequest, onDecline);
    const [[closeWindow]] = addWindowRemovedListener.mock.calls;

    await expect(send(answerRequest, popupPort)).resolves.toEqual(answerResponse);
    expect(store.getState().dAppPendingConfirmationId).toBe(CONFIRMATION_ID);
    closeWindow(1);

    expect(store.getState().dAppPendingConfirmationId).toBeNull();
    expect(onDecline).not.toHaveBeenCalled();
  });

  it('does not decline the request when the two minutes run out while the answer is being processed', async () => {
    const onDecline = jest.fn();
    const handleIntercomRequest = jest.fn(
      () => new Promise(resolve => setTimeout(() => resolve(answerResponse), 20_000))
    );
    const send = await setup(handleIntercomRequest, onDecline);

    jest.advanceTimersByTime(110_000);
    const answer = send(answerRequest, popupPort);
    jest.advanceTimersByTime(20_000);

    await expect(answer).resolves.toEqual(answerResponse);
    expect(onDecline).not.toHaveBeenCalled();
  });

  it('declines the request when the answer fails after the two minutes have run out', async () => {
    const onDecline = jest.fn();
    const handleIntercomRequest = jest.fn(
      () => new Promise((_, reject) => setTimeout(() => reject(new Error('Node is down')), 20_000))
    );
    const send = await setup(handleIntercomRequest, onDecline);

    jest.advanceTimersByTime(110_000);
    const answer = send(answerRequest, popupPort);
    jest.advanceTimersByTime(15_000);
    expect(onDecline).not.toHaveBeenCalled();
    jest.advanceTimersByTime(5_000);

    await expect(answer).rejects.toThrow('Node is down');
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it('declines the request when the wallet locks after a Temple window has shown it', async () => {
    const onDecline = jest.fn();
    const send = await setup(jest.fn(), onDecline);

    await send(loadRequest, popupPort);
    locked();

    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it('keeps a request that no Temple window has shown yet when the wallet locks', async () => {
    const onDecline = jest.fn();
    await setup(jest.fn(), onDecline);

    locked();

    expect(onDecline).not.toHaveBeenCalled();
    expect(store.getState().dAppPendingConfirmationId).toBe(CONFIRMATION_ID);
  });
});
