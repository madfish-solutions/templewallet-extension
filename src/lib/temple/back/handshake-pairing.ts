import type { TezosDAppSession } from 'app/storage/dapps';

type HandshakePairingDecision = 'accept' | 'reject' | 'reconnect';

interface DecideHandshakePairingParams {
  storedPublicKey: string | undefined;
  requestPublicKey: string;
  hasSession: boolean;
}

export function decideHandshakePairing({
  storedPublicKey,
  requestPublicKey,
  hasSession
}: DecideHandshakePairingParams): HandshakePairingDecision {
  if (hasSession) {
    if (!storedPublicKey) return 'reject';

    return storedPublicKey === requestPublicKey ? 'accept' : 'reconnect';
  }

  // New / unpaired origins keep the silent first-handshake path. Connect stays a separate step.
  return 'accept';
}

export function shouldDropHandshakeForOrigin(origin: string, pendingReconnectOrigins: ReadonlySet<string>): boolean {
  return pendingReconnectOrigins.has(origin);
}

interface ResolveHandshakePairingParams {
  origin: string;
  requestPublicKey: string;
  storedPublicKey: string | undefined;
  session: TezosDAppSession | undefined;
  confirmReconnect: (session: TezosDAppSession) => Promise<boolean>;
  savePublicKey: (origin: string, publicKey: string) => Promise<void>;
}

export async function resolveHandshakePairing({
  origin,
  requestPublicKey,
  storedPublicKey,
  session,
  confirmReconnect,
  savePublicKey
}: ResolveHandshakePairingParams): Promise<boolean> {
  const decision = decideHandshakePairing({
    storedPublicKey,
    requestPublicKey,
    hasSession: Boolean(session)
  });

  if (decision === 'reject') return false;

  if (decision === 'accept') {
    await savePublicKey(origin, requestPublicKey);
    return true;
  }

  if (!session) return false;

  const confirmed = await confirmReconnect(session);
  if (!confirmed) return false;

  await savePublicKey(origin, requestPublicKey);
  return true;
}
