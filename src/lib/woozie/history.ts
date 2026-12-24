import { useLayoutEffect } from 'react';

import useForceUpdate from 'use-force-update';

import { HOME_PAGE_PATH, USE_LOCATION_HASH_AS_URL } from './config';

export enum HistoryAction {
  Pop = 'popstate',
  Push = 'pushstate',
  Replace = 'replacestate'
}

export interface PatchedHistory extends History {
  lastAction: HistoryAction;
  position: number;
}

declare global {
  interface Window {
    navigation?: { canGoBack: boolean; back: EmptyFn };
  }
}

type HistoryListener = () => void;

const listeners = new Set<HistoryListener>();

function listen(listener: HistoryListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useHistory() {
  const forceUpdate = useForceUpdate();
  useLayoutEffect(() => listen(forceUpdate), [forceUpdate]);
}

export function changeState(action: HistoryAction.Push | HistoryAction.Replace, state: any, url: string) {
  const title = ''; // Deprecated stuff

  if (USE_LOCATION_HASH_AS_URL) {
    const { pathname, search } = window.location;
    url = createUrl(pathname, search, url);
  }

  switch (action) {
    case HistoryAction.Push:
      window.history.pushState(state, title, url);
      break;

    case HistoryAction.Replace:
      window.history.replaceState(state, title, url);
      break;
  }
}

export function goBack() {
  if (window.navigation?.canGoBack) {
    window.navigation.back();
  } else {
    window.history.back();
  }
}

export function createUrl(pathname: string = HOME_PAGE_PATH, search: string = '', hash: string = ''): string {
  if (search && !search.startsWith('?')) {
    search = `?${search}`;
  }
  if (hash && !hash.startsWith('#')) {
    hash = `#${hash}`;
  }
  return `${pathname}${search}${hash}`;
}

export function resetHistoryPosition() {
  (window.history as PatchedHistory).position = 0;
  notifyListeners();
}

patchMethod('pushState', HistoryAction.Push);
patchMethod('replaceState', HistoryAction.Replace);

window.addEventListener(HistoryAction.Pop, handlePopstate);
window.addEventListener(HistoryAction.Push, handlePushstate);
window.addEventListener(HistoryAction.Replace, handleReplacestate);

function handlePopstate() {
  patchHistory(HistoryAction.Pop);
  notifyListeners();
}
function handlePushstate() {
  patchHistory(HistoryAction.Push);
  notifyListeners();
}
function handleReplacestate() {
  patchHistory(HistoryAction.Replace);
  notifyListeners();
}

function patchHistory(action: HistoryAction) {
  const patchedHistory = window.history as PatchedHistory;
  const popAction = action === HistoryAction.Pop ? -1 : 0;
  const position = (patchedHistory.position ?? 0) + (action === HistoryAction.Push ? 1 : popAction);

  Object.assign(patchedHistory, {
    lastAction: action,
    position
  });
}

function notifyListeners() {
  listeners.forEach(listener => listener());
}

function patchMethod(method: string, eventType: HistoryAction) {
  const history = window.history as any;
  const original = history[method];

  history[method] = function (state: any) {
    const result = original.apply(this, arguments);

    const event = new CustomEvent(eventType);
    (event as any).state = state;
    window.dispatchEvent(event);

    return result;
  };
}
