// =====================================================
//  Spaceship HUD (heads-up display)
//  Drawn on its own canvas: above the space background,
//  below the page content, so it never covers your text.
//  Press H to hide / show it.
//  Uses values from script.js (cam, bank, hovered...)
//  and planets.js (projectPlanets).
// =====================================================

const HUD_COLOR = 'rgba(255, 154, 61, 0.8)';    // main orange lines
const HUD_DIM = 'rgba(170, 190, 220, 0.4)';     // secondary steel-blue lines
const HUD_BRIGHT = '#ffd08a';                    // highlights and readouts
const HUD_PX = 2;                 // size of one HUD "pixel" in screen pixels
const DEGREES_PER_SCREEN = 60;    // compass degrees for one screen width of turning

const hud = document.getElementById('hud');
const hctx = hud.getContext('2d');
let hudVisible = true;
let hudStart = null;
let lockTarget = null;
let lockStart = 0;

// Press H to toggle the HUD
window.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'h' || e.key === 'H') {
    hudVisible = !hudVisible;
    hud.hidden = !hudVisible;
  }
});

// ---------- Pixel drawing helpers ----------

const snap = v => Math.round(v / HUD_PX) * HUD_PX;

function block(x, y, color, size = 1) {
  hctx.fillStyle = color;
  hctx.fillRect(snap(x), snap(y), HUD_PX * size, HUD_PX * size);
}

function hline(x0, x1, y, color) {
  hctx.fillStyle = color;
  hctx.fillRect(snap(Math.min(x0, x1)), snap(y), snap(Math.abs(x1 - x0)) + HUD_PX, HUD_PX);
}

function vline(x, y0, y1, color) {
  hctx.fillStyle = color;
  hctx.fillRect(snap(x), snap(Math.min(y0, y1)), HUD_PX, snap(Math.abs(y1 - y0)) + HUD_PX);
}

function line(x0, y0, x1, y1, color) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) / HUD_PX));
  for (let i = 0; i <= steps; i++) {
    block(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, color);
  }
}

function ring(cx, cy, r, color, dashed = false) {
  const steps = Math.ceil((Math.PI * 2 * r) / HUD_PX);
  for (let i = 0; i < steps; i++) {
    if (dashed && i % 6 > 2) continue;
    const a = (i / steps) * Math.PI * 2;
    block(cx + Math.cos(a) * r, cy + Math.sin(a) * r, color);
  }
}

function text(str, x, y, color, align = 'left') {
  hctx.font = '8px "Press Start 2P", monospace';
  hctx.textAlign = align;
  hctx.textBaseline = 'top';
  hctx.fillStyle = color;
  hctx.fillText(str, Math.round(x), Math.round(y));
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
const toDeg = rad => (rad * 180) / Math.PI;
const toRad = deg => (deg * Math.PI) / 180;

// ---------- Readings from the "ship" ----------

function heading() {
  const deg = (cam / w) * DEGREES_PER_SCREEN;
  return ((deg % 360) + 360) % 360;
}

// ---------- HUD parts ----------

function drawFrame(W, H) {
  const inset = 18, len = 36;
  brackets(W / 2, H / 2, W / 2 - inset, H / 2 - inset, len, HUD_COLOR);
}

// Inner frame: a second, smaller set of corner brackets inside the outer one,
// with tick marks halfway along each side and small square nodes at the corners
function drawInnerFrame(W, H) {
  const left = snap(Math.max(90, W * 0.12)), right = snap(W - Math.max(90, W * 0.12));
  const top = 88, bottom = snap(H - 196);   // clear of the compass and the roll gauge
  if (bottom - top < 160) return;           // screen too short for it
  if (W < 700) return;                      // phones: the name and planets need the room
  const cx = (left + right) / 2, cy = snap((top + bottom) / 2);

  // long corner arms: each one reaches a quarter of the way along its side
  brackets(cx, cy, (right - left) / 2, (bottom - top) / 2, (right - left) * 0.25, HUD_DIM, (bottom - top) * 0.25);

  // tick marks halfway along each side
  vline(cx, top, top + 8, HUD_DIM);
  vline(cx, bottom - 8, bottom, HUD_DIM);
  hline(left, left + 8, cy, HUD_DIM);
  hline(right - 8, right, cy, HUD_DIM);

  // small square nodes just inside each corner
  for (const x of [left + 6, right - 10]) {
    for (const y of [top + 6, bottom - 10]) {
      hctx.fillStyle = HUD_COLOR;
      hctx.fillRect(snap(x), snap(y), 4, 4);
    }
  }

  // keep the frame lines out from behind your name and featured work
  // (keepOut is the name column's screen area, measured in script.js)
  if (keepOut) {
    hctx.clearRect(keepOut.left, keepOut.top, keepOut.right - keepOut.left, keepOut.bottom - keepOut.top);
  }
}

function drawHeadingTape(W) {
  const tapeW = Math.min(420, W * 0.45);
  const cx = snap(W / 2), y = 22;
  const span = 30;                         // degrees shown each side of centre
  const ppd = tapeW / (span * 2);          // pixels per degree
  const hd = heading();

  hline(cx - tapeW / 2, cx + tapeW / 2, y + 14, HUD_DIM);
  for (let d = Math.ceil((hd - span) / 5) * 5; d <= hd + span; d += 5) {
    const x = cx + (d - hd) * ppd;
    const deg = ((d % 360) + 360) % 360;
    const major = deg % 15 === 0;
    vline(x, y + 14 - (major ? 8 : 4), y + 14, major ? HUD_COLOR : HUD_DIM);
    if (deg % 30 === 0) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || pad3(deg);
      text(label, x, y + 22, HUD_DIM, 'center');
    }
  }

  // centre marker (a little down-pointing triangle)
  hline(cx - 4, cx + 4, y, HUD_BRIGHT);
  hline(cx - 2, cx + 2, y + 2, HUD_BRIGHT);
  block(cx, y + 4, HUD_BRIGHT);

  text('HDG ' + pad3(hd), cx + tapeW / 2 + 14, y + 6, HUD_BRIGHT);
}

