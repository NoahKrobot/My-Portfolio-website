// =====================================================
//  Spaceship HUD (heads-up display)
//  Drawn on its own canvas: above the space background,
//  below the page content, so it never covers your text.
//  Press H to hide / show it.
//  Uses values from script.js (cam, bank, hovered...)
//  and planets.js (projectPlanets).
// =====================================================

// Same look as the page: thin, quiet white lines, with orange only for accents
const HUD_COLOR = 'rgba(255, 154, 61, 0.85)';   // orange accents (markers, fills)
const HUD_LINE = 'rgba(255, 255, 255, 0.18)';   // hairlines
const HUD_FAINT = 'rgba(255, 255, 255, 0.08)';  // the faintest lines (inner frame, minor ticks)
const HUD_BRIGHT = '#ffd08a';                    // highlights
const HUD_PX = 1;                 // line thickness in screen pixels
const TAPE_SPAN = 1.25;           // screens of flying shown each side of the ship on the waypoint tape

const hud = document.getElementById('hud');
let hctx = hud.getContext('2d');   // (the big map borrows the drawing code by swapping this)
let hudVisible = true;
let hudStart = null;
let hudDrawn = false;   // false = must redraw on the next frame, even an idle one
let lockTarget = null;
let lockStart = 0;

// ---------- Cockpit console (bottom centre, index.html) ----------
// Guide · Map · Pause · HUD, each also on a key: G, M, P, H.

const hudBtn = document.getElementById('toggle-hud');

function setHudVisible(visible) {
  hudVisible = visible;
  hud.hidden = !visible;
  hudDrawn = false;   // redraw straight away when it comes back
  if (hudBtn) {
    hudBtn.setAttribute('aria-pressed', String(!visible));   // "on" = hidden, shown with its light
    hudBtn.title = visible ? 'Hide the HUD (H)' : 'Show the HUD (H)';
  }
}
hudBtn?.addEventListener('click', () => setHudVisible(!hudVisible));

// The keys. Not while typing or with Ctrl/Cmd/Alt held. A key also closes what it
// opened (G the journal, M the map) when that's the window on top; any other key
// does nothing while a window is open (it would act on the page behind it).
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  const key = e.key.toLowerCase();
  const open = [...document.querySelectorAll('dialog[open]')];
  if (open.length) {
    const top = open[open.length - 1];
    if (key === 'g' && top === journal) journal.close();                 // journal.js
    else if (key === 'm' && top === mapDialog) mapDialog.close();
    return;
  }
  switch (key) {
    case 'g': openJournal('instructions'); break;            // journal.js
    case 'm': openMap(); break;                              // below
    case 'p': setReduceMotion(!reduceMotion); break;         // script.js
    case 'h': setHudVisible(!hudVisible); break;
  }
});

// Where the console's right edge is, so the star chart stays clear of it
// (measured when the layout can change, not every frame)
const consoleEl = document.querySelector('.console');
let consoleRight = 0;
function measureConsole() {
  consoleRight = consoleEl ? consoleEl.getBoundingClientRect().right : 0;
}
window.addEventListener('resize', measureConsole);
window.addEventListener('load', measureConsole);
document.fonts?.ready.then(measureConsole);
measureConsole();

// ---------- Pixel drawing helpers ----------

const snap = v => Math.round(v / HUD_PX) * HUD_PX;

function hline(x0, x1, y, color) {
  hctx.fillStyle = color;
  hctx.fillRect(snap(Math.min(x0, x1)), snap(y), snap(Math.abs(x1 - x0)) + HUD_PX, HUD_PX);
}

function vline(x, y0, y1, color) {
  hctx.fillStyle = color;
  hctx.fillRect(snap(x), snap(Math.min(y0, y1)), HUD_PX, snap(Math.abs(y1 - y0)) + HUD_PX);
}

// ---------- Flat panel helpers ----------
// The HUD sits right next to the page's buttons, so it uses the page's look
// instead of pixel art: dark rounded panels with a hairline border, and
// IBM Plex text (see styles.css).
const UI_TEXT = '#eef1f6';
const UI_MUTED = '#8f98aa';

function uiText(str, x, y, color, align = 'left', size = 11, font = 'IBM Plex Mono', weight = 500) {
  hctx.font = `${weight} ${size}px "${font}", monospace`;
  hctx.letterSpacing = font === 'IBM Plex Mono' ? '0.08em' : '0px';
  hctx.textAlign = align;
  hctx.textBaseline = 'top';
  hctx.fillStyle = color;
  hctx.fillText(str, Math.round(x), Math.round(y));
  hctx.letterSpacing = '0px';
}

function panel(x, y, pw, ph) {
  hctx.beginPath();
  hctx.roundRect(x + 0.5, y + 0.5, pw - 1, ph - 1, 8);
  hctx.fillStyle = 'rgba(14, 20, 34, 0.9)';
  hctx.fill();
  hctx.lineWidth = 1;
  hctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  hctx.stroke();
}

function chartDot(x, y, r, color) {
  hctx.beginPath();
  hctx.arc(x, y, r, 0, Math.PI * 2);
  hctx.fillStyle = color;
  hctx.fill();
}

// Four L-shaped brackets around a point (used for the frame and target lock)
// lenY (optional): length of the vertical arms, if different from the horizontal ones
function brackets(cx, cy, halfW, halfH, len, color, lenY = len) {
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const x = cx + sx * halfW, y = cy + sy * halfH;
      hline(x, x - sx * len, y, color);
      vline(x, y, y - sy * lenY, color);
    }
  }
}

// ---------- HUD parts ----------

function drawFrame(W, H) {
  const inset = 18, len = 24;
  brackets(W / 2, H / 2, W / 2 - inset, H / 2 - inset, len, HUD_LINE);
}

// Inner frame: a second, fainter set of corner brackets inside the outer one,
// with tick marks halfway along each side
function drawInnerFrame(W, H) {
  const left = snap(Math.max(90, W * 0.12)), right = snap(W - Math.max(90, W * 0.12));
  const top = 100, bottom = snap(H - 50 - Math.min(270, H * 0.32));   // clear of the waypoint tape, system name and star chart
  if (bottom - top < 160) return;           // screen too short for it
  if (W < 700) return;                      // phones: the name and planets need the room
  const cx = (left + right) / 2, cy = snap((top + bottom) / 2);

  // long corner arms: each one reaches a quarter of the way along its side
  brackets(cx, cy, (right - left) / 2, (bottom - top) / 2, (right - left) * 0.25, HUD_FAINT, (bottom - top) * 0.25);

  // tick marks halfway along each side
  vline(cx, top, top + 6, HUD_LINE);
  vline(cx, bottom - 6, bottom, HUD_LINE);
  hline(left, left + 6, cy, HUD_LINE);
  hline(right - 6, right, cy, HUD_LINE);

  // keep the frame lines out from behind your name and featured work
  // (keepOut is the name column's screen area, measured in script.js)
  if (keepOut) {
    hctx.clearRect(keepOut.left, keepOut.top, keepOut.right - keepOut.left, keepOut.bottom - keepOut.top);
  }
  // ...and from behind the star chart and the scan panel above it (chartBox is from the last frame)
  if (chartBox) {
    hctx.clearRect(chartBox.x0 - 8, chartBox.y0 - 92, chartBox.boxW + 16, chartBox.boxH + 100);
  }
}

// =====================================================
//  Waypoint tape (top centre): the route ahead and behind, like the objective
//  markers on a game compass. Each place you can fly to (Home, each solar
//  system, Contact) is a diamond in its own colour, sliding past as you fly.
//  Click a marker to fly there.
// =====================================================

