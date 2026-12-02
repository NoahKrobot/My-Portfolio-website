// =====================================================
//  Pixel-art space background
//  Everything is drawn on a tiny canvas and then scaled
//  up, so each art pixel becomes a chunky square block.
//
//  Scrolling = steering a spaceship: the view turns to
//  the right (and can bank/tilt while turning, see MAX_BANK).
//  Project planets (planets.js) are placed so that each
//  solar system turns into view next to its section.
// =====================================================

const PIXEL = 4; // screen size of one art pixel. Try 3 (finer) or 6 (chunkier).

// ---- Spaceship controls (play with these!) ----
// Tuned to be easy on the eyes (less motion = less dizzy). The old, livelier values
// are in brackets. If you change TURN_PER_SCREEN, scale the .system height in
// styles.css the other way, so the solar systems stay the same distance apart.
const TURN_PER_SCREEN = 0.4; // how far the view turns (in screen widths) per screen of scrolling [0.6]
const MAX_BANK = 0;          // max tilt while turning, in radians (0.05 ≈ 3°). 0 = no tilt at all [0.05]
const BANK_STRENGTH = 0.025; // how much turning speed turns into tilt
const STEERING = 0.1;        // how quickly the ship follows the scroll (lower = floatier) [0.07]
const BRAKE_SOFTNESS = 1;    // how gently the brake stops the ship: 0 = stops dead,
                             // 1 = smooth ease-out, 2 = longer coast before stopping
const MAX_TURN_SPEED = 1.6;  // speed limit for turning, in art pixels per frame,
                             // so a fast scroll never whips the view around [2.5]

// ---- Hyperspace jump (clicking a planet on the star chart, see hud.js) ----
const WARP_TIME = 1200;      // how long a jump takes, in ms (the camera jumps halfway through)
const WARP_MIN_SCREENS = 0.5; // shorter hops than this (in screen widths) just glide there
const WARP_STREAK = 14;      // how long the star streaks get at full warp, in art pixels
const WARP_GLOW = 0.35;      // how bright the glow gets at the moment of the jump (0 = none)
const WARP_COLOR = '#cfe0ff'; // the glow's colour: a soft blue-white
const ARRIVE_GLIDE = 12;     // the jump lands this many art pixels short, then glides in
const ARRIVE_LOCK = 4000;    // ms the HUD stays locked on the planet you jumped to

// ---- Frame rate (how hard the graphics card works) ----
// Full speed while something moves; while you just read, only the twinkling
// stars, drifting dust and the moon move, and those look fine at a low rate.
// Also stops 120/144Hz screens from drawing 2-3x as often for no visible gain.
const FPS_MOVING = 60;       // flying, hovering, HUD animations
const FPS_IDLE = 15;         // nothing moving
const FPS_SHOOTING = 30;     // only a shooting star crossing (fast enough for a smooth streak)
// Lite mode, for computers without a (good) graphics card: switched on
// automatically (see detectLowPower), or add ?lite=1 to the URL to try it
// (?lite=0 forces it off).
const LITE_FPS_MOVING = 30;
const LITE_FPS_IDLE = 8;

// How much each layer moves when turning (bigger = closer to you).
// Keeping these values close together = calmer, less "swimmy" motion.
const PARALLAX = {
  background: 0.5,           // [0.25]
  stars: [0.6, 0.68, 0.76],  // far, mid, near [0.4, 0.55, 0.7]
  aboutPlanet: 0.85,         // [0.75]
  suns: 0.9,                 // a little further away than the planets [0.8]
  planets: 1,
};

const COLORS = {
  // Midnight navy: a near-black blue sky and steel-blue clouds, so the orange
  // is the only warm colour and stands out
  sky:          ['#04060d', '#070c18', '#0b1324', '#101b31', '#15233e'],
  nebulaCool:   ['#122640', '#1b3a5e', '#2c5a85', '#5f8fb8'],
  nebulaOrange: ['#3a1810', '#7a2e16', '#c4541f', '#ff9a3d'],
  orangePlanet: ['#1a0c0a', '#4a1a12', '#a3332f', '#e0622b', '#ff9a3d', '#ffd08a'],
  goldPlanet:   ['#1e1410', '#4a3018', '#8a5a24', '#c8923a', '#ecc272', '#fbe8b8'],
  bluePlanet:   ['#0c1424', '#1c2e4a', '#36557c', '#6b8fb8', '#b4cbe6'],
  steelRing:    ['#2a3a52', '#8098b8', '#d0dcec'],
  orangeRing:   ['#5a1d14', '#e0622b', '#ffd08a'],
  moon:         ['#161a22', '#30384a', '#5c6680', '#a6b0c4'],
  silverMoon:   ['#1c212c', '#3c4558', '#7a849a', '#c4ccda', '#eef1f6'],   // the Education moon
  stars:        ['#3c4a66', '#a9bcd8', '#f4f1ea', '#ffc56b'],
  shooting:     ['#fff4e0', '#ffd08a', '#ff9a3d', '#e0622b', '#9a3438'],
};

// Each solar system's own look (matched by data-system in index.html).
// While you're in a system, its nebula colours fade in over the normal blue + orange.
//   nebulaCool / nebulaOrange     replace the two cloud colours (dark → bright)
//   sun                           the system's pixel sun (dark glow → white-hot core)
//   accent                        colour of the HUD's "ENTERING ..." readout
const SYSTEM_THEMES = {
  work: {      // warm: deep red clouds, golden dust, an amber sun
    nebulaCool: ['#3a1218', '#6e1e24', '#a8342e', '#d8604a'],
    nebulaOrange: ['#6b2a12', '#b0521c', '#e88a2c', '#ffc56b'],
    sun: ['#7a2f12', '#e0622b', '#ff9a3d', '#ffd08a', '#fff4d0'],
    accent: '#ffc56b',
  },
  college: {   // icy: bright steel-blue clouds, silver dust, a white-blue sun
    nebulaCool: ['#16304a', '#24507a', '#4a80b0', '#a0c8e8'],
    nebulaOrange: ['#28323e', '#46566a', '#7890a8', '#c8d6e6'],
    sun: ['#1c3450', '#4a7ab0', '#9cc4ec', '#e0eeff', '#ffffff'],
    accent: '#a9c8ec',
  },
  ai: {        // teal: blue clouds, mint dust, a cyan sun
    nebulaCool: ['#10294f', '#174a7a', '#2678a8', '#56b8d8'],
    nebulaOrange: ['#123f40', '#1c6e66', '#33a890', '#8ee8c4'],
    sun: ['#103a4a', '#1a6b8a', '#3fb8d0', '#9cecf0', '#f0ffff'],
    accent: '#7fe3e0',
  },
};