// =====================================================
//  Star chart (bottom-right): a top-down map of the whole trip.
//  Every planet is a dot at its place along the route, your ship sits at the
//  bottom with a cone showing what's on screen. Click anywhere on it to fly there.
// =====================================================

let chartBox = null;     // where the chart is on screen (null = hidden)
let chartHover = null;   // the planet dot under the mouse, if any

// Every planet's place on the chart. "u" is the position along the route:
// the camera position that puts the planet in the middle of the screen, plus half a screen.
function chartObjects() {
  const along = (X, p) => (X - w / 2) / p + w / 2;
  const spots = shortcutSpots();   // script.js
  return [
    { link: ringedLink, u: along(w * spots.ringed[0], PARALLAX.planets), v: spots.ringed[1], color: COLORS.orangePlanet[4] },
    { link: aboutLink, u: along(w * spots.about[0], PARALLAX.smallPlanet), v: spots.about[1], color: COLORS.bluePlanet[3] },
    { link: contactLink, u: along(w * spots.giant[0] + contactCam, PARALLAX.planets), v: spots.giant[1], color: COLORS.bluePlanet[3] },
    ...projectPlanets.map(p => ({
      link: p.clickable,
      u: along(w * planetSlot(p)[0] + p.anchor, PARALLAX.planets),
      v: planetSlot(p)[1],
      color: p.type.palette[Math.floor(p.type.palette.length * 0.65)],
    })),
  ].filter(o => Number.isFinite(o.u));
}

// The whole route, from the start of the page to the end
function chartRange() {
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  return camAt(Math.max(0, maxScroll)) + w;
}

