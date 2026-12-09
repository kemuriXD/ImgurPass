// Small DOM helpers shared by the popup, settings and welcome pages.
import { browser } from 'wxt/browser';
import type { BackgroundMessage, StatusReply } from './messages';
import { getSettings, settingsItem, type Settings } from './state';
import type { StatusText, Tone } from './status-text';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Child = Node | string | null | undefined | false;

/** Create an element with text content and children. Never parses HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string>> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) if (child) node.append(child);
  return node;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// Map marks for each status: a waypoint for working, a closed bar for errors.
const MARKS: Record<Tone, [string, Record<string, string>][]> = {
  active: [['circle', { cx: '8', cy: '8', r: '5', fill: '#fff', stroke: 'currentColor', 'stroke-width': '3' }]],
  good: [['circle', { cx: '8', cy: '8', r: '6.5', fill: 'currentColor' }]],
  warn: [['path', { d: 'M8 1.5l7 12.5H1z', fill: 'currentColor' }], ['path', { d: 'M8 6.5v3.5', stroke: '#fff', 'stroke-width': '1.8', 'stroke-linecap': 'round' }]],
  error: [['circle', { cx: '8', cy: '8', r: '7', fill: 'currentColor' }], ['path', { d: 'M4.5 8h7', stroke: '#fff', 'stroke-width': '2.4', 'stroke-linecap': 'round' }]],
  off: [['circle', { cx: '8', cy: '8', r: '5.5', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-dasharray': '2 2.3' }]],
};

/** A 16px map mark for a status tone, in the current text colour. */
export function toneMark(tone: Tone): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ width: '16', height: '16', viewBox: '0 0 16 16', 'aria-hidden': 'true', class: 'status-mark' }))
    svg.setAttribute(k, v);
  for (const [tag, attrs] of MARKS[tone]) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.append(node);
  }
  return svg;
}

/** Fill a .status element with a mark, a title and a body. */
export function renderStatus(container: HTMLElement, { tone, title, body }: StatusText, headingLevel: 'h1' | 'h2' | 'div' = 'div') {
  container.dataset.tone = tone;
  container.replaceChildren(
    toneMark(tone),
    h('div', { class: 'status-text' }, h(headingLevel, { class: 'status-title', text: title }), body && h('p', { class: 'status-body', text: body })),
  );
}

export const ask = <T = StatusReply>(msg: BackgroundMessage) =>
  (browser.runtime.sendMessage(msg) as Promise<T | null>).catch(() => null);

export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await settingsItem.setValue(next);
  return next;
}

/** "*://*.imgur.com/*" -> "imgur.com", for showing host permissions to people. */
export function hostLabel(pattern: string): string {
  return pattern.replace(/^[^:]+:\/\//, '').replace(/^\*\./, '').replace(/\/.*$/, '');
}

/** Run fn whenever site access or the stored state might have changed. */
export function onExternalChange(fn: () => void) {
  // Health checks write to storage many times in a row: render once.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(fn, 150);
  };
  browser.permissions.onAdded.addListener(later);
  browser.permissions.onRemoved.addListener(later);
  browser.storage.onChanged.addListener(later);
  window.addEventListener('focus', later);
}