const canvas = document.getElementById('space');
const ctx = canvas.getContext('2d');
// Animations off: the visitor's choice from the hero button (remembered), or
// else their system's reduced-motion setting. Can change while the page is
// open (setReduceMotion, below), so other files read it each time.
const MOTION_KEY = 'animations';
function savedMotion() {
  try { return localStorage.getItem(MOTION_KEY); } catch { return null; }   // storage can be blocked
}
let reduceMotion = savedMotion() ? savedMotion() === 'off'
                                 : window.matchMedia('(prefers-reduced-motion: reduce)').matches;
document.documentElement.classList.toggle('no-motion', reduceMotion);

// true on phone-sized screens (the same 700px line as hud.js and styles.css)
const isNarrow = () => window.innerWidth < 700;

// Where the shortcut planets sit, as [x, y] fractions of the screen.
// The ringed Projects planet sits half off the right edge on purpose, so it's
// clear there's more to see if you scroll.
// The About me planet is big and rises from the bottom edge, cut off by it: its
// third number is how far its centre sits below the bottom, in planet radii
// (negative: above it, so more of it shows; phones show more, over the console).
// Phones get their own spots: lower down (the name is at the top).
function shortcutSpots() {
  return isNarrow()
    ? { gold: [0.56, 0.64], ringed: [0.97, 0.42], about: [0.2, 1, -0.3], giant: [0.6, 0.55] }
    : { gold: [0.64, 0.5], ringed: [0.97, 0.32], about: [0.22, 1, 0.1], giant: [0.8, 0.55] };
}

// The scene is a bit bigger than the screen (by `margin` on each side), so the
// corners are still filled when we tilt. With tilt on, it's drawn on its own
// canvas first and then copied rotated to the screen. With no tilt (MAX_BANK = 0)
// that copy would be a whole extra screenful of work every frame, so the scene is
// drawn straight onto the screen canvas, just shifted by the margin.
const TILT = MAX_BANK > 0;
const scene = TILT ? document.createElement('canvas') : null;
const sctx = TILT ? scene.getContext('2d') : ctx;

// ---------- Helpers ----------

// Ordered dithering pattern: lets us fake smooth gradients with only a few colours.
const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map(row => row.map(v => (v + 0.5) / 16));

const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));

// Turn a value 0..1 into a palette index, dithered per pixel.
function pickIndex(count, value, x, y) {
  return Math.min(count - 1, Math.floor(clamp(value) * (count - 1) + BAYER[y & 3][x & 3]));
}

// Smooth random "cloudy" noise, used for nebulas and planet stripes.
function hash(x, y, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// period (optional): make the noise repeat every `period` units sideways,
// so an image made with it can be tiled with no visible seam.
function noise(x, y, seed, period = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  let xa = x0, xb = x0 + 1;
  if (period) {
    xa = ((xa % period) + period) % period;
    xb = ((xb % period) + period) % period;
  }
  const a = hash(xa, y0, seed), b = hash(xb, y0, seed);
  const c = hash(xa, y0 + 1, seed), d = hash(xb, y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x, y, seed, period = 0) {
  let sum = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < 4; i++) {
    sum += noise(x * freq, y * freq, seed + i, period * freq) * amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / 0.9375;
}

const rgbCache = {};
function hexToRgb(hex) {
  if (!rgbCache[hex]) {
    const n = parseInt(hex.slice(1), 16);
    rgbCache[hex] = [n >> 16, (n >> 8) & 255, n & 255];
  }
  return rgbCache[hex];
}

// Build an off-screen image pixel by pixel. colorAt(x, y) returns a hex colour or null.
function makeLayer(w, h, colorAt) {
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const lctx = layer.getContext('2d');
  const img = lctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const color = colorAt(x, y);
      if (!color) continue;
      const [r, g, b] = hexToRgb(color);
      const i = (y * w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = g;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  }
  lctx.putImageData(img, 0, 0);
  return layer;
}

// ---------- Static art (drawn once, reused every frame) ----------

const NEBULA_STRENGTH = 0.8; // 1 = bold clouds, lower = calmer background

// A seamless panorama: it repeats sideways, so you can turn forever.
// bw must be a multiple of 100 so the noise lines up at the seam.
// Returns the same picture in several colourings: { base, work, college, ai }.
function renderBackground(bw, bh) {
  // First work out which colour each pixel gets, like a paint-by-numbers sheet:
  //   0-9 = sky shade, 10-19 = orange cloud shade, 20-29 = blue cloud shade.
  // (The noise is the slow part, so it's only done once.)
  const numbers = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      numbers[y * bw + x] = backgroundNumber(x, y, bw);
    }
  }

  // ...then paint that sheet with each set of colours
  const paint = (cool, orange) => makeLayer(bw, bh, (x, y) => {
    const n = numbers[y * bw + x];
    return n < 10 ? COLORS.sky[n] : n < 20 ? orange[n - 10] : cool[n - 20];
  });
  const versions = { base: paint(COLORS.nebulaCool, COLORS.nebulaOrange) };
  for (const [id, theme] of Object.entries(SYSTEM_THEMES)) {
    versions[id] = paint(theme.nebulaCool, theme.nebulaOrange);
  }
  return versions;
}

function backgroundNumber(x, y, bw) {
  const sy = (y - margin) / h;
  const sky = pickIndex(COLORS.sky.length, sy, x, y);

  // A wavy "milky way" band where the nebula clouds live
  const wave = Math.cos((x / bw) * Math.PI * 2 * 2);
  const band = clamp(1 - Math.abs(sy - (0.5 + 0.33 * wave)) * 3);
  if (band <= 0) return sky;

  const orange = clamp((fbm(x * 0.03, y * 0.03, 50, bw * 0.03) - 0.5) * 3) * band;
  const o = pickIndex(COLORS.nebulaOrange.length + 1, orange * NEBULA_STRENGTH * 0.85, x, y);
  if (o > 0) return 10 + o - 1;

  const cool = clamp((fbm(x * 0.02, y * 0.02, 1, bw * 0.02) - 0.35) * 2.5) * band;
  const p = pickIndex(COLORS.nebulaCool.length + 1, cool * NEBULA_STRENGTH * 0.8, x, y);
  if (p > 0) return 20 + p - 1;

  return sky;
}