function drawStarChart(W, H) {
  // big enough to reach up into the inner frame's bottom-right corner;
  // never wider than the space right of the cockpit dashboard
  const boxW = snap(Math.min(340, W / 2 - 330)), boxH = snap(Math.min(200, H * 0.26));
  if (boxW < 140) { chartBox = null; return; }   // no room: small screens and phones
  const x0 = snap(W - 34 - boxW), y0 = snap(H - 46 - boxH);
  chartBox = { x0, y0, boxW, boxH };

  const range = chartRange();
  const pad = 8;
  const toX = u => x0 + pad + (u / range) * (boxW - pad * 2);
  const toY = v => y0 + pad + v * (boxH - pad * 2 - 14);   // leave room for the ship at the bottom

  // box + faint dot grid
  hctx.fillStyle = 'rgba(4, 6, 13, 0.7)';
  hctx.fillRect(x0, y0, boxW, boxH);
  hline(x0, x0 + boxW, y0, HUD_COLOR);
  hline(x0, x0 + boxW, y0 + boxH, HUD_COLOR);
  vline(x0, y0, y0 + boxH, HUD_COLOR);
  vline(x0 + boxW, y0, y0 + boxH, HUD_COLOR);
  for (let gx = x0 + 12; gx < x0 + boxW; gx += 16) {
    for (let gy = y0 + 12; gy < y0 + boxH; gy += 16) {
      hctx.fillStyle = 'rgba(170, 190, 220, 0.15)';
      hctx.fillRect(snap(gx), snap(gy), HUD_PX, HUD_PX);
    }
  }

  // your ship + its view cone (what's on screen right now)
  const shipX = toX(cam + w / 2), shipY = y0 + boxH - 10;
  const viewL = toX(cam), viewR = toX(cam + w);
  hctx.fillStyle = 'rgba(255, 154, 61, 0.08)';
  hctx.beginPath();
  hctx.moveTo(shipX, shipY);
  hctx.lineTo(viewL, y0 + 2);
  hctx.lineTo(viewR, y0 + 2);
  hctx.closePath();
  hctx.fill();
  line(shipX, shipY, viewL, y0 + 2, HUD_DIM);
  line(shipX, shipY, viewR, y0 + 2, HUD_DIM);

  // planet dots
  const objects = chartObjects();
  chartHover = null;
  for (const o of objects) {
    o.x = toX(o.u);
    o.y = toY(o.v);
    if (pointer.x >= 0 && Math.hypot(pointer.x - o.x, pointer.y - o.y) < 8) chartHover = o;
  }
  for (const o of objects) {
    const lit = o === chartHover || o.link === hovered;
    hctx.fillStyle = lit ? HUD_BRIGHT : o.color;
    hctx.fillRect(snap(o.x) - 2, snap(o.y) - 2, 4, 4);
    if (lit) brackets(o.x, o.y, 6, 6, 3, HUD_BRIGHT);
  }

  // ship marker (a little triangle pointing up)
  block(shipX, shipY - 4, HUD_BRIGHT);
  hline(shipX - 2, shipX + 2, shipY - 2, HUD_BRIGHT);
  hline(shipX - 4, shipX + 4, shipY, HUD_BRIGHT);

  // label: the hovered planet's name, otherwise the chart's title
  const name = chartHover && chartHover.link.label.replace(/^▶ /, '');
  text(name ? '▸ ' + name : 'STAR CHART', x0 + boxW / 2, y0 + boxH + 8,
       name ? HUD_BRIGHT : HUD_DIM, 'center');

  // remember where things are, for clicks
  chartBox.toU = sx => ((sx - x0 - pad) / (boxW - pad * 2)) * range;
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
  const near = chartObjects()
    .map(o => ({ o, d: Math.hypot(e.clientX - (o.x ?? -999), e.clientY - (o.y ?? -999)) }))
    .sort((a, b) => a.d - b.d)[0];
  const u = near && near.d < 8 ? near.o.u : chartBox.toU(e.clientX);
  const targetCam = u - w / 2;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  const top = clamp((targetCam / (w * TURN_PER_SCREEN)) * window.innerHeight, 0, maxScroll);
  window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
}, true);

function drawHint(W, H) {
  if (W < 700) return;                 // phones have no H key, and it would hit the dashboard
  text('[H] HIDE HUD', 34, H - 42, HUD_DIM);
}

