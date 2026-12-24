import { useEffect } from 'react';

import { noop } from 'lodash';
import browser from 'webextension-polyfill';

import { getOutOfTabWindowPortName } from 'lib/utils/out-of-tab-window';

import { useAppEnv } from './env';
import { useThisWindowLocation } from './hooks/use-this-window-location';

export const RegisterOpenedWindow = () => {
  const { popup, sidebar } = useAppEnv();
  const { data: thisWindowLocation } = useThisWindowLocation();
  const thisWindowId = thisWindowLocation?.windowId ?? null;

  useEffect(() => {
    if (!(sidebar || popup) || thisWindowId === null) return noop;

    let port: browser.Runtime.Port;

    const connect = () => {
      port = browser.runtime.connect({
        name: getOutOfTabWindowPortName(thisWindowId, sidebar ? 'sidebar' : 'popup')
      });
      port.onDisconnect.addListener(connect);
    };

    connect();

    const pingInterval = setInterval(() => port.postMessage('ping'), 1000);

    return () => {
      clearInterval(pingInterval);
      port.disconnect();
    };
  }, [popup, sidebar, thisWindowId]);

  return null;
};