let tapeHits = [];   // clickable markers on screen: { x0, x1, y0, y1, wp }

function waypoints() {
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const maxCam = camAt(maxScroll);
  const list = [{ label: 'HOME', cam: 0, color: UI_TEXT }];
  for (const s of solarSystems) {                                   // planets.js
    if (s.anchor === undefined || !s.theme) continue;
    list.push({ label: s.name.replace(/ SYSTEM$/, ''), cam: s.anchor, color: s.theme.accent, sys: s });
  }
  if (contactCam > 0) list.push({ label: 'CONTACT', cam: contactCam, color: COLORS.bluePlanet[4], link: contactLink });
  for (const wp of list) wp.cam = clamp(wp.cam, 0, maxCam);       // can't fly past the end of the page
  return list.sort((a, b) => a.cam - b.cam);
}

function diamond(x, y, r, color, glow) {
  hctx.beginPath();
  hctx.moveTo(x, y - r);
  hctx.lineTo(x + r, y);
  hctx.lineTo(x, y + r);
  hctx.lineTo(x - r, y);
  hctx.closePath();
  hctx.fillStyle = color;
  if (glow) { hctx.shadowColor = color; hctx.shadowBlur = 8; }
  hctx.fill();
  hctx.shadowBlur = 0;
}

function tapeHitAt(x, y) {
  return tapeHits.find(h => x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) || null;
}

function drawWaypointTape(W) {
  const hover = tapeHitAt(pointer.x, pointer.y);   // checked against last frame's markers
  tapeHits = [];
  const narrow = W < 700;
  const half = snap(Math.min(280, W * (narrow ? 0.42 : 0.25)));
  const cx = snap(W / 2), y = 24;          // y = the tape's line
  const span = w * TAPE_SPAN;              // camera distance shown each side of centre
  const ppc = half / span;                 // screen pixels per unit of camera distance
  const before = hctx.globalAlpha;
  const here = currentSystem();            // planets.js

  // the line, fading out towards both ends
  const g = hctx.createLinearGradient(cx - half, 0, cx + half, 0);
  g.addColorStop(0, 'rgba(255, 255, 255, 0)');
  g.addColorStop(0.2, HUD_LINE);
  g.addColorStop(0.8, HUD_LINE);
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  hctx.fillStyle = g;
  hctx.fillRect(cx - half, y, half * 2, HUD_PX);

  // small ticks every quarter screen, sliding past so you can feel the speed
  const step = w * 0.25;
  for (let c = Math.ceil((cam - span) / step) * step; c <= cam + span; c += step) {
    hctx.globalAlpha = before * (1 - Math.abs(c - cam) / span);
    vline(cx + (c - cam) * ppc, y - 3, y, HUD_LINE);
  }
  hctx.globalAlpha = before;

  // where you are: a small orange triangle pointing down at the line
  hctx.beginPath();
  hctx.moveTo(cx - 5, y - 10);
  hctx.lineTo(cx + 5, y - 10);
  hctx.lineTo(cx, y - 4);
  hctx.closePath();
  hctx.fillStyle = HUD_COLOR;
  hctx.fill();

  // the markers on the tape (places further away than the tape shows are left off)
  let labelRight = -Infinity;              // right edge of the last label, so labels never overlap
  hctx.font = '500 10px "IBM Plex Mono", monospace';
  for (const wp of waypoints()) {
    const off = wp.cam - cam;
    if (Math.abs(off) > span) continue;
    const x = cx + off * ppc;
    const active = Math.abs(off) < w * 0.12;          // you're there
    const lit = active || hover?.wp === wp;
    hctx.globalAlpha = before * (0.35 + 0.65 * (1 - clamp((Math.abs(off) / span - 0.6) / 0.4)));
    diamond(x, y + 0.5, active ? 5 : 4, wp.color, lit);

    // name under the marker (not for the system you're in: the big readout shows it)
    const lw = hctx.measureText(wp.label).width + wp.label.length * 0.8;
    const showLabel = !(wp.sys && wp.sys === here) && x - lw / 2 > labelRight + 8;
    if (showLabel) {
      uiText(wp.label, x, y + 10, lit ? wp.color : UI_MUTED, 'center', 10);
      labelRight = x + lw / 2;
    }
    tapeHits.push({ x0: x - Math.max(12, lw / 2), x1: x + Math.max(12, lw / 2), y0: y - 12, y1: y + 24, wp });
  }
  hctx.globalAlpha = before;
}

// Click a marker on the tape: fly there (a hyperspace jump if it's far, script.js)
window.addEventListener('click', e => {
  if (!hudVisible || !isBackground(e.target)) return;
  const hit = tapeHitAt(e.clientX, e.clientY);
  if (!hit) return;
  e.stopPropagation();
  if (warp) return;
  const top = (hit.wp.cam / (w * TURN_PER_SCREEN)) * window.innerHeight;
  startWarp(top, hit.wp.link || null);
}, true);
// =====================================================
//  Star chart (bottom-right): a map of the whole trip in the same style as
//  Featured work on the first screen: no box, dashed lines joining the planets
//  in flying order, a soft halo and thin cross behind each one, and a leader
//  tick out to a name and tag. Each solar system's sun is a little star.
//  Your ship flies along the track through the middle: solid orange behind it,
//  dashed ahead. Only the planet nearest the ship (or under the mouse) gets a
//  label, so they never pile up. Click anywhere on it to fly there.
// =====================================================

let mapLabelHits = [];   // where the big map's names were drawn: { o, box: [l, t, r, b] }
let chartBox = null;     // where the chart is on screen (null = hidden)
let chartHover = null;   // the planet under the mouse, if any
let shipFacing = 1;      // which way the ship arrow points: 1 = right, -1 = left

