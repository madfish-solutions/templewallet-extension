import type { TezosDAppSession } from 'app/storage/dapps';

import {
  decideHandshakePairing,
  releasePendingHandshake,
  resolveHandshakePairing,
  retainPendingHandshake,
  shouldDropHandshakeForOrigin,
  type PendingHandshake
} from './handshake-pairing';

const ORIGIN = 'https://paired.example';
const STORED_KEY = 'stored-beacon-key';
const NEW_KEY = 'new-beacon-key';
const OTHER_KEY = 'other-beacon-key';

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

  it('asks to reconnect when a stored key changes before a session exists', () => {
    expect(
      decideHandshakePairing({
        storedPublicKey: STORED_KEY,
        requestPublicKey: NEW_KEY,
        hasSession: false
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
  it('drops a handshake with another key while one is already pending for that origin', () => {
    const pendingHandshakes = new Map<string, PendingHandshake>([[ORIGIN, { publicKey: NEW_KEY, count: 1 }]]);

    expect(shouldDropHandshakeForOrigin(ORIGIN, OTHER_KEY, pendingHandshakes)).toBe(true);
    expect(shouldDropHandshakeForOrigin(ORIGIN, NEW_KEY, pendingHandshakes)).toBe(false);
    expect(shouldDropHandshakeForOrigin('https://other.example', OTHER_KEY, pendingHandshakes)).toBe(false);
  });

  it('keeps the pending key until every same-key handshake finishes', () => {
    const pendingHandshakes = new Map<string, PendingHandshake>();

    retainPendingHandshake(ORIGIN, NEW_KEY, pendingHandshakes);
    retainPendingHandshake(ORIGIN, NEW_KEY, pendingHandshakes);
    releasePendingHandshake(ORIGIN, NEW_KEY, pendingHandshakes);

    expect(shouldDropHandshakeForOrigin(ORIGIN, OTHER_KEY, pendingHandshakes)).toBe(true);

    releasePendingHandshake(ORIGIN, NEW_KEY, pendingHandshakes);

    expect(shouldDropHandshakeForOrigin(ORIGIN, OTHER_KEY, pendingHandshakes)).toBe(false);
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

  it('prompts and replaces the key when there is no session yet', async () => {
    const savePublicKey = jest.fn(async () => undefined);
    const confirmReconnect = jest.fn(async () => true);

    await expect(
      resolveHandshakePairing({
        origin: ORIGIN,
        requestPublicKey: NEW_KEY,
        storedPublicKey: STORED_KEY,
        session: undefined,
        confirmReconnect,
        savePublicKey
      })
    ).resolves.toBe(true);

    expect(confirmReconnect).toHaveBeenCalledWith(undefined);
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