// Brackets that snap onto the planet you're pointing at
function drawTargetLock(time) {
  if (hovered !== lockTarget) {
    lockTarget = hovered;
    lockStart = time;
  }
  if (!hovered || hovered.x === undefined) return;

  const pos = sceneToScreen(hovered.x, hovered.y);
  const t = reduceMotion ? 1 : Math.min(1, (time - lockStart) / 250);
  const size = hovered.radius * PIXEL * (1 + (1 - t) * 0.8) + 8;  // shrinks in as it locks
  brackets(pos.x, pos.y, size, size, 12, t < 1 ? HUD_COLOR : HUD_BRIGHT);
  if (t >= 1) text('TARGET LOCKED', pos.x, pos.y + size + 8, HUD_BRIGHT, 'center');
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
  // fade out in a few pixel-ish steps once the hold time is over
  const fade = reduceMotion ? 1 : 1 - Math.ceil(clamp((gone - SCAN_HOLD) / SCAN_FADE) * 4) / 4;
  if (fade <= 0) return;

  // sits above the star chart; if the chart is hidden, in the corner above the dashboard
  const boxW = chartBox ? chartBox.boxW - 30 : 190, boxH = 74;
  const x = chartBox ? chartBox.x0 : snap(W - 34 - boxW);
  const y = snap((chartBox ? chartBox.y0 - 22 : H - 84 - 16) - boxH);

  const before = hctx.globalAlpha;
  hctx.globalAlpha = before * fade;

  hctx.fillStyle = 'rgba(4, 6, 13, 0.8)';
  hctx.fillRect(x, y, boxW, boxH);
  hline(x, x + boxW, y, HUD_COLOR);
  hline(x, x + boxW, y + boxH, HUD_COLOR);
  vline(x, y, y + boxH, HUD_COLOR);
  vline(x + boxW, y, y + boxH, HUD_COLOR);

  // name, cut short with … if it doesn't fit (8px font = 8px per letter)
  const maxChars = Math.floor((boxW - 20) / 8) - 7;   // room left after "TARGET "
  let name = scanTarget.label.replace(/^▶ /, '');
  if (name.length > maxChars) name = name.slice(0, maxChars - 1) + '…';
  text('TARGET ' + name, x + 10, y + 8, HUD_BRIGHT);

  // scan bar: 8 cells filling over ~0.3s
  const progress = reduceMotion ? 1 : clamp((time - scanSince) / 300);
  text('SCAN', x + 10, y + 24, HUD_DIM);
  for (let i = 0; i < 8; i++) {
    hctx.fillStyle = i < Math.round(progress * 8) ? HUD_COLOR : 'rgba(22, 34, 54, 0.9)';
    hctx.fillRect(x + 54 + i * 12, y + 24, 8, 8);
  }

  if (progress >= 1) {                        // details appear once the scan is done
    const info = scanTarget.info;
    text('TYPE  ' + info.type, x + 10, y + 40, HUD_BRIGHT);
    text('MOONS ' + info.moons + '   RING ' + (info.ring ? 'YES' : 'NO'), x + 10, y + 56, HUD_BRIGHT);
  }

  hctx.globalAlpha = before;
}

// System readout under the compass: "ENTERING WORK SYSTEM" blinks as you arrive in a
// solar system, then its name stays there (dimmer) while you're in it. Uses planets.js.
let readoutSystem = null;
let readoutSince = 0;

function drawSystemReadout(W, time) {
  const sys = currentSystem();
  if (sys !== readoutSystem) { readoutSystem = sys; readoutSince = time; }
  if (!sys) return;

  const age = time - readoutSince;
  const color = sys.theme ? sys.theme.accent : HUD_BRIGHT;
  if (age < 2000 && !reduceMotion) {
    if (Math.floor(age / 250) % 2 === 0) text('ENTERING ' + sys.name, W / 2, 78, color, 'center');
  } else {
    const before = hctx.globalAlpha;
    hctx.globalAlpha = before * 0.7;
    text(sys.name, W / 2, 78, color, 'center');
    hctx.globalAlpha = before;
  }
}

// Side gauge: THR (thrust: how fast you're turning) on the right
let thrust = 0;
let lastHudCam = null;
let lastHudTime = null;

function drawGauges(W, H, time) {
  if (W < 700) return;                   // no room next to the content on phones

  // thrust rises quickly while you scroll and drains slowly when you stop
  if (lastHudCam !== null && time > lastHudTime) {
    const dt = Math.min(3, (time - lastHudTime) / 16.67);
    const target = clamp(Math.abs(cam - lastHudCam) / dt / MAX_TURN_SPEED);
    thrust += (target - thrust) * Math.min(1, (target > thrust ? 0.2 : 0.03) * dt);
  }
  lastHudCam = cam;
  lastHudTime = time;

  gauge(W - 46, H, thrust, 'THR', true);
}

function gauge(x, H, value, label, hot) {
  const top = snap(H * 0.22), bottom = snap(H * 0.6);   // ends above the star chart
  const w = 12, segH = 6, gap = 2;
  const count = Math.floor((bottom - top) / (segH + gap));
  const lit = Math.round(value * count);

  // frame
  hline(x - 4, x + w + 2, top - 4, HUD_DIM);
  hline(x - 4, x + w + 2, bottom + 2, HUD_DIM);
  vline(x - 4, top - 4, bottom + 2, HUD_DIM);
  vline(x + w + 2, top - 4, bottom + 2, HUD_DIM);

  for (let i = 0; i < count; i++) {
    const on = i < lit;
    hctx.fillStyle = !on ? 'rgba(22, 34, 54, 0.8)'
      : hot && i >= count * 0.8 ? HUD_BRIGHT      // top of the thrust bar glows
      : HUD_COLOR;
    hctx.fillRect(snap(x), bottom - (i + 1) * (segH + gap), w, segH);
  }
  text(label, x + w / 2, bottom + 10, HUD_DIM, 'center');
}

