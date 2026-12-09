import React from 'react';

import { createRoot, type Root } from 'react-dom/client';

import { el } from 'lib/el';

import type { DetectedRef, TagData } from '../engine/types';
import { findPostText, parseStatusId, USER_NAME } from '../x-dom/selectors';

import { Pill } from './Pill';
import { PILL_STYLES } from './pill-styles';

const HOST_MARKER_ATTR = 'data-tw-web-widget-pill';
const ROW_MARKER_ATTR = 'data-tw-web-widgets-row';

export interface MountedPill {
  root: Root;
  host: HTMLDivElement;
}

const ensurePillsRow = (post: HTMLElement, text: HTMLElement): HTMLElement => {
  const existing = post.querySelector<HTMLElement>(`[${ROW_MARKER_ATTR}]`);
  if (existing) return existing;

  const row = el('div');
  row.setAttribute(ROW_MARKER_ATTR, 'true');
  row.style.display = 'flex';
  row.style.flexWrap = 'wrap';
  row.style.gap = '6px';
  row.style.margin = '4px 0';

  const userName = post.querySelector(USER_NAME);
  if (userName) {
    userName.after(row);
  } else {
    text.before(row);
  }

  return row;
};

export const mountPill = (ref: DetectedRef, tagData: TagData): MountedPill | null => {
  const post = ref.postEl;

  if (!post.isConnected) return null;

  const text = findPostText(post);
  if (!text) return null;

  if (ref.statusId && parseStatusId(post) !== ref.statusId) return null;

  const row = ensurePillsRow(post, text);

  const host = el('div');
  host.setAttribute(HOST_MARKER_ATTR, 'true');
  host.style.display = 'inline-flex';

  const shadowRoot = host.attachShadow({ mode: 'open' });
  const style = el('style');
  style.textContent = PILL_STYLES;
  shadowRoot.appendChild(style);

  const mountPoint = el('span');
  shadowRoot.appendChild(mountPoint);

  row.appendChild(host);

  const root = createRoot(mountPoint);
  root.render(<Pill tagData={tagData} />);

  return { root, host };
};