// "3 PROJECTS": what a solar system holds (its planets from planets.js).
// Used by the system readout and both maps.
function systemContents(sys) {
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 'S'}`;
  const projects = projectPlanets.filter(p => p.system === sys.el).length;
  return projects ? plural(projects, 'PROJECT') : '';
}

// Everything on the chart. "u" is the position along the route (the camera
// position that puts it in the middle of the screen, plus half a screen),
// "v" is how high it sits on screen (0 = top, 1 = bottom).
function chartObjects() {
  const along = (X, p) => (X - w / 2) / p + w / 2;
  const spots = shortcutSpots();   // script.js
  const sunSpot = isNarrow() ? SUN_SPOT.narrow : SUN_SPOT.wide;
  return [
    { link: goldLink, u: along(w * spots.gold[0], PARALLAX.planets), v: spots.gold[1],
      sprite: goldPlanet, radius: goldPlanet.radius, color: COLORS.goldPlanet[4], tag: 'Work history' },
    // the gold planet's moon, where it is in its orbit right now (script.js)
    { link: educationLink, u: along(w * spots.gold[0] + (moon.ox || 0), PARALLAX.planets),
      v: spots.gold[1] + (moon.oy || 0) / h,
      sprite: moon, radius: moon.radius, color: COLORS.silverMoon[3], tag: 'Degree & Erasmus+' },
    { link: ringedLink, u: along(w * spots.ringed[0], PARALLAX.planets), v: spots.ringed[1],
      sprite: ringedPlanet, radius: R, color: COLORS.orangePlanet[4], tag: 'All projects' },
    { link: aboutLink, u: along(w * spots.about[0], PARALLAX.aboutPlanet), v: 0.9,   // its centre is at the bottom edge
      sprite: aboutPlanet, radius: aboutPlanet.radius, color: COLORS.bluePlanet[4], tag: 'Who I am' },
    { link: contactLink, u: along(w * spots.giant[0] + contactCam, PARALLAX.planets), v: spots.giant[1],
      sprite: giantPlanet, radius: giantPlanet.radius, color: COLORS.bluePlanet[4], tag: 'Get in touch' },
    ...projectPlanets.map(p => ({
      link: p.clickable,
      u: along(w * planetSlot(p)[0] + p.anchor, PARALLAX.planets),
      v: planetSlot(p)[1],
      sprite: p, radius: p.type.radius,
      color: starColor(p.type),                                         // planets.js, same as Featured work
      tag: p.article.dataset.featured || solarSystems.find(s => s.el === p.system)?.name || '',
      featured: p.article.dataset.featured || '',
      sys: solarSystems.find(s => s.el === p.system) || null,
    })),
    ...solarSystems.filter(s => s.theme && s.anchor !== undefined).map(s => ({
      sun: true, name: s.name, sys: s, sunSprite: s.sun,
      u: along(w * sunSpot[0] + s.anchor, PARALLAX.suns), v: sunSpot[1],
      color: s.theme.accent || HUD_BRIGHT,
    })),
  ].filter(o => Number.isFinite(o.u));
}

// The whole route, from the start of the page to the end
function chartRange() {
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  return camAt(Math.max(0, maxScroll)) + w;
}

// The same pieces as the Featured work constellation (styles.css .cstar-*)
const CHART_LINE = 'rgba(255, 255, 255, 0.24)';   // dashed lines between planets
const CHART_TICK = 'rgba(255, 255, 255, 0.32)';   // leader ticks
const CHART_SHADOW = 'rgba(2, 4, 10, 0.95)';      // keeps text readable over bright space

// Soft halo and a thin cross in the planet's colour, behind it (like a star)
function chartGlow(x, y, color, r) {
  const g = hctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
  g.addColorStop(0, color + '4d');
  g.addColorStop(1, color + '00');
  hctx.fillStyle = g;
  hctx.beginPath();
  hctx.arc(x, y, r * 2.2, 0, Math.PI * 2);
  hctx.fill();
  const arm = Math.round(r * 1.9);
  const before = hctx.globalAlpha;
  hctx.globalAlpha = before * 0.75;
  hctx.fillStyle = color;
  hctx.fillRect(Math.round(x) - arm, Math.round(y), arm * 2 + 1, 1);
  hctx.fillRect(Math.round(x), Math.round(y) - arm, 1, arm * 2 + 1);
  hctx.globalAlpha = before;
}

// A sun: exactly a Featured work star, a bit smaller (halo, cross, bright dot)
function chartStar(x, y, color, k = 0.6) {
  chartGlow(x, y, color, 7 * k);
  chartDot(Math.round(x) + 0.5, Math.round(y) + 0.5, 3 * k, color);
}

// A planet's sprite, shrunk so its planet (not its moons or rings) is r pixels wide
// crisp: blocky pixel art (the big map), instead of smoothed down (the small HUD chart)
function chartSprite(o, r, crisp = false) {
  const k = r / o.radius;
  const size = o.sprite.canvas.width * k;
  hctx.imageSmoothingEnabled = !crisp;
  hctx.imageSmoothingQuality = 'high';
  const x = o.x - o.sprite.c * k, y = o.y - o.sprite.c * k;
  hctx.drawImage(o.sprite.canvas, crisp ? Math.round(x) : x, crisp ? Math.round(y) : y, size, size);
  hctx.imageSmoothingEnabled = true;
}

// Text with a dark shadow, like the Featured work labels (doubled: there's no background)
function chartText(str, x, y, color, align, size, font, weight, spacing) {
  hctx.shadowColor = CHART_SHADOW;
  hctx.shadowBlur = 8;
  hctx.shadowOffsetY = 1;
  hctx.font = `${weight} ${size}px "${font}", monospace`;
  hctx.letterSpacing = spacing;
  hctx.textAlign = align;
  hctx.textBaseline = 'middle';
  hctx.fillStyle = color;
  hctx.fillText(str, Math.round(x), Math.round(y));
  hctx.shadowBlur = 3;                       // a second, tighter shadow right around the letters
  hctx.fillText(str, Math.round(x), Math.round(y));
  hctx.letterSpacing = '0px';
  hctx.shadowBlur = 0;
  hctx.shadowOffsetY = 0;
}

// Leader tick + name + tag, like a Featured work star. It tries the four
// diagonals and takes the one that covers the fewest other planets (and stays
// on screen), preferring up-right like the first Featured work star.
// taken (optional): boxes of labels already drawn, to keep clear of; this one's is added.
// tag: the small line under the name (default: the object's own tag; '' for none)
function chartLabel(o, lit, objects, minX, maxX, taken = null, tag = o.tag) {
  hctx.font = '600 14px "IBM Plex Sans", sans-serif';
  const nameW = hctx.measureText(o.link.label).width;
  hctx.font = '400 10px "IBM Plex Mono", monospace';
  hctx.letterSpacing = '0.12em';
  const tagW = tag ? hctx.measureText(tag.toUpperCase()).width : 0;
  hctx.letterSpacing = '0px';
  const textW = Math.max(nameW, tagW);

  const place = (sx, sy) => {
    const x1 = o.x + sx * (o.r + 3), y1 = o.y + sy * 5;
    const x2 = x1 + sx * 14, y2 = y1 + sy * 14;
    const tx = x2 + sx * 14;
    const left = sx > 0 ? tx : tx - textW;
    return { sx, x1, y1, x2, y2, tx, box: [left - 4, y2 - 11, left + textW + 4, y2 + (tag ? 22 : 9)] };
  };
  let best = null, bestCost = Infinity;
  [[1, -1], [1, 1], [-1, -1], [-1, 1]].forEach(([sx, sy], i) => {
    const c = place(sx, sy);
    const [l, t, r, b] = c.box;
    let cost = i * 0.1;                                    // small preference order
    if (l < minX || r > maxX) cost += 100;                 // off screen
    for (const other of objects) {
      if (other === o) continue;
      const pad = other.r + 2;
      if (other.x + pad > l && other.x - pad < r && other.y + pad > t && other.y - pad < b) cost += 1;
    }
    for (const [L, T, Rt, B] of taken || []) {
      if (L < r && Rt > l && T < b && B > t) cost += 3;   // text over text is worse than over a planet
    }
    if (cost < bestCost) { bestCost = cost; best = c; }
  });
  const { sx, x1, y1, x2, y2, tx } = best;
  if (taken) taken.push(best.box);

  hctx.beginPath();
  hctx.moveTo(x1, y1);
  hctx.lineTo(x2, y2);
  hctx.lineTo(x2 + sx * 10, y2);
  hctx.lineWidth = 1;
  hctx.strokeStyle = lit ? HUD_COLOR : CHART_TICK;
  hctx.stroke();

  const align = sx > 0 ? 'left' : 'right';
  chartText(o.link.label, tx, y2, lit ? '#ff9a3d' : UI_TEXT, align, 14, 'IBM Plex Sans', 600, '0px');
  if (tag) chartText(tag.toUpperCase(), tx, y2 + 15, lit ? HUD_BRIGHT : UI_MUTED, align, 10, 'IBM Plex Mono', 400, '0.12em');
}

// The big map's faint stars, the same every time (fixed seed)
function mapStars({ x0, y0, boxW, boxH }) {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const count = Math.round((boxW * boxH) / 2200);
  for (let i = 0; i < count; i++) {
    const x = x0 + rnd() * boxW, y = y0 + rnd() * boxH, b = rnd();
    hctx.fillStyle = b > 0.96 ? 'rgba(255, 208, 138, 0.55)' : `rgba(210, 222, 255, ${(0.08 + b * 0.25).toFixed(2)})`;
    const size = b > 0.9 ? 2 : 1;
    hctx.fillRect(Math.round(x), Math.round(y), size, size);
  }
}

// The HUD's star chart: bottom-right, clear of the console in the middle
function drawStarChart(W, H) {
  const clearOf = Math.max(W / 2 + 96, consoleRight + 24);   // its left edge stays right of this
  const boxW = Math.round(Math.min(600, W - 34 - clearOf)), boxH = Math.round(Math.min(270, H * 0.32));
  if (W < 700 || boxW < 180 || boxH < 120) { chartBox = null; chartHover = null; return; }   // no room: small screens and phones
  const x0 = Math.round(W - 34 - boxW), y0 = Math.round(H - 34 - boxH);
  chartBox = { x0, y0, boxW, boxH };
  const mouse = pointer.x >= 0 && overChart(pointer.x, pointer.y) ? pointer : null;
  const drawn = renderChart(chartBox, { mouse, maxX: W - 24 });
  chartHover = drawn.hover;
  chartBox.toU = drawn.toU;   // for clicks on empty space
}

// Draws the chart into a box: the HUD's small one, or the big map (big: true,
// every planet labelled; vertical: the route runs top to bottom, for phones).
// Returns what's under the mouse and a screen position → route position helper.
function renderChart(box, { mouse = null, big = false, vertical = false, maxX = Infinity } = {}) {
  const { x0, y0, boxW, boxH } = box;
  const range = chartRange();
  const head = big ? 0 : 44;                                 // the HUD chart has a title row
  const pad = big ? 48 : 12;                                 // room for the first and last labels
  // "along" = the direction of the route, "across" = the other way
  const a0 = (vertical ? y0 : x0) + pad;
  const a1 = (vertical ? y0 + boxH : x0 + boxW) - pad;
  const c0 = vertical ? x0 + (big ? 40 : 24) : y0 + head + (big ? 84 : 0);
  const c1 = vertical ? x0 + boxW - (big ? 40 : 24) : y0 + boxH - (big ? 44 : 12);
  const mid = Math.round((c0 + c1) / 2);                     // the ship's track
  const alongOf = u => a0 + (u / range) * (a1 - a0);
  const acrossOf = v => mid + (v - 0.5) * (c1 - c0) * (big ? 0.95 : 1.1);
  const pt = (a, c) => (vertical ? { x: c, y: a } : { x: a, y: c });
  const rectA = (aFrom, aTo, cFrom, cTo) => {             // a box given in along/across terms
    const p = pt(aFrom, cFrom), q = pt(aTo, cTo);
    return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), w: Math.abs(q.x - p.x), h: Math.abs(q.y - p.y) };
  };
  const fillA = (a, c, da, dc) => (vertical ? hctx.fillRect(c, a, dc, da) : hctx.fillRect(a, c, da, dc));
  const lineA = (aFrom, aTo) => {
    const p = pt(aFrom, mid + 0.5), q = pt(aTo, mid + 0.5);
    hctx.beginPath();
    hctx.moveTo(p.x, p.y);
    hctx.lineTo(q.x, q.y);
    hctx.stroke();
  };

  // planets are sized by how big they really are, within a readable range
  const scale = big ? clamp((c1 - c0) / 220, 1.2, 2.6) : boxH / 170;
  const shown = rad => clamp((rad / R * 6 + 2) * scale, 5 * scale, 9 * scale);

  const objects = chartObjects();
  for (const o of objects) {
    const p = pt(alongOf(o.u), acrossOf(o.v));
    o.x = p.x;
    o.y = p.y;
    o.r = o.sun ? (big ? 6 * scale : 4) : shown(o.radius);
  }
  const planets = objects.filter(o => !o.sun).sort((a, b) => a.u - b.u);

  // the ship: where the middle of the screen is on the route
  const shipU = cam + w / 2;
  const shipA = clamp(alongOf(shipU), a0, a1);

  // what's under the mouse (the nearest thing within reach; fingers get more room)
  let hover = null;
  if (mouse) {
    let best = Infinity;
    for (const o of objects) {
      const d = Math.hypot(mouse.x - o.x, mouse.y - o.y);
      if (d < Math.max(big ? 18 : 9, o.r + (big ? 8 : 4)) && d < best) { best = d; hover = o; }
    }
    // the big map: a planet's name counts too (where it was drawn last time; it doesn't move)
    if (!hover && big) {
      hover = mapLabelHits.find(({ box: [l, t, r, b] }) => mouse.x >= l && mouse.x <= r && mouse.y >= t && mouse.y <= b)?.o || null;
    }
  }
  // (the big map only follows its own mouse: the planets out in space are behind it)
  const pointing = hover || (big ? null : planets.find(o => o.link === hovered));
  const taken = [];   // the big map's text boxes, so labels keep clear of each other

  if (big) drawMapScenery();

  // The big map's backdrop: faint stars, a ruler along the route (one tick per
  // screen of flying), and each solar system as a softly lit region in its own colour
  function drawMapScenery() {
    mapStars(box);

    // solar systems: each one's stretch of the route, with neighbours meeting halfway
    const regions = [];
    for (const sys of solarSystems) {
      const members = objects.filter(o => o.sys === sys);
      if (!sys.theme || !members.length) continue;
      const along = members.map(o => alongOf(o.u));
      regions.push({ sys, members,
        za0: Math.max(a0 - pad + 10, Math.min(...along) - 64),
        za1: Math.min(a1 + pad - 10, Math.max(...along) + 64) });
    }
    regions.sort((a, b) => a.za0 - b.za0);
    for (let i = 1; i < regions.length; i++) {
      const prev = regions[i - 1], next = regions[i];
      if (prev.za1 > next.za0 - 12) {
        const meet = (prev.za1 + next.za0) / 2;
        prev.za1 = meet - 6;
        next.za0 = meet + 6;
      }
    }
    for (const { sys, members, za0, za1 } of regions) {
      const zone = rectA(za0, za1, c0 - (vertical ? 28 : 64), c1 + 28);
      const accent = sys.theme.accent;

      // a soft glow in the system's colour, brightest around its sun
      const sun = members.find(o => o.sun);
      const gx = sun ? sun.x : zone.x + zone.w / 2, gy = sun ? sun.y : zone.y + zone.h / 2;
      const glow = hctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(zone.w, zone.h) * 0.75);
      glow.addColorStop(0, accent + '2e');
      glow.addColorStop(0.5, accent + '12');
      glow.addColorStop(1, accent + '00');
      hctx.save();
      hctx.beginPath();
      hctx.roundRect(zone.x + 0.5, zone.y + 0.5, zone.w, zone.h, 14);
      hctx.fillStyle = glow;
      hctx.fill();
      hctx.setLineDash([2, 5]);
      hctx.strokeStyle = accent + '55';
      hctx.lineWidth = 1;
      hctx.stroke();
      hctx.setLineDash([]);
      hctx.restore();

      // its name and how many projects it holds, in the top-left corner
      const tx = zone.x + 16, ty = zone.y + 20;
      chartText(sys.name, tx, ty, accent, 'left', 12, 'IBM Plex Mono', 600, '0.16em');
      chartText(systemContents(sys), tx, ty + 17, UI_MUTED, 'left', 10, 'IBM Plex Mono', 400, '0.12em');
      hctx.font = '600 12px "IBM Plex Mono", monospace';
      taken.push([tx - 6, ty - 10, tx + hctx.measureText(sys.name).width + sys.name.length * 2 + 6, ty + 26]);
    }

    // the ruler: a small tick across the track for every screen of flying
    hctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    for (let u = 0; u <= range; u += w) fillA(Math.round(alongOf(u)), mid - 3, 1, 7);
  }

  // the HUD chart's title, like FEATURED WORK
  if (!big) {
    chartText('STAR CHART', x0 + pad, y0 + 8, UI_MUTED, 'left', 11, 'IBM Plex Mono', 500, '0.14em');
    chartText(warp ? 'JUMPING…' : hover?.sun ? hover.name : 'CLICK TO JUMP', x0 + boxW - pad, y0 + 8,
              warp ? HUD_BRIGHT : hover?.sun ? UI_TEXT : 'rgba(143, 152, 170, 0.6)',
              'right', 10, 'IBM Plex Mono', 400, '0.12em');
  }

  // what's on screen right now: thin orange corner brackets around the ship
  const viewL = Math.round(clamp(alongOf(cam), a0 - pad, a1 + pad));
  const viewR = Math.round(clamp(alongOf(cam + w), a0 - pad, a1 + pad));
  const bt = Math.round(big ? mid - 22 : c0 - 8), bb = Math.round(big ? mid + 22 : c1 + 6);
  hctx.fillStyle = 'rgba(255, 154, 61, 0.5)';
  for (const [a, dir] of [[viewL, 1], [viewR - 1, -1]]) {
    fillA(a, bt, 1, 7);
    fillA(a, bb - 7, 1, 7);
    fillA(dir > 0 ? a : a - 5, bt, 6, 1);
    fillA(dir > 0 ? a : a - 5, bb - 1, 6, 1);
  }

  // the track through the middle: flown part solid orange, the rest dashed
  hctx.lineWidth = 1;
  hctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  hctx.setLineDash([3, 4]);
  lineA(shipA, a1);
  hctx.setLineDash([]);
  hctx.strokeStyle = 'rgba(255, 154, 61, 0.55)';
  lineA(a0, shipA);

  // the constellation: dashed lines joining the planets in flying order
  hctx.strokeStyle = CHART_LINE;
  hctx.setLineDash([3, 4]);
  hctx.beginPath();
  planets.forEach((o, i) => (i ? hctx.lineTo(o.x, o.y) : hctx.moveTo(o.x, o.y)));
  hctx.stroke();
  hctx.setLineDash([]);

  // suns, then planets. The one you point at grows a little and gets a thin orange ring
  for (const o of objects) {
    const lit = o === pointing;
    if (lit) {
      hctx.beginPath();
      hctx.arc(o.x, o.y, o.r * 1.25 + (big ? 7 : 4), 0, Math.PI * 2);
      hctx.lineWidth = 1;
      hctx.strokeStyle = 'rgba(255, 154, 61, 0.85)';
      hctx.stroke();
    }
    if (o.sun && big && o.sunSprite) {
      chartGlow(o.x, o.y, o.color, 10 * (lit ? 1.25 : 1));
      chartSprite({ sprite: o.sunSprite, radius: SUN_RADIUS, x: o.x, y: o.y }, 6 * scale * (lit ? 1.2 : 1), true);
    } else if (o.sun) {
      chartStar(o.x, o.y, o.color, (big ? 1 : 0.6) * (lit ? 1.25 : 1));
    } else {
      const r = lit ? o.r * 1.25 : o.r;
      chartGlow(o.x, o.y, o.color, r);
      chartSprite(o, r, big);
    }
  }

  // the ship: a small orange arrowhead on the track, pointing the way you fly
  // (right/down when scrolling down, left/up when scrolling up, the way of the jump
  // in hyperspace; it keeps facing the last way you went when you stop)
  if (warp) shipFacing = warp.dir;
  else if (Math.abs(shipSpeed) > 0.05) shipFacing = Math.sign(shipSpeed);
  const f = shipFacing, k = big ? 1.6 : 1;
  const arrow = [[6, 0.5], [-4, -4], [-1.5, 0.5], [-4, 5]].map(([da, dc]) => pt(shipA + da * f * k, mid + dc * k));
  hctx.beginPath();
  arrow.forEach((p, i) => (i ? hctx.lineTo(p.x, p.y) : hctx.moveTo(p.x, p.y)));
  hctx.closePath();
  hctx.fillStyle = HUD_COLOR;
  hctx.shadowColor = 'rgba(255, 154, 61, 0.8)';
  hctx.shadowBlur = 6;
  hctx.fill();
  hctx.shadowBlur = 0;

  // labels: the HUD chart names one planet (the one you're pointing at, here or
  // out in space, or else the nearest to the ship); the big map names them all
  if (big) {
    mapLabelHits = [];
    // a tag on the ship
    const here = pt(shipA, mid + (vertical ? 16 : -18));
    chartText('YOU ARE HERE', here.x, here.y, HUD_BRIGHT, vertical ? 'left' : 'center', 10, 'IBM Plex Mono', 500, '0.14em');
    taken.push([here.x - (vertical ? 4 : 50), here.y - 8, here.x + (vertical ? 100 : 50), here.y + 8]);

    // every planet named; the tag line only for something worth saying ("In production"),
    // or the system name on the one you point at
    const ordered = pointing && !pointing.sun ? [pointing, ...planets.filter(o => o !== pointing)] : planets;
    for (const o of ordered) {
      const lit = o === pointing;
      const tag = o.sys ? (o.featured || (lit ? o.sys.name : '')) : (lit ? o.tag : '');
      chartLabel(o, lit, objects, x0 + 8, Math.min(maxX, x0 + boxW - 8), taken, tag);
      mapLabelHits.push({ o, box: taken[taken.length - 1] });
    }
    // a sun you point at: its system's name beside it
    if (pointing?.sun) {
      chartText('FLY TO ' + pointing.name, pointing.x, pointing.y + 6 * scale + 18, pointing.color, 'center', 11, 'IBM Plex Mono', 600, '0.14em');
    }
  } else {
    let labelled = hover && !hover.sun ? hover : planets.find(o => o.link === hovered);
    if (!labelled) {
      let best = w * 0.5;
      for (const o of planets) {
        const d = Math.abs(o.u - shipU);
        if (d < best) { best = d; labelled = o; }
      }
    }
    if (labelled) chartLabel(labelled, labelled === pointing, objects, x0, maxX);
  }

  return { hover, toU: s => ((s - a0) / (a1 - a0)) * range };

}

// The big map on tall, narrow screens (phones): a neat list instead of the route
// squeezed sideways. Each solar system is a block (a header row with its sun, name
// and project count, then one row per planet); planets outside the systems get
// rows of their own. Every planet sits in the same column with its name beside it.
// The route runs down the left with the ship on it. Each whole row can be tapped.
function renderMapList(box, mouse) {
  const { x0, y0, boxW, boxH } = box;
  mapStars(box);

  const objects = chartObjects();
  const planets = objects.filter(o => !o.sun).sort((a, b) => a.u - b.u);
  const suns = objects.filter(o => o.sun);

  // rows in flying order, a header before each system's planets
  const rows = [];
  let inSys = null;
  for (const o of planets) {
    const sys = o.sys || null;
    if (sys !== inSys && rows.length) rows.push({ gap: true });            // space between groups
    if (sys && sys !== inSys) rows.push({ header: sys, o: suns.find(s => s.sys === sys) || null });
    rows.push({ planet: true, o });
    inSys = sys;
  }

  // heights: headers and gaps fixed, planet rows share what's left (within reason)
  const HEADER = 50, GAP = 14;
  const planetCount = rows.filter(r => r.planet).length;
  const fixed = rows.reduce((sum, r) => sum + (r.header ? HEADER : r.gap ? GAP : 0), 0);
  const rowH = clamp((boxH - 28 - fixed) / Math.max(1, planetCount), 32, 58);
  let y = y0 + 14;
  for (const r of rows) {
    r.h = r.header ? HEADER : r.gap ? GAP : rowH;
    r.top = y;
    r.y = y + r.h / 2;
    y += r.h;
  }

  const trackX = x0 + 46, planetX = x0 + 84, textX = x0 + 112;
  const right = x0 + boxW - 12;

  // what's under the finger / mouse: the whole row
  let hover = null;
  if (mouse && mouse.x >= x0 + 8 && mouse.x <= right) {
    const row = rows.find(r => !r.gap && r.o && mouse.y >= r.top && mouse.y < r.top + r.h);
    hover = row ? row.o : null;
  }

  // each system: a softly lit block in its colour around its header and planets
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].header) continue;
    let j = i + 1;
    while (j < rows.length && rows[j].planet && rows[j].o.sys === rows[i].header) j++;
    const top = rows[i].top, bottom = rows[j - 1].top + rows[j - 1].h;
    const accent = rows[i].header.theme ? rows[i].header.theme.accent : HUD_BRIGHT;
    const gx = planetX, gy = rows[i].y;
    const glow = hctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(boxW, bottom - top) * 0.9);
    glow.addColorStop(0, accent + '2a');
    glow.addColorStop(0.6, accent + '0e');
    glow.addColorStop(1, accent + '00');
    hctx.beginPath();
    hctx.roundRect(x0 + 10.5, top + 0.5, boxW - 21, bottom - top - 1, 12);
    hctx.fillStyle = glow;
    hctx.fill();
    hctx.setLineDash([2, 5]);
    hctx.strokeStyle = accent + '55';
    hctx.lineWidth = 1;
    hctx.stroke();
    hctx.setLineDash([]);
  }

  // the row you point at: a faint orange wash behind it
  const litRow = hover && rows.find(r => r.o === hover);
  if (litRow) {
    hctx.beginPath();
    hctx.roundRect(x0 + 14, litRow.top + 3, boxW - 28, litRow.h - 6, 8);
    hctx.fillStyle = 'rgba(255, 154, 61, 0.08)';
    hctx.fill();
  }

  // the route down the left: flown part solid orange, the rest dashed, with a
  // short branch out to every planet. The ship sits between the planets it's
  // between on the real route.
  const pRows = rows.filter(r => r.planet);
  if (!pRows.length) return { hover };   // nothing laid out yet
  const first = pRows[0].y, last = pRows[pRows.length - 1].y;
  const shipU = cam + w / 2;
  let shipY = shipU <= pRows[0].o.u ? first : last;
  for (let i = 1; i < pRows.length; i++) {
    const a = pRows[i - 1], b = pRows[i];
    if (shipU >= a.o.u && shipU <= b.o.u) {
      shipY = a.y + (b.y - a.y) * ((shipU - a.o.u) / Math.max(1, b.o.u - a.o.u));
      break;
    }
  }
  hctx.lineWidth = 1;
  hctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  hctx.setLineDash([3, 4]);
  hctx.beginPath();
  hctx.moveTo(trackX + 0.5, shipY);
  hctx.lineTo(trackX + 0.5, last);
  hctx.stroke();
  hctx.setLineDash([]);
  hctx.strokeStyle = 'rgba(255, 154, 61, 0.55)';
  hctx.beginPath();
  hctx.moveTo(trackX + 0.5, first);
  hctx.lineTo(trackX + 0.5, shipY);
  hctx.stroke();
  hctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
  for (const r of pRows) hctx.fillRect(trackX + 3, Math.round(r.y), 12, 1);

  // planets and suns, all in one column, names beside them
  const reach = Math.min(16, rowH * 0.34);
  for (const r of rows) {
    if (r.gap || !r.o) continue;
    const o = r.o, lit = o === hover;
    o.x = planetX;
    o.y = r.y;
    if (r.header) {
      const accent = o.color;
      chartGlow(o.x, o.y, accent, 10 * (lit ? 1.25 : 1));
      if (o.sunSprite) chartSprite({ sprite: o.sunSprite, radius: SUN_RADIUS, x: o.x, y: o.y }, 9 * (lit ? 1.15 : 1), true);
      else chartStar(o.x, o.y, accent, 1);
      chartText(r.header.name, textX, r.y - 7, accent, 'left', 12, 'IBM Plex Mono', 600, '0.16em');
      chartText(systemContents(r.header), textX, r.y + 9, UI_MUTED, 'left', 10, 'IBM Plex Mono', 400, '0.12em');
      continue;
    }
    // planets keep their relative sizes, within what fits the row
    const size = clamp((o.radius / R * 6 + 2) * 1.4, 7, reach) * (lit ? 1.15 : 1);
    o.r = size;
    if (lit) {
      hctx.beginPath();
      hctx.arc(o.x, o.y, size + 5, 0, Math.PI * 2);
      hctx.lineWidth = 1;
      hctx.strokeStyle = 'rgba(255, 154, 61, 0.85)';
      hctx.stroke();
    }
    chartGlow(o.x, o.y, o.color, size);
    chartSprite(o, size, true);

    // name (and "In production"-style tag), shortened with … if it won't fit
    const maxW = right - 10 - textX;
    const fit = (str, font) => {
      hctx.font = font;
      if (hctx.measureText(str).width <= maxW) return str;
      while (str.length > 2 && hctx.measureText(str + '…').width > maxW) str = str.slice(0, -1);
      return str.trimEnd() + '…';
    };
    const tag = o.featured || (o.sys ? '' : o.tag);
    const nameY = tag && rowH >= 40 ? r.y - 7 : r.y;
    chartText(fit(o.link.label, '600 14px "IBM Plex Sans", sans-serif'), textX, nameY,
              lit ? '#ff9a3d' : UI_TEXT, 'left', 14, 'IBM Plex Sans', 600, '0px');
    if (tag && rowH >= 40) {
      chartText(fit(tag.toUpperCase(), '400 10px "IBM Plex Mono", monospace'), textX, r.y + 10,
                lit ? HUD_BRIGHT : UI_MUTED, 'left', 10, 'IBM Plex Mono', 400, '0.12em');
    }
  }

  // the ship on the route, pointing the way you're flying, with "YOU" beside it
  const f = shipFacing;
  hctx.beginPath();
  [[0.5, 9], [-6, -6], [0.5, -2], [7, -6]].forEach(([dx, dy], i) => {
    const px = trackX + dx, py = shipY + dy * f;
    i ? hctx.lineTo(px, py) : hctx.moveTo(px, py);
  });
  hctx.closePath();
  hctx.fillStyle = HUD_COLOR;
  hctx.shadowColor = 'rgba(255, 154, 61, 0.8)';
  hctx.shadowBlur = 6;
  hctx.fill();
  hctx.shadowBlur = 0;
  chartText('YOU', trackX - 12, shipY, HUD_BRIGHT, 'right', 10, 'IBM Plex Mono', 600, '0.14em');

  return { hover };
}

function overChart(x, y) {
  return chartBox && x >= chartBox.x0 && x <= chartBox.x0 + chartBox.boxW &&
         y >= chartBox.y0 && y <= chartBox.y0 + chartBox.boxH;
}

// Click the chart: fly so that spot (or the planet you clicked) is in the middle of the screen.
// Registered in the capture phase so it runs before the planet click in script.js,
// and stops the click there, so a planet behind the chart doesn't open as well.
window.addEventListener('click', e => {
  if (!hudVisible || !isBackground(e.target) || !overChart(e.clientX, e.clientY)) return;
  e.stopPropagation();
  if (warp) return;                                                // already jumping
  const u = chartHover ? chartHover.u : chartBox.toU(e.clientX);   // a planet, or that spot
  const targetCam = u - w / 2;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const top = clamp((targetCam / (w * TURN_PER_SCREEN)) * window.innerHeight, 0, maxScroll);
  // hyperspace jump there (script.js), then lock on to the planet (not suns or empty space)
  startWarp(top, chartHover && !chartHover.sun ? chartHover.link : null);
}, true);

// =====================================================
//  Big star map (the hero's MAP button): the same chart, filling a pop-up,
//  with every planet and system named. Click one to fly there (the map
//  closes first). On tall, narrow screens the route runs top to bottom.
// =====================================================
const mapDialog = document.getElementById('map');
const mapCanvas = document.getElementById('map-canvas');
let mapMouse = null;     // the mouse over the map, in the map's own pixels (null = not over it)
let mapHover = null;     // the planet or sun under it
let mapQueued = false;

function drawMap() {
  mapQueued = false;
  if (!mapDialog.open) return;
  const rect = mapCanvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  // sharp on high-density screens
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cw = Math.round(rect.width * dpr), ch = Math.round(rect.height * dpr);
  if (mapCanvas.width !== cw || mapCanvas.height !== ch) { mapCanvas.width = cw; mapCanvas.height = ch; }
  const mctx = mapCanvas.getContext('2d');
  mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  mctx.clearRect(0, 0, rect.width, rect.height);

  // borrow the HUD's chart drawing for this canvas
  const hudCtx = hctx;
  hctx = mctx;
  try {
    const area = { x0: 0, y0: 0, boxW: rect.width, boxH: rect.height };
    const drawn = rect.height > rect.width
      ? renderMapList(area, mapMouse)                                          // phones: a neat list
      : renderChart(area, { mouse: mapMouse, big: true, maxX: rect.width - 8 });  // wide: the route
    mapHover = drawn.hover;
  } finally {
    hctx = hudCtx;
  }
  mapCanvas.style.cursor = mapHover ? 'pointer' : '';
}

function queueMap() {
  if (mapQueued) return;
  mapQueued = true;
  requestAnimationFrame(drawMap);
}

function mapPoint(e) {
  const r = mapCanvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function openMap() {
  mapMouse = null;
  mapLockY = window.scrollY;
  mapDialog.showModal();
  queueMap();   // next frame, once the pop-up has its size
}

// While the map is open the page behind it doesn't scroll (that would fly the ship
// behind your back), but the scrollbar stays, so nothing shifts sideways: the wheel,
// swipes and scroll keys are ignored, and a dragged scrollbar snaps back.
let mapLockY = 0;
const SCROLL_KEYS = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];
const stopScroll = e => { if (mapDialog.open) e.preventDefault(); };
window.addEventListener('wheel', stopScroll, { passive: false });
window.addEventListener('touchmove', stopScroll, { passive: false });
window.addEventListener('keydown', e => {
  if (!mapDialog.open || !SCROLL_KEYS.includes(e.key)) return;
  if (e.key === ' ' && e.target.closest('button')) return;   // Space still presses the ✕ button
  e.preventDefault();
});
window.addEventListener('scroll', () => {
  if (mapDialog.open && window.scrollY !== mapLockY) window.scrollTo(0, mapLockY);
});

document.getElementById('open-map')?.addEventListener('click', openMap);
mapDialog.querySelector('.map-close').addEventListener('click', () => mapDialog.close());
mapDialog.addEventListener('click', e => {
  if (e.target === mapDialog) mapDialog.close();   // clicked outside the map
});
mapCanvas.addEventListener('pointermove', e => { mapMouse = mapPoint(e); queueMap(); });
mapCanvas.addEventListener('pointerleave', () => { mapMouse = null; queueMap(); });
window.addEventListener('resize', queueMap);

// Fly to what was clicked: the same jump as the HUD chart
mapCanvas.addEventListener('click', e => {
  mapMouse = mapPoint(e);
  drawMap();                 // a tap has no hover before it: find what's under the finger now
  const target = mapHover;
  if (!target) return;
  mapDialog.close();
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const top = clamp(((target.u - w / 2) / (w * TURN_PER_SCREEN)) * window.innerHeight, 0, maxScroll);
  startWarp(top, target.sun ? null : target.link);
});


// Thin corner brackets that close in on the planet you're pointing at
function drawTargetLock(time) {
  if (hovered !== lockTarget) {
    lockTarget = hovered;
    lockStart = time;
  }
  if (!hovered || hovered.x === undefined) return;

  const pos = sceneToScreen(hovered.x, hovered.y);
  const t = reduceMotion ? 1 : Math.min(1, (time - lockStart) / 220);
  const ease = 1 - (1 - t) * (1 - t);                                // quick, then settles
  const size = hovered.radius * PIXEL * (1 + (1 - ease) * 0.5) + 10;
  const before = hctx.globalAlpha;
  hctx.globalAlpha = before * (0.4 + 0.6 * ease);
  brackets(pos.x, pos.y, size, size, 10, HUD_BRIGHT);
  hctx.globalAlpha = before;
}

// Docked scan panel (bottom-right, above the star chart). It stays in one place, so
// you can read it even while flying fast, and keeps showing the last planet you
// locked onto for a few seconds after it has gone.
const SCAN_HOLD = 3000;   // ms the panel stays after the hover ends
const SCAN_FADE = 500;    // ms to fade out after that
let scanTarget = null;    // the planet shown in the panel
let scanSince = 0;        // when we started scanning it
let scanLastSeen = 0;     // when it was last hovered

function drawScanPanel(W, H, time) {
  if (W < 700) return;                       // phones: no hover, tapping opens the planet anyway

  if (hovered && hovered.info) {
    if (hovered !== scanTarget) { scanTarget = hovered; scanSince = time; }
    scanLastSeen = time;
  }
  if (!scanTarget) return;

  const gone = time - scanLastSeen;
  if (gone > SCAN_HOLD + SCAN_FADE) { scanTarget = null; return; }
  // fade out smoothly once the hold time is over
  const fade = reduceMotion ? 1 : 1 - clamp((gone - SCAN_HOLD) / SCAN_FADE);
  if (fade <= 0) return;

  // sits just above the star chart (or in the corner if the chart is hidden)
  const boxW = 280, boxH = 74;
  const x = Math.round(W - 34 - boxW);   // lined up with the chart's right edge
  const y = Math.round((chartBox ? chartBox.y0 - 10 : H - 34) - boxH);

  const before = hctx.globalAlpha;
  hctx.globalAlpha = before * fade;
  panel(x, y, boxW, boxH);

  // planet name, cut short with … if it doesn't fit
  hctx.font = '600 14px "IBM Plex Sans", sans-serif';
  let name = scanTarget.label;
  while (name.length > 2 && hctx.measureText(name).width > boxW - 28) name = name.slice(0, -2) + '…';
  uiText(name, x + 14, y + 12, UI_TEXT, 'left', 14, 'IBM Plex Sans', 600);

  // scan progress: a thin line that fills up in ~0.3s
  const progress = reduceMotion ? 1 : clamp((time - scanSince) / 300);
  const barW = boxW - 28;
  hctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  hctx.fillRect(x + 14, y + 38, barW, 2);
  hctx.fillStyle = HUD_COLOR;
  hctx.fillRect(x + 14, y + 38, Math.round(barW * progress), 2);

  // details appear once the scan is done
  if (progress >= 1) {
    const info = scanTarget.info;
    const moons = info.moons + (info.moons === 1 ? ' MOON' : ' MOONS');
    // (or its own line, like the moon's), cut short with … if it won't fit
    let line = info.line || [info.type, moons, info.ring ? 'RINGED' : null].filter(Boolean).join(' · ');
    hctx.font = '500 10px "IBM Plex Mono", monospace';
    const fits = str => hctx.measureText(str).width + str.length * 0.8 <= boxW - 28;
    if (!fits(line)) {
      while (line.length > 2 && !fits(line + '…')) line = line.slice(0, -1);
      line = line.trimEnd() + '…';
    }
    uiText(line, x + 14, y + 50, UI_MUTED, 'left', 10);
  } else {
    uiText('SCANNING…', x + 14, y + 50, UI_MUTED, 'left', 10);
  }

  hctx.globalAlpha = before;
}

// System readout under the waypoint tape: the solar system you're in, big and in
// that system's colour, with a hairline either side and how many projects it holds.
// It drops in gently as you arrive. Uses planets.js.
let readoutSystem = null;
let readoutSince = 0;

function drawSystemReadout(W, time) {
  const sys = currentSystem();
  if (sys !== readoutSystem) { readoutSystem = sys; readoutSince = time; }
  if (!sys) return;

  const color = sys.theme ? sys.theme.accent : HUD_BRIGHT;
  const t = reduceMotion ? 1 : clamp((time - readoutSince) / 600);
  const ease = 1 - (1 - t) * (1 - t);
  const before = hctx.globalAlpha;
  hctx.globalAlpha = before * ease;

  const cx = W / 2, y = Math.round(50 - (1 - ease) * 6);
  const title = sys.name.replace(/ SYSTEM$/, '');
  const size = W < 700 ? 18 : 22;

  // the name, with a dark glow behind it so it reads over bright nebulae
  hctx.shadowColor = 'rgba(2, 4, 10, 0.95)';
  hctx.shadowBlur = 10;
  uiText(title, cx, y, color, 'center', size, 'IBM Plex Mono', 600);
  hctx.shadowBlur = 0;

  // hairlines either side of the name
  hctx.font = `600 ${size}px "IBM Plex Mono", monospace`;
  const tw = hctx.measureText(title).width + title.length * size * 0.08;
  const lineY = y + Math.round(size * 0.6);
  const reach = 46 * ease;
  hctx.fillStyle = color;
  hctx.globalAlpha = before * ease * 0.6;
  hctx.fillRect(Math.round(cx - tw / 2 - 14 - reach), lineY, Math.round(reach), 1);
  hctx.fillRect(Math.round(cx + tw / 2 + 14), lineY, Math.round(reach), 1);
  hctx.globalAlpha = before * ease;

  // "SYSTEM · 3 PROJECTS"
  const contents = systemContents(sys);
  const sub = 'SYSTEM' + (contents ? ' · ' + contents : '');
  uiText(sub, cx, y + size + 8, UI_MUTED, 'center', 10);

  hctx.globalAlpha = before;
}

// Speed bar on the right: how fast you're turning
let thrust = 0;
let lastHudCam = null;
let lastHudTime = null;

function drawGauges(W, H, time) {
  if (W < 700) return;                   // no room next to the content on phones

  // rises quickly while you scroll and drains slowly when you stop
  if (lastHudCam !== null && time > lastHudTime) {
    const dt = Math.min(3, (time - lastHudTime) / 16.67);
    // (a hyperspace jump maxes it out, script.js)
    const target = Math.max(clamp(Math.abs(cam - lastHudCam) / dt / MAX_TURN_SPEED),
                            Math.sqrt(warpStrength(time)));
    thrust += (target - thrust) * Math.min(1, (target > thrust ? 0.2 : 0.03) * dt);
  }
  lastHudCam = cam;
  lastHudTime = time;

  gauge(W - 40, H, thrust, 'SPEED');
}

// A thin vertical track that fills up from the bottom in orange
function gauge(x, H, value, label) {
  const top = snap(H * 0.24), bottom = snap(H * 0.58);   // ends above the star chart
  hctx.fillStyle = HUD_LINE;
  hctx.fillRect(x, top, 2, bottom - top);
  const filled = Math.round((bottom - top) * value);
  hctx.fillStyle = HUD_COLOR;
  hctx.fillRect(x, bottom - filled, 2, filled);
  uiText(label, x + 1, bottom + 10, UI_MUTED, 'center', 10);
}

// ---------- Called by script.js every frame ----------

// Is a HUD animation still playing? Then script.js keeps drawing at full speed.
function hudAnimating(time) {
  if (!hudVisible) return false;
  // still pointing at the scanned planet: keep it "seen", so the panel's hold
  // time only starts once you look away (idle frames don't redraw the HUD)
  if (hovered && hovered === scanTarget) scanLastSeen = time;
  const gone = time - scanLastSeen;
  return !hudDrawn ||
    hudStart === null || time - hudStart < 850 ||                      // fading in on page load
    hovered !== lockTarget || time - lockStart < 260 ||                // target lock closing in
    (scanTarget && (time - scanSince < 350 ||                          // scan bar filling
                    (gone > SCAN_HOLD - 50 && gone < SCAN_HOLD + SCAN_FADE + 50))) || // panel fading out
    time - readoutSince < 650 ||                                       // system name fading in
    thrust > 0.005;                                                    // speed bar draining
}

// The hand cursor over the star chart and the waypoint tape. Runs every frame, even when the HUD
// isn't redrawn, because script.js resets the cursor every frame.
function updateChartCursor() {
  if (hudVisible && (overChart(pointer.x, pointer.y) || tapeHitAt(pointer.x, pointer.y)) &&
      isBackground(document.elementFromPoint(pointer.x, pointer.y))) {
    document.body.classList.add('pointing');
  }
}

function drawHUD(time, busy = true) {
  if (!hudVisible) return;
  if (hud.width !== window.innerWidth || hud.height !== window.innerHeight) {
    hud.width = window.innerWidth;
    hud.height = window.innerHeight;
    hudDrawn = false;
  }
  // Nothing on the HUD changes while the ship is idle, so leave the last picture
  // up: not touching the canvas saves the graphics card a whole screenful.
  if (!busy && hudDrawn) { updateChartCursor(); return; }
  hudDrawn = true;
  const W = hud.width, H = hud.height;
  hctx.clearRect(0, 0, W, H);

  // fade in gently when the page opens
  if (hudStart === null) hudStart = time;
  const age = time - hudStart;
  hctx.globalAlpha = reduceMotion ? 1 : Math.min(1, age / 800);

  drawFrame(W, H);
  drawInnerFrame(W, H);
  drawGauges(W, H, time);
  drawWaypointTape(W);
  drawStarChart(W, H);
  drawScanPanel(W, H, time);   // after the chart: it sits on top of it
  drawSystemReadout(W, time);
  drawTargetLock(time);

  updateChartCursor();   // hand cursor while over the star chart

  hctx.globalAlpha = 1;
}
