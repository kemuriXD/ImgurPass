// The route figure: Imgur on the left, the page you're on at the right, and
// the way images get between them. Drawn with DOM calls, never parsed HTML.

const NS = 'http://www.w3.org/2000/svg';

export interface RouteCounts {
  duckduckgo: number;
  rimgo: number;
  /** Images no proxy could load: drawn struck out at the barrier. */
  failed?: number;
}

export type Route =
  /** Imgur is blocked: the road is closed and images come round by the proxies. */
  | { kind: 'detour'; counts?: RouteCounts }
  /** Imgur works: images take the road straight. */
  | { kind: 'direct' }
  /** ImgurPass is off or paused: nothing is changed. */
  | { kind: 'off'; label: string }
  /** The first check hasn't finished, or it couldn't decide. */
  | { kind: 'unknown'; label: string }
  /** The browser has taken away access ImgurPass needs: no way through. */
  | { kind: 'closed' }
  /** Blocked, but this site isn't allowed, so the detour stops short of it. */
  | { kind: 'fenced' };

export interface RouteEnds {
  from?: string;
  to: string;
  /** Names of the two waypoints, top then bottom. */
  via?: [string, string];
  /** Drawing width in CSS pixels, so labels stay the same size on wide pages. */
  width?: number;
}

const H = 128;
const Y = 64;
const X0 = 14;
const UP = 34;
const DOWN = 94;

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

function text(x: number, y: number, anchor: 'start' | 'middle' | 'end', cls: string, ...parts: [string, string?][]) {
  const t = el('text', { x, y, 'text-anchor': anchor, class: cls });
  for (const [value, partClass] of parts) {
    const span = el('tspan', partClass ? { class: partClass } : {});
    span.textContent = value;
    t.append(span);
  }
  return t;
}

// Each branch follows the road for a stretch, then swings out to its stop, so the
// end labels under the road stay clear of it.

/** Build the route figure for a state. Its accessible name is the summary a screen reader gets. */
export function routeFigure(route: Route, ends: RouteEnds, summary: string): SVGSVGElement {
  const W = ends.width ?? 328;
  const X1 = W - 14;
  const MID = W / 2;
  // Wider figures let the branches run along the road for longer.
  const lead = 34 + (W - 328) * 0.1;
  const branch = (y: number) =>
    `M${X0} ${Y}H${X0 + lead}C${X0 + lead + 50} ${Y} ${MID - 52} ${y} ${MID} ${y}S${X1 - lead - 50} ${Y} ${X1 - lead} ${Y}H${X1}`;
  const road = () => `M${X0} ${Y}H${X1}`;

  // A plain road needs only the strip around it; the detours need the full height.
  const tall = route.kind === 'detour' || route.kind === 'fenced';
  const viewBox = tall ? `0 0 ${W} ${H}` : `0 ${Y - 40} ${W} 76`;
  const svg = el('svg', { viewBox, class: `route is-${route.kind}`, role: 'img' });
  const title = el('title', {});
  title.textContent = summary;
  svg.append(title);

  const [upper, lower] = ends.via ?? ['DuckDuckGo', 'ImgurPass server or rimgo'];
  const count = (n: number | undefined) => (n === undefined ? '' : `  ${n}`);
  const waypoint = (y: number) => el('circle', { cx: MID, cy: y, r: 6, class: 'route-stop' });

  switch (route.kind) {
    case 'detour':
    case 'fenced': {
      svg.append(el('path', { d: road(), class: 'route-road' }));
      svg.append(el('path', { d: `M${MID} ${Y - 10}V${Y + 10}`, class: 'route-barrier' }));
      if (route.kind === 'fenced') {
        // The detour runs, but stops at a fence before this site.
        const fenceX = Math.round(W * 0.76);
        const clip = el('clipPath', { id: 'route-fenced' });
        clip.append(el('rect', { x: 0, y: 0, width: fenceX - 6, height: H }));
        svg.append(clip);
        svg.append(el('path', { d: branch(UP), class: 'route-path', 'clip-path': 'url(#route-fenced)' }));
        svg.append(el('path', { d: `M${fenceX} ${UP + 4}v24`, class: 'route-fence' }));
        svg.append(waypoint(UP));
        svg.append(text(MID, UP - 14, 'middle', 'route-label', [upper]));
        svg.append(text(X1 + 6, UP - 14, 'end', 'route-label route-warn', ['Not allowed here']));
      } else {
        svg.append(el('path', { d: branch(UP), class: 'route-path' }));
        svg.append(el('path', { d: branch(DOWN), class: 'route-path' }));
        svg.append(waypoint(UP), waypoint(DOWN));
        svg.append(text(MID, UP - 14, 'middle', 'route-label', [upper], [count(route.counts?.duckduckgo), 'route-count']));
        svg.append(text(MID, DOWN + 26, 'middle', 'route-label', [lower], [count(route.counts?.rimgo), 'route-count']));
        const failed = route.counts?.failed ?? 0;
        if (failed > 0) {
          svg.append(text(MID + 14, Y - 7, 'start', 'route-label route-error', [String(failed), 'route-struck'], [' failed']));
        }
      }
      break;
    }
    case 'direct':
      svg.append(el('path', { d: road(), class: 'route-direct' }));
      svg.append(text(MID, Y - 14, 'middle', 'route-label', ['Straight there, no proxy']));
      break;
    case 'off':
      svg.append(el('path', { d: road(), class: 'route-off' }));
      svg.append(text(MID, Y - 14, 'middle', 'route-label route-quiet', [route.label]));
      break;
    case 'unknown':
      svg.append(el('path', { d: road(), class: 'route-unknown' }));
      svg.append(text(MID, Y - 14, 'middle', 'route-label route-quiet', [route.label]));
      break;
    case 'closed':
      svg.append(el('path', { d: road(), class: 'route-road' }));
      svg.append(el('path', { d: `M${MID} ${Y - 10}V${Y + 10}`, class: 'route-barrier route-barrier-error' }));
      svg.append(text(MID, Y - 18, 'middle', 'route-label route-error', ['No way through']));
      break;
  }

  // The two ends: Imgur, and the page or browser.
  const closedStart = route.kind === 'detour' || route.kind === 'fenced' || route.kind === 'closed';
  svg.append(el('circle', { cx: X0, cy: Y, r: 7, class: closedStart ? 'route-end route-end-closed' : 'route-end' }));
  svg.append(el('circle', { cx: X1, cy: Y, r: 7, class: 'route-end route-end-here' }));
  svg.append(text(X0 - 6, Y + 24, 'start', 'route-end-label', [ends.from ?? 'Imgur']));
  // The lower branch rejoins the road under a long name, so long hosts lose their subdomains.
  const room = Math.floor((W / 2 - 50) / 6.8);
  svg.append(text(X1 + 6, Y + 24, 'end', 'route-end-label', [tall ? fitHost(ends.to, room) : ends.to]));
  return svg;
}

/** Shorten a host to fit: drop leading labels down to the last two, then cut with an ellipsis. */
export function fitHost(host: string, room: number): string {
  let parts = host.split('.');
  while (parts.join('.').length > room && parts.length > 2) parts = parts.slice(1);
  const short = parts.join('.');
  return short.length > room ? `${short.slice(0, Math.max(1, room - 1))}…` : short;
}

/** The width to draw a figure at inside a panel: its content width, between the popup's and max. */
export function figureWidth(panel: HTMLElement, max: number): number {
  const style = getComputedStyle(panel);
  const inner = panel.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  return Math.round(Math.max(300, Math.min(max, inner || max)));
}
