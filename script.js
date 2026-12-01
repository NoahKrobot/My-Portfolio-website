// =====================================================
//  Pixel-art space background
//  Everything is drawn on a tiny canvas and then scaled
//  up, so each art pixel becomes a chunky square block.
//
//  Scrolling = steering a spaceship: the view turns to
//  the right, and the ship banks (tilts) while turning.
//  Project planets (planets.js) are placed so that each
//  solar system turns into view next to its section.
// =====================================================

const PIXEL = 4; // screen size of one art pixel. Try 3 (finer) or 6 (chunkier).

// ---- Spaceship controls (play with these!) ----
const TURN_PER_SCREEN = 0.6; // how far the view turns (in screen widths) per screen of scrolling
const MAX_BANK = 0.05;       // max tilt while turning, in radians (0.05 ≈ 3°). 0 = no tilt at all
const BANK_STRENGTH = 0.025; // how much turning speed turns into tilt
const STEERING = 0.07;       // how quickly the ship follows the scroll (lower = floatier)
const BRAKE_SOFTNESS = 1;    // how gently the brake stops the ship: 0 = stops dead,
                             // 1 = smooth ease-out, 2 = longer coast before stopping
const MAX_TURN_SPEED = 2.5;  // speed limit for turning, in art pixels per frame,
                             // so a fast scroll never whips the view around

// How much each layer moves when turning (bigger = closer to you).
// Keeping these values close together = calmer, less "swimmy" motion.
const PARALLAX = {
  background: 0.25,
  stars: [0.4, 0.55, 0.7],   // far, mid, near
  smallPlanet: 0.75,
  planets: 1,
};

const COLORS = {
  sky:          ['#0b0420', '#130830', '#1c0d42', '#261253', '#311661'],
  nebulaPurple: ['#3b1767', '#5a2491', '#8443c2', '#b27ae6'],
  nebulaOrange: ['#5a1d45', '#9a3438', '#d65a2c', '#ff9a3d'],
  orangePlanet: ['#2a0b2e', '#5e1a33', '#a3332f', '#e0622b', '#ff9a3d', '#ffd08a'],
  purplePlanet: ['#1d0c38', '#3d1a6b', '#6a33a8', '#9d63dc', '#caa3ff'],
  purpleRing:   ['#4a2380', '#9b6be0', '#d2b4ff'],
  orangeRing:   ['#7a1f2b', '#e0622b', '#ffd08a'],
  moon:         ['#241a3d', '#4a3d6e', '#7d6fa6', '#bfb3e0'],
  stars:        ['#5b4a8a', '#c8b6ff', '#fff4e0', '#ffc56b'],
  shooting:     ['#fff4e0', '#ffd08a', '#ff9a3d', '#e0622b', '#9a3438'],
};