const LIGHT = [-0.5, -0.55, 0.67].map((v, _, a) => v / Math.hypot(...a)); // light from top-left
const RING_TILT = -0.35;

function renderPlanet(R, palette, ringPalette, seed, tilt = RING_TILT) {
  const size = Math.ceil(R * (ringPalette ? 4.6 : 2.2)) + 2;
  const c = size / 2;
  const cos = Math.cos(tilt), sin = Math.sin(tilt);

  const layer = makeLayer(size, size, (x, y) => {
    const dx = x + 0.5 - c, dy = y + 0.5 - c;
    const inPlanet = dx * dx + dy * dy <= R * R;

    if (ringPalette) {
      // Rotate into the ring's tilted frame and test an ellipse
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      const e = Math.hypot(u / (R * 2.1), v / (R * 0.5));
      const onRing = e > 0.62 && e < 1 && !(e > 0.8 && e < 0.85);
      // front half of the ring (v > 0) covers the planet, back half hides behind it
      if (onRing && (v > 0 || !inPlanet)) {
        let shade = e < 0.8 ? 0.5 : e < 0.95 ? 1 : 0.3;
        if (v < 0) shade -= 0.35;
        return ringPalette[pickIndex(ringPalette.length, shade, x, y)];
      }
    }

    if (!inPlanet) return null;

    // Sphere shading + horizontal gas-giant stripes
    const nx = dx / R, ny = dy / R;
    const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
    let light = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
    light = light * 0.85 + 0.1;
    light += (fbm(nx * 2 + 10, ny * 6, seed) - 0.5) * 0.5;
    return palette[pickIndex(palette.length, light, x, y)];
  });

  return { canvas: layer, c };
}

// A pixel sun: a bright core, a dithered glow around it and four little light spikes.
// palette goes from the faint outer glow to the white-hot centre (5 colours).
function renderSun(r, palette, seed) {
  const reach = r * 3.2;                       // how far the spikes reach
  const size = Math.ceil(reach * 2) + 2;
  const c = size / 2;

  const layer = makeLayer(size, size, (x, y) => {
    const dx = x + 0.5 - c, dy = y + 0.5 - c;
    const d = Math.hypot(dx, dy);

    // core: hottest in the middle, with a little boiling surface texture
    if (d <= r) {
      const heat = 1 - (d / r) ** 2 * 0.55 + (fbm(dx * 0.4 + seed, dy * 0.4, seed) - 0.5) * 0.35;
      return palette[1 + pickIndex(palette.length - 1, heat, x, y)];
    }

    // spikes along the four main directions, thinning out towards the tips
    const onSpike = (Math.abs(dx) < 1 || Math.abs(dy) < 1) && d < reach;
    if (onSpike) {
      const t = 1 - (d - r) / (reach - r);
      return palette[pickIndex(4, t * 0.9 + 0.1, x, y)];
    }

    // soft glow: dithered rings that fade out
    const fall = 1 - (d - r) / (r * 1.4);      // 1 at the core's edge, 0 where the glow ends
    if (fall <= 0) return null;
    const i = pickIndex(3, fall * fall * 0.6, x, y);   // 0 = empty, 1-2 = the two darkest colours
    return i > 0 ? palette[i - 1] : null;
  });

  return { canvas: layer, c };
}

// A 1-pixel outline around a sprite, shown on hover
function makeOutline(src, color = '#fff4e0') {
  const sw = src.width, sh = src.height;
  const alpha = src.getContext('2d').getImageData(0, 0, sw, sh).data;
  const solid = (x, y) => x >= 0 && y >= 0 && x < sw && y < sh && alpha[(y * sw + x) * 4 + 3] > 0;
  return makeLayer(sw + 2, sh + 2, (x, y) => {
    const sx = x - 1, sy = y - 1;
    if (solid(sx, sy)) return null;
    return solid(sx - 1, sy) || solid(sx + 1, sy) || solid(sx, sy - 1) || solid(sx, sy + 1)
      ? color
      : null;
  });
}

// ---------- Scene state ----------

let w, h, margin, R;
let sceneW, sceneH; // scene size in art pixels
let background, ringedPlanet, moon, aboutPlanet, giantPlanet, goldPlanet;
let contactCam = 0; // where the camera faces when the contact section is centred
let stars = [];
let shooters = [];
let nextShooter = 1500;
let lastTime = 0;
let cam = 0;   // how far we've turned (in art pixels)
let bank = 0;  // current tilt (radians)
let lastScrollY = 0; // scroll position last frame (for the brake)
let shipSpeed = 0;   // how fast the ship is turning right now (for the brake)
const mouse = { x: 0, y: 0, tx: 0, ty: 0 };

// Brake: stop the ship where it is, even if it's still gliding to catch up with
// the scroll. We move the (invisible) page scroll to match the ship, so from here
// on it just follows whatever you do next. Used when you scroll the other way or click.
function brakeShip() {
  const gap = camAt(window.scrollY) - cam;      // how far the ship still has to go
  if (reduceMotion || warp || Math.abs(gap) <= 2) return false;
  // Don't stop dead: leave a short stopping distance, so the ship eases to a halt.
  // It's based on the current speed, so a fast glide takes a little longer to stop.
  const stopping = Math.min(Math.abs(gap), (Math.abs(shipSpeed) / STEERING) * BRAKE_SOFTNESS);
  const stopAt = cam + Math.sign(gap) * stopping;
  window.scrollTo({ top: (stopAt / (w * TURN_PER_SCREEN)) * window.innerHeight, behavior: 'instant' });
  lastScrollY = window.scrollY;
  return true;
}

// ---------- Hyperspace jump ----------
// Fast travel from the star chart: the stars stretch into streaks, a soft glow
// covers the screen, the camera jumps straight to the target under the glow, and
// the streaks shrink back. Then the HUD locks on to the planet you jumped to.

let warp = null;         // the jump in progress: { start, dir, top, link, jumped }
let arrivalLock = null;  // the planet the HUD locks on to after a jump
let arrivalUntil = 0;    // when that lock lets go

