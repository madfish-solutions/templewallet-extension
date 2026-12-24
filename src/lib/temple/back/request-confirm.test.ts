import browser, { Runtime } from 'webextension-polyfill';

import { getConfirmationClientKey, isSameConfirmationClient } from './request-confirm';

const makePort = (sender?: Partial<Runtime.MessageSender>): Runtime.Port => ({ sender }) as Runtime.Port;

const extensionSender = (overrides: Partial<Runtime.MessageSender> = {}): Partial<Runtime.MessageSender> => ({
  id: browser.runtime.id,
  url: 'chrome-extension://mocked_id/confirm.html#?id=confirm-1',
  ...overrides
});

describe('confirmation client identity', () => {
  it('prefers documentId over sender URL', () => {
    const port = makePort(extensionSender({ documentId: 'doc-1' }));

    expect(getConfirmationClientKey(port)).toBe('document:doc-1');
  });

  it('falls back to the full sender URL when documentId is missing', () => {
    const port = makePort(extensionSender());

    expect(getConfirmationClientKey(port)).toBe('url:chrome-extension://mocked_id/confirm.html#?id=confirm-1');
  });

  it('ignores ports that are not from this extension', () => {
    const port = makePort({
      id: 'another-extension',
      documentId: 'doc-1',
      url: 'chrome-extension://mocked_id/confirm.html#?id=confirm-1'
    });

    expect(getConfirmationClientKey(port)).toBeUndefined();
  });

  it('treats a reconnected port from the same confirmation document as the same client', () => {
    const originalPort = makePort(extensionSender({ documentId: 'doc-1' }));
    const reconnectedPort = makePort(extensionSender({ documentId: 'doc-1' }));

    expect(isSameConfirmationClient(originalPort, getConfirmationClientKey(originalPort), reconnectedPort)).toBe(true);
  });

  it('rejects a different extension page even when the confirmation id is known', () => {
    const confirmPort = makePort(extensionSender({ documentId: 'doc-1' }));
    const popupPort = makePort(
      extensionSender({
        documentId: 'doc-popup',
        url: 'chrome-extension://mocked_id/popup.html'
      })
    );

    expect(isSameConfirmationClient(confirmPort, getConfirmationClientKey(confirmPort), popupPort)).toBe(false);
  });

  it('rejects confirmation before the payload client is known', () => {
    const port = makePort(extensionSender({ documentId: 'doc-1' }));

    expect(isSameConfirmationClient(undefined, undefined, port)).toBe(false);
  });
});
