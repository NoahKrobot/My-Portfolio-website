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
const DEGREES_PER_SCREEN = 60;    // compass degrees for one screen width of turning

const hud = document.getElementById('hud');
const hctx = hud.getContext('2d');
let hudVisible = true;
let hudStart = null;
let hudDrawn = false;   // false = must redraw on the next frame, even an idle one
let lockTarget = null;
let lockStart = 0;

// Press H to toggle the HUD
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'h' || e.key === 'H') {
    hudVisible = !hudVisible;
    hud.hidden = !hudVisible;
    hudDrawn = false;   // redraw straight away when it comes back
  }
});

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

const pad3 = n => String(Math.round(n) % 360).padStart(3, '0');

// ---------- Readings from the "ship" ----------

function heading() {
  const deg = (cam / w) * DEGREES_PER_SCREEN;
  return ((deg % 360) + 360) % 360;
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
  const top = 88, bottom = snap(H - 50 - Math.min(270, H * 0.32));   // clear of the compass and the star chart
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

// Compass along the top: fine ticks that fade towards the ends, N/E/S/W and
// degrees, a small orange marker, and the heading on the right
function drawHeadingTape(W) {
  const tapeW = Math.min(420, W * 0.45);
  const cx = snap(W / 2), y = 22;
  const span = 30;                         // degrees shown each side of centre
  const ppd = tapeW / (span * 2);          // pixels per degree
  const hd = heading();

  for (let d = Math.ceil((hd - span) / 5) * 5; d <= hd + span; d += 5) {
    const x = cx + (d - hd) * ppd;
    const deg = ((d % 360) + 360) % 360;
    const major = deg % 15 === 0;
    const before = hctx.globalAlpha;
    hctx.globalAlpha = before * (1 - Math.abs(d - hd) / (span + 5));
    vline(x, y + 14 - (major ? 8 : 4), y + 14, major ? HUD_LINE : HUD_FAINT);
    if (deg % 30 === 0) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || pad3(deg);
      uiText(label, x, y + 20, UI_MUTED, 'center', 10);
    }
    hctx.globalAlpha = before;
  }

  // centre marker: a small orange triangle pointing down at the tape
  hctx.beginPath();
  hctx.moveTo(cx - 4, y + 1);
  hctx.lineTo(cx + 4, y + 1);
  hctx.lineTo(cx, y + 6);
  hctx.closePath();
  hctx.fillStyle = HUD_COLOR;
  hctx.fill();

  uiText('HDG ' + pad3(hd), cx + tapeW / 2 + 14, y + 6, UI_MUTED, 'left', 10);
}

// =====================================================
//  Star chart (bottom-right): a map of the whole trip in the same style as
//  Featured work on the first screen: no box, dashed lines joining the planets
//  in flying order, a soft halo and thin cross behind each one, and a leader
//  tick out to a name and tag. Each solar system's sun is a little star.
//  Your ship flies along the track through the middle: solid orange behind it,
//  dashed ahead. Only the planet nearest the ship (or under the mouse) gets a
//  label, so they never pile up. Click anywhere on it to fly there.
// =====================================================

let chartBox = null;     // where the chart is on screen (null = hidden)
let chartHover = null;   // the planet under the mouse, if any
let shipFacing = 1;      // which way the ship arrow points: 1 = right, -1 = left