// Jump so the page is scrolled to `top`. `link` is the planet to lock on to (or null).
function startWarp(top, link) {
  if (warp) return;
  const distance = Math.abs(camAt(top) - cam);
  if (reduceMotion || distance < w * WARP_MIN_SCREENS) {
    // close by (or reduced motion): just glide there, like scrolling
    window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
    lockOnArrival(link, performance.now());
    if (reduceMotion) requestAnimationFrame(frame);
    return;
  }
  arrivalLock = null;
  warp = { start: performance.now(), dir: Math.sign(camAt(top) - cam), top, link, jumped: false };
}

function lockOnArrival(link, time) {
  arrivalLock = link;
  arrivalUntil = time + ARRIVE_LOCK;
}

// 0 → 1 over the first half of the jump (speeding up), 1 → 0 over the second (settling)
function warpStrength(time) {
  if (!warp) return 0;
  const p = clamp((time - warp.start) / WARP_TIME, 0, 1);
  return p < 0.5 ? (p / 0.5) ** 2 : (1 - (p - 0.5) / 0.5) ** 2;
}

// Letting go of the lock as soon as you take the controls again
['wheel', 'touchstart'].forEach(type =>
  window.addEventListener(type, () => (arrivalLock = null), { passive: true }));
window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) arrivalLock = null;
});

// ---------- Frame rate & lite mode ----------

let lastDraw = 0;     // when the scene was last drawn
let frameWasBusy = false; // whether that was a full-speed frame (for the speed check)
let wakeUntil = 0;    // draw at full speed until then (set by any input)
let lowPower = false; // lite mode (see below)

let sleepTimer = null; // while idle, the loop sleeps until the next idle frame is due

// Something happened (input, a jump, a dialog closed): draw at full speed for a bit,
// starting right now if the loop is asleep
function wake(ms = 800) {
  wakeUntil = Math.max(wakeUntil, performance.now() + ms);
  if (sleepTimer !== null) {
    clearTimeout(sleepTimer);
    sleepTimer = null;
    requestAnimationFrame(frame);
  }
}

// Run frame() again in `delay` ms. Short waits use the next screen refresh; longer
// ones sleep on a timer, so an idle page doesn't wake up 60+ times a second for nothing.
function scheduleFrame(delay) {
  if (delay <= 8) { requestAnimationFrame(frame); return; }
  sleepTimer = setTimeout(() => {
    sleepTimer = null;
    requestAnimationFrame(frame);
  }, delay - 6);   // wake a bit early and let the next screen refresh do the drawing
}

// Is anything moving that needs the full frame rate?
function isBusy(time) {
  return !!warp || time < wakeUntil ||
    Math.abs(camAt(window.scrollY) - cam) > 0.05 ||                    // the ship is still gliding
    Math.abs(mouse.tx - mouse.x) > 0.003 || Math.abs(mouse.ty - mouse.y) > 0.003 ||   // parallax easing
    Math.abs(bank) > 0.001 ||
    hudAnimating(time);                                                // hud.js
}

function enableLowPower() {
  if (lowPower) return;
  lowPower = true;
  document.body.classList.add('lite');   // styles.css drops the scanlines and glass blur
}