// Cockpit dashboard: a low console along the bottom, behind the INSTRUCTIONS button,
// with blinking indicator lights and little switches
function drawDashboard(W, H, time) {
  const dw = snap(Math.min(560, W - 80)), dh = 84, step = 8;
  const x0 = snap(W / 2 - dw / 2), y0 = snap(H - dh), x1 = x0 + dw;

  // body with stepped (pixel) top corners
  hctx.fillStyle = 'rgba(12, 18, 32, 0.85)';
  hctx.fillRect(x0 + step * 2, y0, dw - step * 4, dh);
  hctx.fillRect(x0 + step, y0 + step, dw - step * 2, dh - step);
  hctx.fillRect(x0, y0 + step * 2, dw, dh - step * 2);

  // border following the steps
  const edge = 'rgba(255, 154, 61, 0.5)';
  hline(x0 + step * 2, x1 - step * 2, y0, edge);
  for (const [cornerX, dir] of [[x0, 1], [x1 - HUD_PX, -1]]) {
    vline(cornerX + dir * step * 2, y0, y0 + step, edge);
    hline(cornerX + dir * step, cornerX + dir * step * 2, y0 + step, edge);
    vline(cornerX + dir * step, y0 + step, y0 + step * 2, edge);
    hline(cornerX, cornerX + dir * step, y0 + step * 2, edge);
    vline(cornerX, y0 + step * 2, H, edge);
  }

  if (W < 700) return;                   // phones: just the panel, no room for lights

  // indicator lights: 2 rows x 5 on each side of the button, each blinking at its own pace
  const colors = [HUD_COLOR, HUD_BRIGHT, '#a9bcd8', '#e0622b'];
  const size = 6, spacing = 14, clusterW = 4 * spacing + size;
  for (const side of [-1, 1]) {
    const cx = side < 0 ? W / 2 - 144 - clusterW : W / 2 + 144;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 5; c++) {
        const id = (side + 1) * 10 + r * 5 + c;
        const period = 600 + hash(id, 2, 5) * 1800;
        const steady = hash(id, 4, 5) > 0.7;          // some lights just stay on
        const on = reduceMotion || steady ||
          Math.floor((time + hash(id, 3, 5) * period) / period) % 2 === 0;
        hctx.fillStyle = on ? colors[Math.floor(hash(id, 1, 9) * colors.length)] : 'rgba(22, 34, 54, 0.9)';
        hctx.fillRect(snap(cx + c * spacing), y0 + 24 + r * spacing, size, size);
      }
    }
    // three little switches under the lights
    for (let i = 0; i < 3; i++) {
      const sx = snap(cx + 4 + i * 22), sy = y0 + 56;
      hctx.fillStyle = 'rgba(4, 6, 13, 0.9)';
      hctx.fillRect(sx, sy, 6, 14);
      hctx.fillStyle = HUD_DIM;
      hctx.fillRect(sx, hash(i, side + 2, 3) > 0.5 ? sy : sy + 8, 6, 6);
    }
  }
}

// ---------- Called by script.js every frame ----------

function drawHUD(time) {
  if (!hudVisible) return;
  if (hud.width !== window.innerWidth || hud.height !== window.innerHeight) {
    hud.width = window.innerWidth;
    hud.height = window.innerHeight;
  }
  const W = hud.width, H = hud.height;
  hctx.clearRect(0, 0, W, H);

  // boot-up: fade in over ~0.8s in a few steps, like an old screen warming up
  if (hudStart === null) hudStart = time;
  const age = time - hudStart;
  hctx.globalAlpha = reduceMotion ? 1 : Math.ceil(Math.min(1, age / 800) * 4) / 4;

  drawDashboard(W, H, time);
  drawFrame(W, H);
  drawInnerFrame(W, H);
  drawGauges(W, H, time);
  drawHeadingTape(W);
  drawStarChart(W, H);
  drawScanPanel(W, H, time);   // after the chart: it sits on top of it
  drawHint(W, H);
  drawSystemReadout(W, time);
  drawTargetLock(time);

  // hand cursor while over the star chart
  if (overChart(pointer.x, pointer.y) && isBackground(document.elementFromPoint(pointer.x, pointer.y))) {
    document.body.classList.add('pointing');
  }

  if (!reduceMotion && age < 3000 && Math.floor(age / 400) % 2 === 0) {
    text('NAV SYSTEMS ONLINE', W / 2, 78, HUD_BRIGHT, 'center');
  }
  hctx.globalAlpha = 1;
}