// Everything on the chart. "u" is the position along the route (the camera
// position that puts it in the middle of the screen, plus half a screen),
// "v" is how high it sits on screen (0 = top, 1 = bottom).
function chartObjects() {
  const along = (X, p) => (X - w / 2) / p + w / 2;
  const spots = shortcutSpots();   // script.js
  const sunSpot = isNarrow() ? SUN_SPOT.narrow : SUN_SPOT.wide;
  return [
    { link: experienceLink, u: along(w * spots.experience[0], PARALLAX.planets), v: spots.experience[1],
      sprite: experiencePlanet, radius: experiencePlanet.radius, color: COLORS.goldPlanet[4], tag: 'Work history' },
    { link: ringedLink, u: along(w * spots.ringed[0], PARALLAX.planets), v: spots.ringed[1],
      sprite: ringedPlanet, radius: R, color: COLORS.orangePlanet[4], tag: 'All projects' },
    { link: aboutLink, u: along(w * spots.about[0], PARALLAX.smallPlanet), v: spots.about[1],
      sprite: smallPlanet, radius: smallPlanet.radius, color: COLORS.bluePlanet[4], tag: 'Who I am' },
    { link: contactLink, u: along(w * spots.giant[0] + contactCam, PARALLAX.planets), v: spots.giant[1],
      sprite: giantPlanet, radius: giantPlanet.radius, color: COLORS.bluePlanet[4], tag: 'Get in touch' },
    ...projectPlanets.map(p => ({
      link: p.clickable,
      u: along(w * planetSlot(p)[0] + p.anchor, PARALLAX.planets),
      v: planetSlot(p)[1],
      sprite: p, radius: p.type.radius,
      color: starColor(p.type),                                         // planets.js, same as Featured work
      tag: p.article.dataset.featured || solarSystems.find(s => s.el === p.system)?.name || '',
    })),
    ...solarSystems.filter(s => s.theme && s.anchor !== undefined).map(s => ({
      sun: true, name: s.name,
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
function chartSprite(o, r) {
  const k = r / o.radius;
  const size = o.sprite.canvas.width * k;
  hctx.imageSmoothingEnabled = true;
  hctx.imageSmoothingQuality = 'high';
  hctx.drawImage(o.sprite.canvas, o.x - o.sprite.c * k, o.y - o.sprite.c * k, size, size);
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
function chartLabel(o, lit, objects, minX, maxX) {
  hctx.font = '600 14px "IBM Plex Sans", sans-serif';
  const nameW = hctx.measureText(o.link.label).width;
  hctx.font = '400 10px "IBM Plex Mono", monospace';
  hctx.letterSpacing = '0.12em';
  const tagW = o.tag ? hctx.measureText(o.tag.toUpperCase()).width : 0;
  hctx.letterSpacing = '0px';
  const textW = Math.max(nameW, tagW);

  const place = (sx, sy) => {
    const x1 = o.x + sx * (o.r + 3), y1 = o.y + sy * 5;
    const x2 = x1 + sx * 14, y2 = y1 + sy * 14;
    const tx = x2 + sx * 14;
    const left = sx > 0 ? tx : tx - textW;
    return { sx, x1, y1, x2, y2, tx, box: [left - 4, y2 - 11, left + textW + 4, y2 + 22] };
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
    if (cost < bestCost) { bestCost = cost; best = c; }
  });
  const { sx, x1, y1, x2, y2, tx } = best;


  hctx.beginPath();
  hctx.moveTo(x1, y1);
  hctx.lineTo(x2, y2);
  hctx.lineTo(x2 + sx * 10, y2);
  hctx.lineWidth = 1;
  hctx.strokeStyle = lit ? HUD_COLOR : CHART_TICK;
  hctx.stroke();

  const align = sx > 0 ? 'left' : 'right';
  chartText(o.link.label, tx, y2, lit ? '#ff9a3d' : UI_TEXT, align, 14, 'IBM Plex Sans', 600, '0px');
  if (o.tag) chartText(o.tag.toUpperCase(), tx, y2 + 15, UI_MUTED, align, 10, 'IBM Plex Mono', 400, '0.12em');
}

function drawStarChart(W, H) {
  // bottom-right corner, clear of the INSTRUCTIONS button in the middle
  const boxW = Math.round(Math.min(600, W / 2 - 130)), boxH = Math.round(Math.min(270, H * 0.32));
  if (W < 700 || boxW < 180 || boxH < 120) { chartBox = null; return; }   // no room: small screens and phones
  const x0 = Math.round(W - 34 - boxW), y0 = Math.round(H - 34 - boxH);

  const range = chartRange();
  const padX = 12, top = y0 + 44, bottom = y0 + boxH - 12;   // the map, under the title
  const mid = Math.round((top + bottom) / 2);                // the ship's track
  chartBox = { x0, y0, boxW, boxH, mid };
  const toX = u => x0 + padX + (u / range) * (boxW - padX * 2);
  const toY = v => mid + (v - 0.5) * (bottom - top) * 1.1;
  // planets are sized by how big they really are, within a readable range
  const scale = boxH / 170;                                  // planets grow with the chart
  const shown = rad => clamp((rad / R * 6 + 2) * scale, 5 * scale, 9 * scale);


  const objects = chartObjects();
  for (const o of objects) {
    o.x = toX(o.u);
    o.y = toY(o.v);
    o.r = o.sun ? 4 : shown(o.radius);
  }
  const planets = objects.filter(o => !o.sun).sort((a, b) => a.u - b.u);

  // the ship: where the middle of the screen is on the route
  const shipU = cam + w / 2;
  const shipX = clamp(toX(shipU), x0 + padX, x0 + boxW - padX);

  // what's under the mouse (the nearest thing within reach)
  chartHover = null;
  if (pointer.x >= 0 && overChart(pointer.x, pointer.y)) {
    let best = Infinity;
    for (const o of objects) {
      const d = Math.hypot(pointer.x - o.x, pointer.y - o.y);
      if (d < Math.max(9, o.r + 4) && d < best) { best = d; chartHover = o; }
    }
  }
  // the planet that gets a label: the one you're pointing at, here or out in
  // space, or else the nearest one to the ship that's on screen
  let labelled = chartHover && !chartHover.sun ? chartHover : planets.find(o => o.link === hovered);
  if (!labelled) {
    let best = w * 0.5;
    for (const o of planets) {
      const d = Math.abs(o.u - shipU);
      if (d < best) { best = d; labelled = o; }
    }
  }
  const pointing = chartHover || planets.find(o => o.link === hovered);

  // title, like FEATURED WORK
  chartText('STAR CHART', x0 + padX, y0 + 8, UI_MUTED, 'left', 11, 'IBM Plex Mono', 500, '0.14em');
  chartText(warp ? 'JUMPING…' : chartHover?.sun ? chartHover.name : 'CLICK TO JUMP', x0 + boxW - padX, y0 + 8,
            warp ? HUD_BRIGHT : chartHover?.sun ? UI_TEXT : 'rgba(143, 152, 170, 0.6)',
            'right', 10, 'IBM Plex Mono', 400, '0.12em');

  // what's on screen right now: thin orange corner brackets around the ship
  const viewL = Math.round(clamp(toX(cam), x0, x0 + boxW));
  const viewR = Math.round(clamp(toX(cam + w), x0, x0 + boxW));
  const bt = top - 8, bb = bottom + 6;
  hctx.fillStyle = 'rgba(255, 154, 61, 0.5)';
  for (const [x, dir] of [[viewL, 1], [viewR - 1, -1]]) {
    hctx.fillRect(x, bt, 1, 7);
    hctx.fillRect(x, bb - 7, 1, 7);
    hctx.fillRect(dir > 0 ? x : x - 5, bt, 6, 1);
    hctx.fillRect(dir > 0 ? x : x - 5, bb - 1, 6, 1);
  }

  // the track through the middle: flown part solid orange, the rest dashed
  hctx.lineWidth = 1;
  hctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  hctx.setLineDash([3, 4]);
  hctx.beginPath();
  hctx.moveTo(shipX, mid + 0.5);
  hctx.lineTo(x0 + boxW - padX, mid + 0.5);
  hctx.stroke();
  hctx.setLineDash([]);
  hctx.strokeStyle = 'rgba(255, 154, 61, 0.55)';
  hctx.beginPath();
  hctx.moveTo(x0 + padX, mid + 0.5);
  hctx.lineTo(shipX, mid + 0.5);
  hctx.stroke();

  // the constellation: dashed lines joining the planets in flying order
  hctx.strokeStyle = CHART_LINE;
  hctx.setLineDash([3, 4]);
  hctx.beginPath();
  planets.forEach((o, i) => (i ? hctx.lineTo(o.x, o.y) : hctx.moveTo(o.x, o.y)));
  hctx.stroke();
  hctx.setLineDash([]);

  // suns, then planets. Like Featured work: pointing at one makes it bigger
  // and steps the others back
  for (const o of objects) {
    const lit = o === pointing;
    hctx.globalAlpha = pointing && !lit ? 0.45 : 1;
    if (o.sun) {
      chartStar(o.x, o.y, o.color, lit ? 0.75 : 0.6);
    } else {
      const r = lit ? o.r * 1.25 : o.r;
      chartGlow(o.x, o.y, o.color, r);
      chartSprite(o, r);
    }
  }
  hctx.globalAlpha = 1;

  // the ship: a small orange arrowhead on the track, pointing the way you fly
  // (right when scrolling down, left when scrolling up, the way of the jump in
  // hyperspace; it keeps facing the last way you went when you stop)
  if (warp) shipFacing = warp.dir;
  else if (Math.abs(shipSpeed) > 0.05) shipFacing = Math.sign(shipSpeed);
  const f = shipFacing;
  hctx.beginPath();
  hctx.moveTo(shipX + 6 * f, mid + 0.5);
  hctx.lineTo(shipX - 4 * f, mid - 4);
  hctx.lineTo(shipX - 1.5 * f, mid + 0.5);
  hctx.lineTo(shipX - 4 * f, mid + 5);
  hctx.closePath();
  hctx.fillStyle = HUD_COLOR;
  hctx.shadowColor = 'rgba(255, 154, 61, 0.8)';
  hctx.shadowBlur = 6;
  hctx.fill();
  hctx.shadowBlur = 0;

  if (labelled) chartLabel(labelled, labelled === pointing, objects, x0, W - 24);

  // remember where things are, for clicks
  chartBox.toU = sx => ((sx - x0 - padX) / (boxW - padX * 2)) * range;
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

function drawHint(W, H) {
  if (W < 700) return;                 // phones have no H key
  uiText('PRESS H TO HIDE HUD', 34, H - 44, 'rgba(143, 152, 170, 0.6)', 'left', 10);
}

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
    uiText([info.type, moons, info.ring ? 'RINGED' : null].filter(Boolean).join(' · '),
           x + 14, y + 50, UI_MUTED, 'left', 10);
  } else {
    uiText('SCANNING…', x + 14, y + 50, UI_MUTED, 'left', 10);
  }

  hctx.globalAlpha = before;
}

// System readout under the compass: the name of the solar system you're in
// ("WORK SYSTEM"), fading in as you arrive, in that system's colour. Uses planets.js.
let readoutSystem = null;
let readoutSince = 0;

function drawSystemReadout(W, time) {
  const sys = currentSystem();
  if (sys !== readoutSystem) { readoutSystem = sys; readoutSince = time; }
  if (!sys) return;

  const color = sys.theme ? sys.theme.accent : HUD_BRIGHT;
  const appear = reduceMotion ? 1 : clamp((time - readoutSince) / 600);
  const before = hctx.globalAlpha;
  hctx.globalAlpha = before * 0.85 * appear;
  uiText(sys.name, W / 2, 50, color, 'center', 11);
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

// The hand cursor over the star chart. Runs every frame, even when the HUD
// isn't redrawn, because script.js resets the cursor every frame.
function updateChartCursor() {
  if (hudVisible && overChart(pointer.x, pointer.y) &&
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
  drawHeadingTape(W);
  drawStarChart(W, H);
  drawScanPanel(W, H, time);   // after the chart: it sits on top of it
  drawHint(W, H);
  drawSystemReadout(W, time);
  drawTargetLock(time);

  updateChartCursor();   // hand cursor while over the star chart

  hctx.globalAlpha = 1;
}