// No graphics card (the browser draws everything with the CPU) = lite mode straight away
function detectLowPower() {
  const forced = new URLSearchParams(location.search).get('lite');
  if (forced !== null) return forced !== '0';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return true;                                   // graphics acceleration is off
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();   // give it back straight away
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

// ...or, if it turns out the computer can't keep up: watch the first couple of
// seconds of flying, and switch to lite mode if frames take too long.
const SLOW_FRAME_MS = 28;   // average time between busy frames that counts as "struggling"
const slowCheck = { samples: [], done: new URLSearchParams(location.search).has('lite') };
function checkSpeed(time, interval) {
  if (slowCheck.done || interval > 150) return;   // ignore hiccups like switching tabs
  slowCheck.samples.push(interval);
  if (slowCheck.samples.length < 60) return;
  const avg = slowCheck.samples.reduce((a, b) => a + b, 0) / slowCheck.samples.length;
  if (avg > SLOW_FRAME_MS) enableLowPower();
  slowCheck.done = true;
}

// Where the camera points for a given scroll position
function camAt(scrollY) {
  return (scrollY / window.innerHeight) * w * TURN_PER_SCREEN;
}

// Where the camera points when an element is centred on screen
function camForElement(el) {
  const rect = el.getBoundingClientRect();
  const centredScroll = rect.top + window.scrollY + rect.height / 2 - window.innerHeight / 2;
  return camAt(Math.max(0, centredScroll));
}

// Re-place everything that is anchored to page sections (call when the layout changes)
function layout() {
  if (w === undefined) return;
  const contact = document.getElementById('contact');
  contactCam = contact ? camForElement(contact) : 0;
  layoutProjectPlanets(); // planets.js
}

function setup() {
  w = Math.ceil(window.innerWidth / PIXEL);
  h = Math.ceil(window.innerHeight / PIXEL);

  // The art is made at low resolution (w x h), but the screen canvas is full
  // size, so things can glide 1 screen pixel at a time instead of jumping 4.
  canvas.width = w * PIXEL;
  canvas.height = h * PIXEL;

  // extra border so tilted corners never show empty space
  margin = Math.ceil(Math.max(w, h) * Math.sin(MAX_BANK)) + 4;
  sceneW = w + margin * 2;
  sceneH = h + margin * 2;
  if (TILT) {
    scene.width = sceneW * PIXEL;
    scene.height = sceneH * PIXEL;
  }

  background = renderBackground(Math.max(800, Math.ceil((sceneW * 2) / 100) * 100), sceneH);

  R = Math.max(10, Math.round(Math.min(w, h) * 0.14));
  ringedPlanet = renderPlanet(R, COLORS.orangePlanet, COLORS.steelRing, 11);
  ringedPlanet.outline = makeOutline(ringedPlanet.canvas);
  // the gold planet's moon (→ Education): big enough to point at
  moon = renderPlanet(Math.max(3, Math.round(R * 0.28)), COLORS.silverMoon, null, 3);
  moon.radius = Math.max(3, Math.round(R * 0.28));
  moon.outline = makeOutline(moon.canvas);
  aboutPlanet = renderPlanet(Math.max(8, Math.round(R * 1.2)), COLORS.bluePlanet, null, 5);
  aboutPlanet.radius = Math.max(8, Math.round(R * 1.2));
  aboutPlanet.outline = makeOutline(aboutPlanet.canvas);
  giantPlanet = renderPlanet(Math.round(R * 1.3), COLORS.bluePlanet, COLORS.orangeRing, 21, 0.25);
  giantPlanet.radius = Math.round(R * 1.3);
  giantPlanet.outline = makeOutline(giantPlanet.canvas);
  goldPlanet = renderPlanet(Math.round(R * 0.9), COLORS.goldPlanet, null, 31);
  goldPlanet.radius = Math.round(R * 0.9);
  goldPlanet.outline = makeOutline(goldPlanet.canvas);

  stars = Array.from({ length: Math.floor((sceneW * sceneH) / 180) }, () => {
    const roll = Math.random();
    return {
      x: Math.random() * sceneW,
      y: Math.random() * sceneH,
      layer: roll < 0.6 ? 0 : roll < 0.88 ? 1 : 2,   // 0 = far & dim, 2 = near & bright
      phase: Math.random() * Math.PI * 2,
      speed: 0.0008 + Math.random() * 0.0022,
      orange: Math.random() < 0.2,
    };
  });

  layout();
  cam = camAt(window.scrollY); // jump straight to the right spot, no wobble
  lastScrollY = window.scrollY;
  bank = 0;
}

// ---------- Animated parts ----------

const STAR_DRIFT = [0.01, 0.03, 0.07]; // slow sideways drift, far stars move slower

// Positions are in art pixels (can be fractional); this converts to whole screen pixels.
const toScreen = v => Math.round(v * PIXEL);

// Draw one chunky art pixel at an exact (smooth) position
function dot(x, y, color) {
  sctx.fillStyle = color;
  sctx.fillRect(toScreen(x), toScreen(y), PIXEL, PIXEL);
}

function drawStars(time, dt, warpPower = 0) {
  for (const s of stars) {
    s.x -= STAR_DRIFT[s.layer] * dt;
    if (s.x < 0) s.x += sceneW;

    const depth = s.layer + 1;
    let x = s.x - cam * PARALLAX.stars[s.layer] - mouse.x * depth * 3;
    x = ((x % sceneW) + sceneW) % sceneW;     // wrap around: space never runs out of stars
    const y = s.y - mouse.y * depth * 3;
    const twinkle = Math.sin(time * s.speed + s.phase);

    // Hyperspace: every star stretches into a streak trailing behind it (nearer = longer)
    const streak = Math.round(warpPower * WARP_STREAK * depth / 3);
    if (streak > 0) {
      const color = s.layer === 2 ? (s.orange ? COLORS.stars[3] : COLORS.stars[2]) : COLORS.stars[s.layer];
      const x0 = warp.dir > 0 ? x : x - streak;
      sctx.fillStyle = color;
      sctx.fillRect(toScreen(x0), toScreen(y), (streak + 1) * PIXEL, PIXEL);
      continue;
    }

    if (s.layer === 0) {
      if (twinkle < -0.3) continue;           // blink out now and then
      dot(x, y, COLORS.stars[0]);
    } else if (s.layer === 1) {
      dot(x, y, twinkle > 0 ? COLORS.stars[1] : COLORS.stars[0]);
    } else {
      if (twinkle > 0.7) {                    // sparkle: a little + shape
        const arm = s.orange ? '#ff9a3d' : COLORS.stars[1];
        dot(x - 1, y, arm);
        dot(x + 1, y, arm);
        dot(x, y - 1, arm);
        dot(x, y + 1, arm);
      }
      dot(x, y, s.orange ? COLORS.stars[3] : COLORS.stars[2]);
    }
  }
}

function drawShootingStars(time, dt, camMoved) {
  if (time > nextShooter) {
    shooters.push({
      x: margin + w * (0.3 + Math.random() * 0.7),
      y: margin + Math.random() * h * 0.4,
      vx: -(1.5 + Math.random()),
      vy: 0.7 + Math.random() * 0.5,
    });
    nextShooter = time + 2500 + Math.random() * 5000;
  }

  shooters = shooters.filter(s => s.x > -30 && s.x < sceneW + 30 && s.y < sceneH + 30);
  for (const s of shooters) {
    s.x += s.vx * dt - camMoved * PARALLAX.stars[2];
    s.y += s.vy * dt;
    const len = Math.hypot(s.vx, s.vy);
    for (let i = 14; i >= 0; i--) {           // tail first, bright head last
      const color = COLORS.shooting[Math.min(COLORS.shooting.length - 1, Math.floor(i / 3))];
      // tail pixels snap to the art grid relative to the head, so the line stays clean
      dot(s.x - Math.round((s.vx / len) * i), s.y - Math.round((s.vy / len) * i), color);
    }
  }
}

// Draw a sprite ({ canvas, c }) scaled up by PIXEL, centred at a smooth position
function drawSprite(sprite, x, y) {
  sctx.drawImage(
    sprite.canvas,
    toScreen(x - sprite.c),
    toScreen(y - sprite.c),
    sprite.canvas.width * PIXEL,
    sprite.canvas.height * PIXEL
  );
}

function drawOutline(sprite, x, y) {
  sctx.drawImage(
    sprite.outline,
    toScreen(x - sprite.c - 1),
    toScreen(y - sprite.c - 1),
    sprite.outline.width * PIXEL,
    sprite.outline.height * PIXEL
  );
}

// Pause all of this while the journal or a project is open: it's hidden behind
// the dark backdrop anyway, and it saves battery. Picks up again on close.
let paused = false;
const isDialogOpen = () => !!document.querySelector('dialog[open]');
document.querySelectorAll('dialog').forEach(d => d.addEventListener('close', () => {
  if (!paused || isDialogOpen()) return;   // e.g. a project closed while the journal is still open
  paused = false;
  lastTime = performance.now();            // no big jump after the pause
  wake();
  requestAnimationFrame(frame);
}));

let lastFrameStamp = -1;
let stillTime = 0;   // when animations were turned off (setReduceMotion): the frozen clock
function frame(time) {
  // With reduced motion, scroll events call this too, and one can fire while the
  // page is still loading, before setup() has drawn anything. Wait for setup.
  if (w === undefined) return;
  // Two calls in the same screen refresh (they get the same time) would start a
  // second loop, e.g. after turning animations back on. Keep just one.
  if (time === lastFrameStamp) return;
  lastFrameStamp = time;
  if (isDialogOpen() && !reduceMotion) { paused = true; return; }   // the close listener restarts it

  // Only draw as often as needed: full speed while something moves, slowly while idle
  const busy = reduceMotion || isBusy(time);
  if (!reduceMotion) {
    const fps = busy ? (lowPower ? LITE_FPS_MOVING : FPS_MOVING)
              : lowPower ? LITE_FPS_IDLE
              : shooters.length > 0 ? FPS_SHOOTING : FPS_IDLE;
    const wait = 1000 / fps - 3 - (time - lastDraw);   // -3ms: lets 60fps land on every 60Hz frame
    if (wait > 0) {
      scheduleFrame(wait);
      return;
    }
    if (busy && frameWasBusy && time > 2000) checkSpeed(time, time - lastDraw);
    frameWasBusy = busy;
    lastDraw = time;
  }

  // 1 = one 60fps frame (never negative). Up to 5, so idle frames (15fps ≈ 4) keep real speed.
  const dt = clamp((time - lastTime) / 16.67 || 0, 0, 5);
  lastTime = time;
  // Animations off: this still runs on every scroll and mouse move, so anything that
  // moves by the clock (drifting and twinkling stars, the orbiting moon) uses the
  // moment they were paused instead, and stays put
  const clock = reduceMotion ? stillTime : time;

  // ease toward the mouse so parallax feels smooth (no parallax with animations off)
  if (!reduceMotion) {
    mouse.x += (mouse.tx - mouse.x) * 0.05 * dt;
    mouse.y += (mouse.ty - mouse.y) * 0.05 * dt;
  }

  // ---- Steering: scroll position = where the ship is facing ----
  let target = camAt(window.scrollY);

  // Scrolling the other way while the ship is still gliding = brake
  const scrolled = window.scrollY - lastScrollY;
  if (!warp && scrolled !== 0 && Math.sign(scrolled) !== Math.sign(target - cam) && brakeShip()) {
    target = camAt(window.scrollY);              // the new, nearby stopping point
  }
  lastScrollY = window.scrollY;

  const prevCam = cam;
  const warpPower = warpStrength(time);
  let jumpedNow = false;
  if (warp && !warp.jumped && time - warp.start >= WARP_TIME / 2) {
    // Hyperspace jump, under the glow: move the page there in one go and land
    // just short of the target, so the ship glides the last bit in
    window.scrollTo({ top: warp.top, behavior: 'instant' });
    lastScrollY = window.scrollY;
    target = camAt(window.scrollY);
    cam = target - warp.dir * ARRIVE_GLIDE;
    bank = 0;
    warp.jumped = true;
    jumpedNow = true;
  }

  if (reduceMotion) {
    cam = target;
  } else if (warp && !warp.jumped) {
    cam += warp.dir * warpPower * 0.8 * dt;      // speeding up before the jump
  } else if (!jumpedNow) {
    const step = (target - cam) * Math.min(1, STEERING * dt);
    const limit = MAX_TURN_SPEED * dt;
    cam += clamp(step, -limit, limit);
  }

  if (warp && time - warp.start >= WARP_TIME) {
    lockOnArrival(warp.link, time);
    warp = null;
  }
  const turnSpeed = dt > 0 && !jumpedNow ? (cam - prevCam) / dt : 0;
  shipSpeed = turnSpeed;
  // Bank into the turn: faster turning = more tilt. Levels out gently when you stop.
  const bankTarget = reduceMotion ? 0 : clamp(turnSpeed * BANK_STRENGTH, -MAX_BANK, MAX_BANK);
  bank += (bankTarget - bank) * Math.min(1, 0.04 * dt);

  // ---- 1. Draw the scene (not rotated yet) ----
  // no tilt: straight onto the screen, shifted so the margin falls off the edges
  if (!TILT) ctx.setTransform(1, 0, 0, 1, -margin * PIXEL, -margin * PIXEL);
  sctx.imageSmoothingEnabled = false;  // scale art up as crisp blocks, never blurry
  const bw = background.base.width;
  const bgOffset = (((cam * PARALLAX.background) % bw) + bw) % bw;
  const drawPanorama = image => {
    for (let x = -bgOffset; x < sceneW; x += bw) {  // tile the panorama
      sctx.drawImage(image, toScreen(x), 0, bw * PIXEL, image.height * PIXEL);
    }
  };
  drawPanorama(background.base);
  // near a solar system, fade its own colours in on top (planets.js)
  for (const sys of solarSystems) {
    const near = systemNearness(sys);
    if (near <= 0) continue;
    sctx.globalAlpha = near;
    drawPanorama(background[sys.id]);
    sctx.globalAlpha = 1;
  }
  drawStars(clock, reduceMotion ? 0 : dt, warpPower);
  if (!warp && !lowPower && !reduceMotion) drawShootingStars(time, dt, cam - prevCam);

  const mx = mouse.x, my = mouse.y;
  const spots = shortcutSpots();

  // Big blue planet rising from the bottom edge, cut off by it (→ About me)
  const sx = margin + w * spots.about[0] - cam * PARALLAX.aboutPlanet - mx * 5;
  const sy = margin + h * spots.about[1] + aboutPlanet.radius * spots.about[2] - my * 5;
  placeOrHide(aboutLink, aboutPlanet, sx, sy, aboutPlanet.radius + 3, aboutPlanet.radius + 5);
  if (hovered === aboutLink) drawOutline(aboutPlanet, sx, sy);
  drawSprite(aboutPlanet, sx, sy);

  // Gold planet (→ Experience)
  const ex = margin + w * spots.gold[0] - cam * PARALLAX.planets - mx * 8;
  const ey = margin + h * spots.gold[1] - my * 8;
  placeOrHide(goldLink, goldPlanet, ex, ey, goldPlanet.radius + 3, goldPlanet.radius + 5);
  // ...and its moon (→ Education) on a tilted orbit, passing behind it, then in front.
  // The orbit stops while you point at the moon (so it's easy to click) and with
  // animations off.
  if (!reduceMotion && hovered !== educationLink) moonOrbit += dt * 16.67;
  const angle = moonOrbit * MOON_SPEED;
  const u = Math.cos(angle) * goldPlanet.radius * 2.3;
  const v = Math.sin(angle) * goldPlanet.radius * 0.6;
  moon.ox = u * Math.cos(RING_TILT) - v * Math.sin(RING_TILT);   // kept for the star chart (hud.js)
  moon.oy = u * Math.sin(RING_TILT) + v * Math.cos(RING_TILT);
  const moonX = ex + moon.ox, moonY = ey + moon.oy;
  // hidden behind the planet: nothing to point at (and no label)
  const hidden = v < 0 && Math.hypot(moon.ox, moon.oy) < goldPlanet.radius;
  placeOrHide(educationLink, moon, hidden ? -1e4 : moonX, moonY, moon.radius + 3, moon.radius + 4);
  if (v < 0) drawSprite(moon, moonX, moonY);
  if (hovered === goldLink) drawOutline(goldPlanet, ex, ey);
  drawSprite(goldPlanet, ex, ey);
  if (v >= 0) {
    if (hovered === educationLink) drawOutline(moon, moonX, moonY);
    drawSprite(moon, moonX, moonY);
  }

  // Ringed planet (→ Projects)
  const px = margin + w * spots.ringed[0] - cam * PARALLAX.planets - mx * 8;
  const py = margin + h * spots.ringed[1] - my * 8;
  placeOrHide(ringedLink, ringedPlanet, px, py, R * 1.3, R + 7);
  if (hovered === ringedLink) drawOutline(ringedPlanet, px, py);
  drawSprite(ringedPlanet, px, py);

  // Each system's sun, then its project planets (planets.js)
  drawSuns(mx, my);
  drawProjectPlanets(mx, my);

  // Giant blue planet, waiting next to the contact section (→ Contact)
  const gx = margin + w * spots.giant[0] + (contactCam - cam) * PARALLAX.planets - mx * 8;
  const gy = margin + h * spots.giant[1] - my * 8;
  placeOrHide(contactLink, giantPlanet, gx, gy, giantPlanet.radius * 1.3, giantPlanet.radius + 8);
  if (hovered === contactLink) drawOutline(giantPlanet, gx, gy);
  drawSprite(giantPlanet, gx, gy);

  // Hyperspace glow: brightest at the moment of the jump, so you never see the cut
  if (warpPower > 0) {
    sctx.globalAlpha = warpPower * warpPower * WARP_GLOW;
    sctx.fillStyle = WARP_COLOR;
    sctx.fillRect(0, 0, sceneW * PIXEL, sceneH * PIXEL);
    sctx.globalAlpha = 1;
  }

  // ---- 2. Copy the scene to the screen, tilted by the bank angle (tilt only) ----
  if (TILT) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (Math.abs(bank) > 0.002) {
      // Smoothing on while tilted gives clean edges instead of flickery jaggies
      ctx.imageSmoothingEnabled = true;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(-bank);
      ctx.drawImage(scene, -scene.width / 2, -scene.height / 2);
    } else {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(scene, -margin * PIXEL, -margin * PIXEL);
    }
  }

  updateClickables();
  drawHUD(time, busy); // hud.js

  if (!reduceMotion) requestAnimationFrame(frame);
}

