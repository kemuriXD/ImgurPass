import '@fontsource-variable/hanken-grotesk/wght.css';
import '@/assets/ui.css';
import './style.css';
import { browser, type Browser } from 'wxt/browser';
import { ALL_SITES, type PageStats, type PageStatsMessage, type StatusReply } from '@/lib/messages';
import { routeFigure, type Route } from '@/lib/route';
import { isPaused, siteHost, sitePattern } from '@/lib/sites';
import { getSettings, type Settings } from '@/lib/state';
import { describeStatus, formatWhen, type StatusText } from '@/lib/status-text';
import { $, ask, onExternalChange, renderStatus, updateSettings } from '@/lib/ui';

let tab: Browser.tabs.Tab | undefined;
let host: string | null = null;
let status: StatusReply | null = null;
let settings: Settings;

const show = (id: string, visible: boolean) => ($(id).hidden = !visible);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

async function pageStats(): Promise<PageStats | null> {
  if (tab?.id === undefined) return null;
  const msg: PageStatsMessage = { type: 'page-stats', imageVia: settings.imageSource };
  return (browser.tabs.sendMessage(tab.id, msg, { frameId: 0 }) as Promise<PageStats | undefined>)
    .then((r) => r ?? null)
    .catch(() => null);
}

/** What the screen reader hears for the route figure. */
function routeSummary(route: Route, to: string): string {
  switch (route.kind) {
    case 'detour': {
      if (!route.counts) return `Imgur is closed, so images come round through a proxy to ${to}.`;
      const { duckduckgo, rimgo, failed = 0 } = route.counts;
      const lost = failed > 0 ? ` ${failed} couldn't get through.` : '';
      return `Imgur is closed. ${plural(duckduckgo, 'image', 'images')} came through DuckDuckGo and ${rimgo} through the ImgurPass server or rimgo, to ${to}.${lost}`;
    }
    case 'direct':
      return `Images go straight from Imgur to ${to}, with no proxy.`;
    case 'fenced':
      return `Imgur is closed, and ${to} isn't allowed yet, so images embedded here aren't fixed.`;
    case 'closed':
      return 'There is no way through: ImgurPass is missing site access it needs.';
    default:
      return route.label;
  }
}

async function render() {
  [status, settings] = await Promise.all([ask({ type: 'get-status' }), getSettings()]);
  if (!status) {
    renderStatus($('status'), { tone: 'warn', title: 'ImgurPass is starting', body: 'Open this again in a moment.' });
    $('route').replaceChildren();
    return;
  }

  const missing = status.missingHosts.length > 0;
  const paused = isPaused(host, settings.pausedSites);
  const siteAllowed = !!host && (status.allSites || (await browser.permissions.contains({ origins: [sitePattern(host)] })));
  const limited = status.active && !!host && !siteAllowed && !missing;
  const siteRow = status.active && !!host && siteAllowed && !missing;
  const stats = siteRow && !paused ? await pageStats() : null;

  let text: StatusText = describeStatus({ ...settings, detection: status.detection, missingHosts: status.missingHosts });
  if (limited) {
    text = {
      tone: 'warn',
      title: "Images on this site can't be fixed yet",
      body: "Your browser only lets ImgurPass fix images on sites you've allowed. Direct i.imgur.com links still work.",
    };
  } else if (status.active && paused) {
    text = { tone: 'off', title: 'Paused on this site', body: 'Imgur images on this site are left as they are.' };
  }
  renderStatus($('status'), text, 'h1');

  let route: Route;
  if (missing) route = { kind: 'closed' };
  else if (!settings.enabled) route = { kind: 'off', label: 'Switched off' };
  else if (status.active && paused) route = { kind: 'off', label: 'Paused here' };
  else if (limited) route = { kind: 'fenced' };
  else if (status.active) route = { kind: 'detour', counts: stats ? { duckduckgo: stats.duckduckgo, rimgo: stats.rimgo, failed: stats.failed } : undefined };
  else if (status.detection.status === 'unblocked') route = { kind: 'direct' };
  else route = { kind: 'unknown', label: status.detection.checkedAt ? "Couldn't tell" : 'Checking…' };
  const to = host?.replace(/^www\./, '') ?? 'You';
  $('route').replaceChildren(routeFigure(route, { to }, routeSummary(route, to)));

  // A sentence under the figure only when it adds something the figure can't show.
  let note = '';
  if (stats && stats.duckduckgo + stats.rimgo + stats.failed === 0) note = 'No Imgur images on this page yet.';
  else if (stats && stats.failed > 0) note = `${plural(stats.failed, "image couldn't", "images couldn't")} load from any proxy.`;
  else if (route.kind === 'direct') note = 'ImgurPass checks again every few hours and when your browser starts. If Imgur gets blocked, it starts unblocking by itself.';
  $('note').textContent = note;
  $('note').classList.toggle('note-error', !!stats && stats.failed > 0);
  show('note', !!note);

  $<HTMLInputElement>('enabled').checked = settings.enabled;
  show('allow-required', missing);

  show('limited', limited);
  if (limited) $('grant-site').textContent = `Only on ${host}`;

  show('site-row', siteRow);
  if (siteRow) {
    $('site-host').textContent = host;
    $<HTMLInputElement>('site').checked = !paused;
  }

  // Allowed, but the page was loaded before: the fallback script isn't in it yet.
  show('reload-note', siteRow && !paused && !stats);

  show('proxy-row', settings.enabled && !missing && status.detection.status !== 'blocked');
  $<HTMLInputElement>('always').checked = settings.alwaysProxy;

  $('checked').textContent = status.detection.checkedAt ? `Checked ${formatWhen(status.detection.checkedAt)}` : 'Not checked yet';
}

async function init() {
  [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  host = siteHost(tab?.url);

  $('enabled').addEventListener('change', async (e) => {
    await updateSettings({ enabled: (e.target as HTMLInputElement).checked });
    await render();
  });
  $('always').addEventListener('change', async (e) => {
    await updateSettings({ alwaysProxy: (e.target as HTMLInputElement).checked });
    await render();
  });
  $('site').addEventListener('change', async (e) => {
    if (!host) return;
    const on = (e.target as HTMLInputElement).checked;
    const others = settings.pausedSites.filter((s) => s !== host);
    await updateSettings({ pausedSites: on ? others : [...others, host] });
    await render();
  });

  // permissions.request has to run straight from the click for the prompt to show.
  $('allow-required').addEventListener('click', () => {
    void browser.permissions.request({ origins: status?.missingHosts ?? [] }).then(render);
  });
  $('grant-all').addEventListener('click', () => {
    void browser.permissions.request(ALL_SITES).then(render);
  });
  $('grant-site').addEventListener('click', () => {
    if (host) void browser.permissions.request({ origins: [sitePattern(host)] }).then(render);
  });

  $('reload').addEventListener('click', () => {
    if (tab?.id !== undefined) void browser.tabs.reload(tab.id);
    window.close();
  });
  $('recheck').addEventListener('click', async () => {
    const button = $<HTMLButtonElement>('recheck');
    button.disabled = true;
    button.textContent = 'Checking…';
    await ask({ type: 'recheck' });
    button.disabled = false;
    button.textContent = 'Check now';
    await render();
  });
  $('settings').addEventListener('click', () => {
    void browser.runtime.openOptionsPage();
    window.close();
  });

  onExternalChange(() => void render());
  await render();
}

void init();
