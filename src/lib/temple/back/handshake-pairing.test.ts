import type { TezosDAppSession } from 'app/storage/dapps';

import { decideHandshakePairing, resolveHandshakePairing, shouldDropHandshakeForOrigin } from './handshake-pairing';

const ORIGIN = 'https://paired.example';
const STORED_KEY = 'stored-beacon-key';
const NEW_KEY = 'new-beacon-key';

const session: TezosDAppSession = {
  network: 'mainnet',
  appMeta: { name: 'Paired DApp' },
  pkh: 'tz1pairedAccount',
  publicKey: 'wallet-public-key',
  pairedAt: 1_700_000_000_000
};

describe('decideHandshakePairing', () => {
  it('silently accepts a same-key handshake from a paired origin', () => {
    expect(
      decideHandshakePairing({
        storedPublicKey: STORED_KEY,
        requestPublicKey: STORED_KEY,
        hasSession: true
      })
    ).toBe('accept');
  });

  it('asks to reconnect when a paired origin sends a different key', () => {
    expect(
      decideHandshakePairing({
        storedPublicKey: STORED_KEY,
        requestPublicKey: NEW_KEY,
        hasSession: true
      })
    ).toBe('reconnect');
  });

  it('keeps the silent first-handshake path for a new origin', () => {
    expect(
      decideHandshakePairing({
        storedPublicKey: undefined,
        requestPublicKey: NEW_KEY,
        hasSession: false
      })
    ).toBe('accept');
  });

  it('rejects a paired origin that has no stored Beacon key', () => {
    expect(
      decideHandshakePairing({
        storedPublicKey: undefined,
        requestPublicKey: NEW_KEY,
        hasSession: true
      })
    ).toBe('reject');
  });
});

describe('shouldDropHandshakeForOrigin', () => {
  it('drops further handshakes while a Reconnect prompt is pending for that origin', () => {
    const pendingReconnectOrigins = new Set([ORIGIN]);

    expect(shouldDropHandshakeForOrigin(ORIGIN, pendingReconnectOrigins)).toBe(true);
    expect(shouldDropHandshakeForOrigin('https://other.example', pendingReconnectOrigins)).toBe(false);
  });
});

describe('resolveHandshakePairing', () => {
  it('does not replace the stored key when Reconnect is cancelled', async () => {
    const savePublicKey = jest.fn(async () => undefined);
    const confirmReconnect = jest.fn(async () => false);

    await expect(
      resolveHandshakePairing({
        origin: ORIGIN,
        requestPublicKey: NEW_KEY,
        storedPublicKey: STORED_KEY,
        session,
        confirmReconnect,
        savePublicKey
      })
    ).resolves.toBe(false);

    expect(confirmReconnect).toHaveBeenCalledWith(session);
    expect(savePublicKey).not.toHaveBeenCalled();
  });

  it('replaces the stored key when Reconnect is confirmed', async () => {
    const savePublicKey = jest.fn(async () => undefined);
    const confirmReconnect = jest.fn(async () => true);

    await expect(
      resolveHandshakePairing({
        origin: ORIGIN,
        requestPublicKey: NEW_KEY,
        storedPublicKey: STORED_KEY,
        session,
        confirmReconnect,
        savePublicKey
      })
    ).resolves.toBe(true);

    expect(confirmReconnect).toHaveBeenCalledWith(session);
    expect(savePublicKey).toHaveBeenCalledWith(ORIGIN, NEW_KEY);
  });

  it('saves the key without prompting for a same-key handshake', async () => {
    const savePublicKey = jest.fn(async () => undefined);
    const confirmReconnect = jest.fn(async () => true);

    await expect(
      resolveHandshakePairing({
        origin: ORIGIN,
        requestPublicKey: STORED_KEY,
        storedPublicKey: STORED_KEY,
        session,
        confirmReconnect,
        savePublicKey
      })
    ).resolves.toBe(true);

    expect(confirmReconnect).not.toHaveBeenCalled();
    expect(savePublicKey).toHaveBeenCalledWith(ORIGIN, STORED_KEY);
  });
});