// =====================================================
//  Clickable planets
//  The canvas sits behind the page, so instead of real
//  buttons we check if the mouse is over a planet.
// =====================================================

// The name labels above the planets (false = hide them)
const SHOW_PLANET_LABELS = true;

// The screen area of the name + links column while it stays on screen (big screens).
// Planet labels hide when they'd overlap it. null on phones, where the column scrolls away.
let keepOut = null;
const heroColumn = document.querySelector('.hero-links');
function measureKeepOut() {
  if (!heroColumn || getComputedStyle(heroColumn).position !== 'fixed') { keepOut = null; return; }
  const r = heroColumn.getBoundingClientRect();
  keepOut = { left: r.left - 8, right: r.right + 8, top: r.top - 8, bottom: r.bottom + 8 };
}
// re-measure whenever the column changes size (fonts loading, the GitHub count appearing, resizing)
if (heroColumn) new ResizeObserver(measureKeepOut).observe(heroColumn);
window.addEventListener('resize', measureKeepOut);

const clickables = [];
const pointer = { x: -1, y: -1 };
let hovered = null;    // the planet being highlighted right now
let listHover = null;  // set by planets.js when you hover a project button
let lastPointed = null; // the planet under the mouse last frame (for the hover brake)

// Register a clickable planet with a floating label. Its position is set every
// frame with placeClickable(); pass x = undefined to hide it (off screen).
function addClickable(label, onClick) {
  const el = document.createElement('div');
  el.className = 'planet-label';
  el.textContent = label;
  el.setAttribute('aria-hidden', 'true');
  el.hidden = true;
  document.getElementById('space-labels').append(el);
  const clickable = { label, onClick, el, x: undefined, y: 0, radius: 0, labelOffset: 0 };
  clickables.push(clickable);
  return clickable;
}

