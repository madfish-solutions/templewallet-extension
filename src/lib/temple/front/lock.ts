import { useEffect } from 'react';

import { noop, throttle } from 'lodash';

import { NEVER_AUTOLOCK_VALUE, SHOULD_BACKUP_MNEMONIC_STORAGE_KEY } from 'lib/constants';
import { getLockUpTimeout, useLockUpTimeout } from 'lib/lock-up';
import { fetchFromStorage } from 'lib/storage';
import { TempleMessageType } from 'lib/temple/types';
import { assertResponse, makeIntercomRequest } from 'temple/front/intercom-client';

const LAST_ACTIVITY_STORAGE_KEY = 'last-activity-timestamp';

const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'wheel',
  'focus',
  'blur',
  'visibilitychange'
];

export const recordActivity = (): void => localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, Date.now().toString());

const getTimeBeforeLock = (autoLockTime: number): number => {
  const now = Date.now();
  const lastActivityTimestamp = Number(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY)) || now;

  return lastActivityTimestamp + autoLockTime - now;
};

export async function requestLock(): Promise<void> {
  const res = await makeIntercomRequest({ type: TempleMessageType.LockRequest });
  assertResponse(res.type === TempleMessageType.LockResponse);
}

export async function getShouldBeLockedOnStartup(didMount: boolean) {
  if (!didMount && (await fetchFromStorage<boolean>(SHOULD_BACKUP_MNEMONIC_STORAGE_KEY).catch(() => false))) {
    return true;
  }

  return getTimeBeforeLock(await getLockUpTimeout()) <= 0;
}

export const useAutoLock = (unlocked: boolean): void => {
  const [autoLockTime] = useLockUpTimeout();

  useEffect(() => {
    if (!unlocked) return noop;

    let lockTimeout: ReturnType<typeof setTimeout> | undefined;

    const lockWhenTimeIsOver = () => {
      const timeBeforeLock = getTimeBeforeLock(autoLockTime);

      if (timeBeforeLock <= 0) void requestLock();
      else if (autoLockTime !== NEVER_AUTOLOCK_VALUE) lockTimeout = setTimeout(lockWhenTimeIsOver, timeBeforeLock);
    };

    const onActivity = throttle(() => {
      if (getTimeBeforeLock(autoLockTime) <= 0) void requestLock();
      else recordActivity();
    }, 1000);

    if (getTimeBeforeLock(autoLockTime) > 0) recordActivity();
    lockWhenTimeIsOver();
    ACTIVITY_EVENTS.forEach(eventName => window.addEventListener(eventName, onActivity, true));

    return () => {
      ACTIVITY_EVENTS.forEach(eventName => window.removeEventListener(eventName, onActivity, true));
      onActivity.cancel();
      clearTimeout(lockTimeout);
    };
  }, [autoLockTime, unlocked]);
};