const canvas = document.getElementById('space');
const ctx = canvas.getContext('2d');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// The scene is drawn here first (a bit bigger than the screen, so the
// corners are still filled when we tilt), then copied rotated to the screen.
const scene = document.createElement('canvas');
const sctx = scene.getContext('2d');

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
function renderBackground(bw, bh) {
  return makeLayer(bw, bh, (x, y) => {
    const sy = (y - margin) / h;
    const sky = COLORS.sky[pickIndex(COLORS.sky.length, sy, x, y)];

    // A wavy "milky way" band where the nebula clouds live
    const wave = Math.cos((x / bw) * Math.PI * 2 * 2);
    const band = clamp(1 - Math.abs(sy - (0.5 + 0.33 * wave)) * 3);
    if (band <= 0) return sky;

    const orange = clamp((fbm(x * 0.03, y * 0.03, 50, bw * 0.03) - 0.5) * 3) * band;
    const o = pickIndex(COLORS.nebulaOrange.length + 1, orange * NEBULA_STRENGTH * 0.85, x, y);
    if (o > 0) return COLORS.nebulaOrange[o - 1];

    const purple = clamp((fbm(x * 0.02, y * 0.02, 1, bw * 0.02) - 0.35) * 2.5) * band;
    const p = pickIndex(COLORS.nebulaPurple.length + 1, purple * NEBULA_STRENGTH * 0.8, x, y);
    if (p > 0) return COLORS.nebulaPurple[p - 1];

    return sky;
  });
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
let background, ringedPlanet, moon, smallPlanet, giantPlanet;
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
  if (reduceMotion || Math.abs(gap) <= 2) return false;
  // Don't stop dead: leave a short stopping distance, so the ship eases to a halt.
  // It's based on the current speed, so a fast glide takes a little longer to stop.
  const stopping = Math.min(Math.abs(gap), (Math.abs(shipSpeed) / STEERING) * BRAKE_SOFTNESS);
  const stopAt = cam + Math.sign(gap) * stopping;
  window.scrollTo({ top: (stopAt / (w * TURN_PER_SCREEN)) * window.innerHeight, behavior: 'instant' });
  lastScrollY = window.scrollY;
  return true;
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
  scene.width = sceneW * PIXEL;
  scene.height = sceneH * PIXEL;

  background = renderBackground(Math.max(800, Math.ceil((sceneW * 2) / 100) * 100), sceneH);

  R = Math.max(10, Math.round(Math.min(w, h) * 0.14));
  ringedPlanet = renderPlanet(R, COLORS.orangePlanet, COLORS.purpleRing, 11);
  ringedPlanet.outline = makeOutline(ringedPlanet.canvas);
  moon = renderPlanet(Math.max(2, Math.round(R * 0.2)), COLORS.moon, null, 3);
  smallPlanet = renderPlanet(Math.max(4, Math.round(R * 0.35)), COLORS.purplePlanet, null, 5);
  smallPlanet.radius = Math.max(4, Math.round(R * 0.35));
  smallPlanet.outline = makeOutline(smallPlanet.canvas);
  giantPlanet = renderPlanet(Math.round(R * 1.3), COLORS.purplePlanet, COLORS.orangeRing, 21, 0.25);
  giantPlanet.radius = Math.round(R * 1.3);
  giantPlanet.outline = makeOutline(giantPlanet.canvas);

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

function drawStars(time, dt) {
  for (const s of stars) {
    s.x -= STAR_DRIFT[s.layer] * dt;
    if (s.x < 0) s.x += sceneW;

    const depth = s.layer + 1;
    let x = s.x - cam * PARALLAX.stars[s.layer] - mouse.x * depth * 3;
    x = ((x % sceneW) + sceneW) % sceneW;     // wrap around: space never runs out of stars
    const y = s.y - mouse.y * depth * 3;
    const twinkle = Math.sin(time * s.speed + s.phase);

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

function frame(time) {
  const dt = clamp((time - lastTime) / 16.67 || 0, 0, 3); // 1 = one 60fps frame (never negative)
  lastTime = time;

  // ease toward the mouse so parallax feels smooth
  mouse.x += (mouse.tx - mouse.x) * 0.05 * dt;
  mouse.y += (mouse.ty - mouse.y) * 0.05 * dt;

  // ---- Steering: scroll position = where the ship is facing ----
  let target = camAt(window.scrollY);

  // Scrolling the other way while the ship is still gliding = brake
  const scrolled = window.scrollY - lastScrollY;
  if (scrolled !== 0 && Math.sign(scrolled) !== Math.sign(target - cam) && brakeShip()) {
    target = camAt(window.scrollY);              // the new, nearby stopping point
  }
  lastScrollY = window.scrollY;

  const prevCam = cam;
  if (reduceMotion) {
    cam = target;
  } else {
    const step = (target - cam) * Math.min(1, STEERING * dt);
    const limit = MAX_TURN_SPEED * dt;
    cam += clamp(step, -limit, limit);
  }
  const turnSpeed = dt > 0 ? (cam - prevCam) / dt : 0;
  shipSpeed = turnSpeed;
  // Bank into the turn: faster turning = more tilt. Levels out gently when you stop.
  const bankTarget = reduceMotion ? 0 : clamp(turnSpeed * BANK_STRENGTH, -MAX_BANK, MAX_BANK);
  bank += (bankTarget - bank) * Math.min(1, 0.04 * dt);

  // ---- 1. Draw the scene (not rotated yet) ----
  sctx.imageSmoothingEnabled = false;  // scale art up as crisp blocks, never blurry
  const bw = background.width;
  const bgOffset = (((cam * PARALLAX.background) % bw) + bw) % bw;
  for (let x = -bgOffset; x < sceneW; x += bw) {  // tile the panorama
    sctx.drawImage(background, toScreen(x), 0, bw * PIXEL, background.height * PIXEL);
  }
  drawStars(time, dt);
  drawShootingStars(time, dt, cam - prevCam);

  const mx = mouse.x, my = mouse.y;

  // Small purple planet (→ About me)
  const sx = margin + w * 0.14 - cam * PARALLAX.smallPlanet - mx * 5;
  const sy = margin + h * 0.8 - my * 5;
  placeOrHide(aboutLink, smallPlanet, sx, sy, smallPlanet.radius + 3, smallPlanet.radius + 5);
  if (hovered === aboutLink) drawOutline(smallPlanet, sx, sy);
  drawSprite(smallPlanet, sx, sy);

  // Ringed planet + orbiting moon (passes behind, then in front)
  const px = margin + w * 0.78 - cam * PARALLAX.planets - mx * 8;
  const py = margin + h * 0.32 - my * 8;
  const angle = time * 0.0004;
  const u = Math.cos(angle) * R * 2.6;
  const v = Math.sin(angle) * R * 0.75;
  const moonX = px + u * Math.cos(RING_TILT) - v * Math.sin(RING_TILT);
  const moonY = py + u * Math.sin(RING_TILT) + v * Math.cos(RING_TILT);
  placeOrHide(ringedLink, ringedPlanet, px, py, R * 1.3, R + 7);
  if (v < 0) drawSprite(moon, moonX, moonY);
  if (hovered === ringedLink) drawOutline(ringedPlanet, px, py);
  drawSprite(ringedPlanet, px, py);
  if (v >= 0) drawSprite(moon, moonX, moonY);

  // The 8 project planets (planets.js)
  drawProjectPlanets(mx, my);

  // Giant purple planet, waiting next to the contact section (→ Contact)
  const gx = margin + w * 0.8 + (contactCam - cam) * PARALLAX.planets - mx * 8;
  const gy = margin + h * 0.55 - my * 8;
  placeOrHide(contactLink, giantPlanet, gx, gy, giantPlanet.radius * 1.3, giantPlanet.radius + 8);
  if (hovered === contactLink) drawOutline(giantPlanet, gx, gy);
  drawSprite(giantPlanet, gx, gy);

  // ---- 2. Copy the scene to the screen, tilted by the bank angle ----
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

  updateClickables();
  drawHUD(time); // hud.js

  if (!reduceMotion) requestAnimationFrame(frame);
}

// =====================================================
//  Clickable planets
//  The canvas sits behind the page, so instead of real
//  buttons we check if the mouse is over a planet.
// =====================================================

// The orange name boxes that pop up above a hovered planet (false = hide them)
const SHOW_PLANET_LABELS = true;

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
    x: (dx * Math.cos(b) - dy * Math.sin(b) + scene.width / 2) / PIXEL,
    y: (dx * Math.sin(b) + dy * Math.cos(b) + scene.height / 2) / PIXEL,
  };
}

function sceneToScreen(ax, ay) {
  const b = Math.abs(bank) > 0.002 ? -bank : 0;
  const dx = ax * PIXEL - scene.width / 2, dy = ay * PIXEL - scene.height / 2;
  return {
    x: dx * Math.cos(b) - dy * Math.sin(b) + canvas.width / 2,
    y: dx * Math.sin(b) + dy * Math.cos(b) + canvas.height / 2,
  };
}

function clickableAt(sx, sy) {
  const p = screenToScene(sx, sy);
  return clickables.find(
    c => c.x !== undefined && Math.hypot(p.x - c.x, p.y - c.y) < c.radius
  ) || null;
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
  hovered = pointed || listHover;
  document.body.classList.toggle('pointing', !!pointed); // square pointer cursor (styles.css)

  // Pointing the mouse at a new planet in space brakes the ship, so it (and its scan)
  // stays put long enough to read. Only when the lock starts, so scrolling on still works.
  if (pointed && pointed !== lastPointed) brakeShip();
  lastPointed = pointed;

  for (const c of clickables) {
    c.el.hidden = !SHOW_PLANET_LABELS || c.x === undefined;
    if (c.el.hidden) continue;
    const pos = sceneToScreen(c.x, c.y - c.labelOffset);
    c.el.style.transform = `translate(${Math.round(pos.x)}px, ${Math.round(pos.y)}px) translate(-50%, -100%)`;
    c.el.classList.toggle('hover', c === hovered);
  }
}

window.addEventListener('click', e => {
  if (!isBackground(e.target)) return;
  const c = clickableAt(e.clientX, e.clientY);
  if (c) c.onClick();
});

// The decorative planets are shortcuts that open the journal on a tab (journal.js)
const ringedLink = addClickable('▶ PROJECTS', () => openJournal('projects'));
const aboutLink = addClickable('▶ ABOUT ME', () => openJournal('about'));
const contactLink = addClickable('▶ CONTACT', () => openJournal('contact'));

// what the HUD planet scanner shows for these (hud.js)
ringedLink.info = { type: 'GAS GIANT', moons: 1, ring: true };
aboutLink.info = { type: 'DWARF', moons: 0, ring: false };
contactLink.info = { type: 'GAS GIANT', moons: 0, ring: true };

// ---------- Start ----------

window.addEventListener('mousemove', e => {
  mouse.tx = e.clientX / window.innerWidth - 0.5;
  mouse.ty = e.clientY / window.innerHeight - 0.5;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  if (reduceMotion) requestAnimationFrame(frame);
});

// Clicking or tapping anywhere also brakes the ship
window.addEventListener('pointerdown', () => brakeShip());

// With reduced motion there is no animation loop, so redraw on scroll instead.
if (reduceMotion) {
  window.addEventListener('scroll', () => requestAnimationFrame(frame), { passive: true });
}

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    setup();
    if (reduceMotion) requestAnimationFrame(frame);
  }, 150);
});

// Start once planets.js has loaded too. Re-place planets after fonts/images
// load, because that can change where the sections are on the page.
document.addEventListener('DOMContentLoaded', () => {
  setup();
  requestAnimationFrame(frame);
});
window.addEventListener('load', layout);
document.fonts?.ready.then(layout);