function placeClickable(clickable, x, y, radius, labelOffset) {
  Object.assign(clickable, { x, y, radius, labelOffset });
}

// Same, but hides the label while the sprite is off screen
function placeOrHide(clickable, sprite, x, y, radius, labelOffset) {
  const onScreen = x > -sprite.c && x < sceneW + sprite.c;
  placeClickable(clickable, onScreen ? x : undefined, y, radius, labelOffset);
}

// Convert between screen pixels and scene art pixels (undoing the tilt)
function screenToScene(sx, sy) {
  const b = Math.abs(bank) > 0.002 ? bank : 0;
  const dx = sx - canvas.width / 2, dy = sy - canvas.height / 2;
  return {
    x: (dx * Math.cos(b) - dy * Math.sin(b)) / PIXEL + sceneW / 2,
    y: (dx * Math.sin(b) + dy * Math.cos(b)) / PIXEL + sceneH / 2,
  };
}

function sceneToScreen(ax, ay) {
  const b = Math.abs(bank) > 0.002 ? -bank : 0;
  const dx = (ax - sceneW / 2) * PIXEL, dy = (ay - sceneH / 2) * PIXEL;
  return {
    x: dx * Math.cos(b) - dy * Math.sin(b) + canvas.width / 2,
    y: dx * Math.sin(b) + dy * Math.cos(b) + canvas.height / 2,
  };
}

// When two overlap, the one whose centre is nearest, for its size, wins
function clickableAt(sx, sy) {
  const p = screenToScene(sx, sy);
  let best = null, bestReach = 1;
  for (const c of clickables) {
    if (c.x === undefined) continue;
    const reach = Math.hypot(p.x - c.x, p.y - c.y) / c.radius;   // under 1 = inside it
    if (reach < bestReach) { best = c; bestReach = reach; }
  }
  return best;
}

// Only empty background counts, not text, panels or buttons on top of it.
// (Big see-through containers use CSS pointer-events: none, so they count as background.)
function isBackground(target) {
  return target === document.body || target === document.documentElement || target === canvas;
}

