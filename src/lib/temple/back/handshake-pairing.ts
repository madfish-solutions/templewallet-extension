import type { TezosDAppSession } from 'app/storage/dapps';

type HandshakePairingDecision = 'accept' | 'reject' | 'reconnect';

export interface PendingHandshake {
  publicKey: string;
  count: number;
}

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
  if (!storedPublicKey) return hasSession ? 'reject' : 'accept';

  return storedPublicKey === requestPublicKey ? 'accept' : 'reconnect';
}

export function shouldDropHandshakeForOrigin(
  origin: string,
  requestPublicKey: string,
  pendingHandshakes: ReadonlyMap<string, PendingHandshake>
): boolean {
  const pending = pendingHandshakes.get(origin);

  return pending != null && pending.publicKey !== requestPublicKey;
}

export function retainPendingHandshake(
  origin: string,
  publicKey: string,
  pendingHandshakes: Map<string, PendingHandshake>
) {
  const pending = pendingHandshakes.get(origin);

  if (pending) {
    pending.count += 1;
    return;
  }

  pendingHandshakes.set(origin, { publicKey, count: 1 });
}

export function releasePendingHandshake(
  origin: string,
  publicKey: string,
  pendingHandshakes: Map<string, PendingHandshake>
) {
  const pending = pendingHandshakes.get(origin);
  if (!pending || pending.publicKey !== publicKey) return;

  if (pending.count <= 1) {
    pendingHandshakes.delete(origin);
    return;
  }

  pending.count -= 1;
}

interface ResolveHandshakePairingParams {
  origin: string;
  requestPublicKey: string;
  storedPublicKey: string | undefined;
  session: TezosDAppSession | undefined;
  confirmReconnect: (session?: TezosDAppSession) => Promise<boolean>;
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

  const confirmed = await confirmReconnect(session);
  if (!confirmed) return false;

  await savePublicKey(origin, requestPublicKey);
  return true;
}