function updateClickables() {
  // re-check every frame: the page may have scrolled text under a still mouse
  const under = pointer.x >= 0 ? document.elementFromPoint(pointer.x, pointer.y) : null;
  const pointed = under && isBackground(under) ? clickableAt(pointer.x, pointer.y) : null;
  // after a jump, stay locked on that planet until you point elsewhere, take the
  // controls again, or a few seconds pass
  if (arrivalLock && ((pointed && pointed !== arrivalLock) || performance.now() > arrivalUntil)) {
    arrivalLock = null;
  }
  hovered = pointed || listHover || arrivalLock;
  document.body.classList.toggle('pointing', !!pointed); // hand cursor (styles.css)

  // Pointing the mouse at a new planet in space brakes the ship, so it (and its scan)
  // stays put long enough to read. Only when the lock starts, so scrolling on still works.
  if (pointed && pointed !== lastPointed) brakeShip();
  lastPointed = pointed;

  for (const c of clickables) {
    c.el.hidden = !SHOW_PLANET_LABELS || c.x === undefined;
    if (c.el.hidden) continue;
    const pos = sceneToScreen(c.x, c.y - c.labelOffset);
    // Only label planets whose centre is on screen (no half labels peeking in at the edges),
    // and slide the label inwards near the edge so it's never cut off
    c.labelW ||= c.el.offsetWidth;                // measured once; reset on resize
    c.labelH ||= c.el.offsetHeight;
    const half = c.labelW / 2 + 6;
    const x = clamp(pos.x, half, Math.max(half, window.innerWidth - half));
    const offScreen = pos.x < 0 || pos.x > window.innerWidth;
    // ...and keep labels off the name + links column, so they never sit on top of your name
    const onColumn = keepOut && x + half > keepOut.left && x - half < keepOut.right &&
                     pos.y > keepOut.top && pos.y - c.labelH < keepOut.bottom;
    c.el.classList.toggle('tucked', offScreen || onColumn);
    c.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(pos.y)}px) translate(-50%, -100%)`;
    c.el.classList.toggle('hover', c === hovered);
  }
}

window.addEventListener('click', e => {
  if (!isBackground(e.target)) return;
  const c = clickableAt(e.clientX, e.clientY);
  if (c) c.onClick();
});

// The decorative planets are shortcuts that open the journal on a tab (journal.js)
const goldLink = addClickable('Experience', () => openJournal('experience'));
const ringedLink = addClickable('Projects', () => openJournal('projects'));
const aboutLink = addClickable('About me', () => openJournal('about'));
const contactLink = addClickable('Contact', () => openJournal('contact'));
const educationLink = addClickable('Education', () => openJournal('education'));   // the gold planet's moon

const MOON_SPEED = (Math.PI * 2) / 40000;   // the moon's orbit: radians per ms (once every 40 s)
let moonOrbit = 0;                          // ms it has been orbiting (stops while you point at it)

// what the HUD planet scanner shows for these (hud.js)
goldLink.info = { type: 'GAS GIANT', moons: 1, ring: false };
ringedLink.info = { type: 'GAS GIANT', moons: 0, ring: true };
aboutLink.info = { type: 'DWARF', moons: 0, ring: false };
contactLink.info = { type: 'GAS GIANT', moons: 0, ring: true };
educationLink.info = { line: 'MOON · DKIT · ERASMUS+' };

// ---------- Start ----------

window.addEventListener('mousemove', e => {
  mouse.tx = e.clientX / window.innerWidth - 0.5;
  mouse.ty = e.clientY / window.innerHeight - 0.5;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  wake();
  if (reduceMotion) requestAnimationFrame(frame);
});

// Clicking or tapping anywhere also brakes the ship
window.addEventListener('pointerdown', () => { wake(); brakeShip(); });

// Any other input: draw at full speed for a moment (see wake)
window.addEventListener('scroll', () => wake(), { passive: true });
window.addEventListener('wheel', () => wake(), { passive: true });
window.addEventListener('keydown', () => wake());

// With reduced motion there is no animation loop, so redraw on scroll instead.
window.addEventListener('scroll', () => {
  if (reduceMotion) requestAnimationFrame(frame);
}, { passive: true });

// ---------- Animations on/off (hero button) ----------
// Off works like the system's reduced-motion setting: no gliding, no drifting
// stars or spinning planets, no jumps; the view simply follows the scroll.
const motionBtn = document.getElementById('toggle-motion');

function showMotionButton() {
  if (!motionBtn) return;
  // pause icon while they run, play icon once paused (styles.css swaps them)
  motionBtn.setAttribute('aria-pressed', String(reduceMotion));
  motionBtn.title = reduceMotion ? 'Play animations (P)' : 'Pause animations (P)';
  const label = motionBtn.querySelector('.console-label');
  if (label) label.textContent = reduceMotion ? 'Play' : 'Pause';
}

function setReduceMotion(off) {
  if (off === reduceMotion) return;
  reduceMotion = off;
  try { localStorage.setItem(MOTION_KEY, off ? 'off' : 'on'); } catch { /* not remembered, that's fine */ }
  document.documentElement.classList.toggle('no-motion', off);
  showMotionButton();
  warp = null;                       // drop any jump in progress
  if (off) {
    stillTime = lastTime;            // freeze everything where it is right now
    shooters = [];                   // ...except shooting stars, which would hang mid-streak
  }
  if (sleepTimer !== null) { clearTimeout(sleepTimer); sleepTimer = null; }
  lastTime = performance.now();      // no big jump in the animation when it restarts
  wake();
  requestAnimationFrame(frame);      // off: one last still frame; on: starts the loop again
  if (!off) {
    startPlanetSpin();               // planets.js
  }
}

showMotionButton();
motionBtn?.addEventListener('click', () => setReduceMotion(!reduceMotion));

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    clickables.forEach(c => (c.labelW = c.labelH = 0));   // re-measure the labels
    setup();
    wake();
    if (reduceMotion) requestAnimationFrame(frame);
  }, 150);
});

// Start once planets.js has loaded too. Re-place planets after fonts/images
// load, because that can change where the sections are on the page.
document.addEventListener('DOMContentLoaded', () => {
  if (detectLowPower()) enableLowPower();
  setup();
  requestAnimationFrame(frame);
});
window.addEventListener('load', layout);
document.fonts?.ready.then(() => {
  clickables.forEach(c => (c.labelW = c.labelH = 0));   // the web fonts change the labels' size
  layout();
});
