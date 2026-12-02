// =====================================================
//  Project planets
//  Every project in index.html becomes a small spinning pixel
//  planet in the space background. Click it to open the project.
//  Uses helpers from script.js (fbm, hash, pickIndex, clamp,
//  hexToRgb, LIGHT, COLORS, addClickable...), so load this after it.
// =====================================================

// Each look a planet can have. Pick one per card with data-planet="..." in the HTML.
//   radius   size in art pixels (the canvas is 64 x 64)
//   style    surface type: 'bands' | 'continents' | 'craters' | 'lava'
//   spin     rotations per second
//   ring     optional ring colours, ringTilt = angle of the ring
//   caps     optional polar ice cap colours
//   moons    optional list of moons orbiting the planet
const PLANET_TYPES = {
  gold: {
    radius: 17, style: 'bands', bandFreq: 6, warp: 4, spin: 0.04,
    palette: ['#2a120f', '#6b3418', '#b8692a', '#eaa646', '#ffd98a', '#fff4d0'],
    moons: [{ r: 3, orbit: 26, speed: 0.5, tilt: -0.25, palette: COLORS.moon }],
  },
  ember: {
    radius: 13, style: 'bands', bandFreq: 9, warp: 3, spin: 0.05,
    palette: COLORS.orangePlanet,
    ring: COLORS.steelRing, ringTilt: -0.35,
  },
  ice: {
    radius: 16, style: 'bands', bandFreq: 4, warp: 6, spin: 0.03,
    palette: ['#1b1f47', '#2e3f7a', '#5a78b8', '#9cb8e4', '#d6e6ff'],
    caps: ['#9cb8e4', '#e8f0ff', '#ffffff'],
    moons: [{ r: 2, orbit: 25, speed: -0.7, tilt: 0.4, palette: COLORS.moon }],
  },
  slate: {
    star: '#a9c8ec',   // colour of its star under Featured work
    radius: 12, style: 'bands', bandFreq: 8, warp: 4, spin: 0.045,
    palette: COLORS.bluePlanet,
    ring: COLORS.orangeRing, ringTilt: 0.3,
    moons: [
      { r: 2.5, orbit: 28, speed: 0.45, tilt: 0.3, palette: COLORS.moon },
      { r: 2, orbit: 28, speed: 0.45, tilt: 0.3, palette: ['#4a1a12', '#a3332f', '#e0622b', '#ffd08a'], offset: Math.PI },
    ],
  },
  crimson: {
    radius: 17, style: 'bands', bandFreq: 11, warp: 2.5, spin: 0.035,
    palette: ['#1a0a0c', '#4a1418', '#8a2a2a', '#c4483c', '#e8806a', '#f8c8b0'],
  },
  rocky: {
    radius: 15, style: 'craters', spin: 0.025,
    palette: ['#121418', '#262b33', '#454d5a', '#737d8c', '#b0b8c4'],
    moons: [{ r: 2, orbit: 24, speed: 0.8, tilt: -0.5, palette: ['#3a1f1a', '#7a3f1f', '#c47a2c', '#f0b54a'] }],
  },
  ocean: {
    radius: 17, style: 'continents', seaLevel: 0.56, spin: 0.04,
    palette: ['#0d1b3d', '#14396b', '#1f6aa0', '#3fa7c9'],          // water
    land: ['#3a1f1a', '#7a3f1f', '#c47a2c', '#f0b54a', '#ffe08a'],  // sandy orange land
    caps: ['#9cb8e4', '#e8f0ff', '#ffffff'],
    moons: [{ r: 2.5, orbit: 26, speed: 0.4, tilt: -0.2, palette: COLORS.moon }],
  },
  lava: {
    radius: 16, style: 'lava', spin: 0.03,
    palette: ['#0e0a0a', '#221614', '#36221c', '#4e3026'],          // cooled rock
    glow: ['#a3332f', '#e0622b', '#ff9a3d', '#ffd08a'],             // glowing cracks
    moons: [{ r: 2, orbit: 25, speed: 0.6, tilt: 0.35, palette: COLORS.moon }],
  },
  jungle: {
    radius: 14, style: 'continents', seaLevel: 0.5, spin: 0.045,
    palette: ['#0b1d2e', '#103a4a', '#1a6b6b', '#3fa79a'],          // teal water
    land: ['#122a1c', '#1f5230', '#3f8a3a', '#86c450', '#d4ee86'],  // green land
    ring: COLORS.orangeRing, ringTilt: -0.2,
  },
};

// ---------- Surface textures ----------
// A planet's surface is a flat map (like a world map) that wraps around the
// sphere. Spinning = sliding the map sideways, so it's cheap to animate.

const TEX_W = 128, TEX_H = 64;

const SURFACES = {
  bands(type, n, lon, lat) {
    const t = 0.5 + 0.5 * Math.sin(lat * type.bandFreq + (n - 0.5) * type.warp);
    return { pal: type.palette, t };
  },
  continents(type, n) {
    if (n > type.seaLevel) return { pal: type.land, t: clamp(0.35 + (n - type.seaLevel) * 3) };
    return { pal: type.palette, t: 0.3 + n * 0.7 };
  },
  craters(type, n, lon, lat, craters) {
    let t = 0.6 + (n - 0.5) * 0.6;
    for (const c of craters) {
      let dLon = Math.abs(lon - c.lon);
      dLon = Math.min(dLon, 1 - dLon);
      const d = Math.hypot(dLon * Math.PI * 2 * Math.sqrt(1 - lat * lat), lat - c.lat);
      if (d < c.r) t += d > c.r * 0.7 ? 0.25 : -0.3;   // bright rim, dark floor
    }
    return { pal: type.palette, t };
  },
  lava(type, n) {
    const crack = Math.abs(n - 0.5);
    if (crack < 0.035) return { pal: type.glow, t: 1 - (crack / 0.035) * 0.6, glow: true };
    return { pal: type.palette, t: n };
  },
};

function buildSurface(type, seed) {
  const craters = Array.from({ length: 14 }, (_, i) => ({
    lon: hash(i, 1, seed),
    lat: hash(i, 2, seed) * 1.6 - 0.8,
    r: 0.12 + hash(i, 3, seed) * 0.2,
  }));

  const tex = new Array(TEX_W * TEX_H);
  for (let ty = 0; ty < TEX_H; ty++) {
    for (let tx = 0; tx < TEX_W; tx++) {
      const lon = tx / TEX_W;                       // 0..1 around the planet
      const lat = ((ty + 0.5) / TEX_H) * 2 - 1;     // -1 (top) .. 1 (bottom)
      const a = lon * Math.PI * 2;
      // sample noise on a circle so the map wraps around without a seam
      const n = fbm(Math.cos(a) * 1.6 + 20, Math.sin(a) * 1.6 + lat * 2.4 + 20, seed);

      tex[ty * TEX_W + tx] =
        type.caps && Math.abs(lat) > 0.8 + (n - 0.5) * 0.3
          ? { pal: type.caps, t: 0.7 + n * 0.3 }
          : SURFACES[type.style](type, n, lon, lat, craters);
    }
  }
  return tex;
}

// ---------- Drawing ----------

function putPx(p, x, y, hex) {
  if (x < 0 || y < 0 || x >= p.size || y >= p.size) return;
  const [r, g, b] = hexToRgb(hex);
  const i = (y * p.size + x) * 4;
  p.img.data[i] = r;
  p.img.data[i + 1] = g;
  p.img.data[i + 2] = b;
  p.img.data[i + 3] = 255;
}

// Shade a sphere pixel by pixel. colorAt(nx, ny, nz, light, x, y) returns a colour.
function drawSphere(p, cx, cy, R, colorAt) {
  for (let y = Math.floor(cy - R); y <= Math.ceil(cy + R); y++) {
    for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy > R * R) continue;
      const nx = dx / R, ny = dy / R;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const light = clamp((nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) * 0.85 + 0.15);
      putPx(p, x, y, colorAt(nx, ny, nz, light, x, y));
    }
  }
}

function drawRing(p, front) {
  const { type, size } = p;
  const c = size / 2, R = type.radius;
  const cos = Math.cos(type.ringTilt), sin = Math.sin(type.ringTilt);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - c, dy = y + 0.5 - c;
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      if ((v > 0) !== front) continue;
      const e = Math.hypot(u / (R * 2.1), v / (R * 0.5));
      if (e <= 0.62 || e >= 1 || (e > 0.8 && e < 0.85)) continue;
      let shade = e < 0.8 ? 0.5 : e < 0.95 ? 1 : 0.3;
      if (!front) shade -= 0.35;
      putPx(p, x, y, type.ring[pickIndex(type.ring.length, shade, x, y)]);
    }
  }
}

function moonPositions(p) {
  const c = p.size / 2;
  return (p.type.moons || []).map((m, i) => {
    const angle = p.moonAngles[i];
    const u = Math.cos(angle) * m.orbit;
    const v = Math.sin(angle) * m.orbit * 0.3;
    return {
      moon: m,
      x: c + u * Math.cos(m.tilt) - v * Math.sin(m.tilt),
      y: c + u * Math.sin(m.tilt) + v * Math.cos(m.tilt),
      front: v > 0,
    };
  });
}

function drawMoon(p, { moon, x, y }) {
  drawSphere(p, x, y, moon.r, (nx, ny, nz, light, px, py) =>
    moon.palette[pickIndex(moon.palette.length, light, px, py)]
  );
}

function renderProjectPlanet(p) {
  const { type, size } = p;
  const c = size / 2;
  p.img.data.fill(0);

  const moons = moonPositions(p);
  moons.filter(m => !m.front).forEach(m => drawMoon(p, m));   // behind the planet
  if (type.ring) drawRing(p, false);

  drawSphere(p, c, c, type.radius, (nx, ny, nz, light, x, y) => {
    // where on the surface map is this pixel? (spin slides the map sideways)
    const lon = Math.atan2(nx, nz) / (Math.PI * 2) + p.spin;
    const tx = Math.floor((((lon % 1) + 1) % 1) * TEX_W) % TEX_W;
    const ty = Math.min(TEX_H - 1, Math.floor((ny * 0.5 + 0.5) * TEX_H));
    const s = p.surface[ty * TEX_W + tx];
    const value = s.glow ? s.t : light * (0.45 + 0.55 * s.t);  // lava glows even in shadow
    return s.pal[pickIndex(s.pal.length, value, x, y)];
  });

  if (type.ring) drawRing(p, true);
  moons.filter(m => m.front).forEach(m => drawMoon(p, m));    // in front of the planet

  p.ctx.putImageData(p.img, 0, 0);
}

// =====================================================
//  Putting the project planets in the background
//  Each .system in the HTML is a solar system. Its planets
//  are placed so they turn into view next to that section.
// =====================================================

const PLANET_SIZE = 64; // each project planet is drawn on a 64 x 64 art-pixel canvas

// Where a system's planets sit on screen (fractions of the screen width/height)
// when its section is in the middle of the screen. Up to 3 planets per system.
const PLANET_SLOTS = {
  1: [[0.72, 0.45]],
  2: [[0.64, 0.33], [0.86, 0.67]],
  3: [[0.63, 0.27], [0.87, 0.5], [0.64, 0.75]],
};

// Phones (narrower than 700px): a zig-zag down the middle, so no planet hangs off the edge
const PLANET_SLOTS_NARROW = {
  1: [[0.55, 0.5]],
  2: [[0.4, 0.38], [0.64, 0.64]],
  3: [[0.38, 0.32], [0.66, 0.52], [0.4, 0.73]],
};

// A project planet's spot on screen right now, as [x, y] fractions
function planetSlot(p) {
  return (isNarrow() ? PLANET_SLOTS_NARROW : PLANET_SLOTS)[p.slotCount][p.slotIndex];
}

const projectDialog = document.getElementById('project-dialog');
const dialogInner = projectDialog.querySelector('.dialog-inner');
const dialogIntro = projectDialog.querySelector('.dialog-intro');
const dialogBody = projectDialog.querySelector('.dialog-body');
const dialogCtx = projectDialog.querySelector('.dialog-planet').getContext('2d');
let dialogPlanet = null;

const projectPlanets = [];

// ---------- Solar systems ----------
// One per .system in the HTML. Each has its own sun and colours (SYSTEM_THEMES in script.js),
// and its name comes from the matching title in the journal.
const SUN_RADIUS = 6;                                 // in art pixels
const SUN_SPOT = { wide: [0.47, 0.2], narrow: [0.82, 0.17] };   // where the sun sits, as screen fractions

const solarSystems = [...document.querySelectorAll('.system')].map((el, i) => {
  const id = el.dataset.system;
  const theme = SYSTEM_THEMES[id];
  const title = document.querySelector(`.journal-system[data-system="${id}"] .system-title`);
  return {
    id,
    el,
    theme,
    name: (title ? title.textContent.trim() : id).toUpperCase() + ' SYSTEM',   // HUD banner: "WORK SYSTEM"
    sun: theme ? renderSun(SUN_RADIUS, theme.sun, 40 + i * 7) : null,
    anchor: undefined,                                // camera position when it's centred
  };
});

// How close the ship is to a system: 1 = right there, fading to 0 halfway to the next one
function systemNearness(sys) {
  if (sys.anchor === undefined || !sys.theme) return 0;
  return clamp((w * 0.45 - Math.abs(cam - sys.anchor)) / (w * 0.25));
}

// The system you're in right now (or null between systems / at the start and end)
function currentSystem() {
  let best = null, bestNear = 0.5;
  for (const sys of solarSystems) {
    const near = systemNearness(sys);
    if (near > bestNear) { best = sys; bestNear = near; }
  }
  return best;
}

// Called by script.js every frame, behind the planets
function drawSuns(mx, my) {
  const spot = isNarrow() ? SUN_SPOT.narrow : SUN_SPOT.wide;
  for (const sys of solarSystems) {
    const near = systemNearness(sys);
    if (!sys.sun || near <= 0) continue;
    const x = margin + w * spot[0] + (sys.anchor - cam) * PARALLAX.suns - mx * 6;
    const y = margin + h * spot[1] - my * 6;
    sctx.globalAlpha = Math.min(1, near * 1.5);       // fades in as you arrive
    drawSprite(sys.sun, x, y);
    sctx.globalAlpha = 1;
  }
}

// Each .system on the flight path gets the projects from the matching
// .journal-system in the journal (linked by data-system)
const featured = [];   // projects marked data-featured, for the first screen
document.querySelectorAll('.system').forEach(system => {
  const articles = [...document.querySelectorAll(
    `.journal-system[data-system="${system.dataset.system}"] .project`
  )];
  if (!articles.length) return;
  const slotCount = Math.min(articles.length, 3);

  articles.forEach((article, i) => {
    const type = PLANET_TYPES[article.dataset.planet] || PLANET_TYPES.rocky;
    const seed = 100 + projectPlanets.length * 17;
    const title = article.querySelector('h5').textContent.trim();
    const planetCanvas = document.createElement('canvas');
    planetCanvas.width = planetCanvas.height = PLANET_SIZE;
    const pctx = planetCanvas.getContext('2d');

    const p = {
      type,
      article,
      system,
      slotIndex: i % slotCount,      // which spot in its system (see PLANET_SLOTS)
      slotCount,
      canvas: planetCanvas,          // drawn into the background by drawProjectPlanets()
      ctx: pctx,
      size: PLANET_SIZE,
      c: PLANET_SIZE / 2,
      img: pctx.createImageData(PLANET_SIZE, PLANET_SIZE),
      surface: buildSurface(type, seed),
      spin: hash(i, 5, seed),
      moonAngles: (type.moons || []).map((m, j) => (m.offset || 0) + hash(j, 6, seed) * Math.PI * 2),
      onScreen: false,
      renders: 0,
    };

    // Keep a copy of the project's content for the pop-up (before we change the title below)
    p.details = [...article.children].map(el => el.cloneNode(true));

    // Clicking the planet in space opens the project
    p.clickable = addClickable(title, () => openProject(p));
    // what the HUD planet scanner shows (hud.js)
    p.clickable.info = {
      type: { bands: type.caps ? 'ICE GIANT' : 'GAS GIANT', continents: 'OCEAN WORLD',
              craters: 'ROCKY', lava: 'LAVA WORLD' }[type.style] || 'UNKNOWN',
      moons: type.moons?.length || 0,
      ring: !!type.ring,
    };

    // ...and so does clicking the project's name in the journal (good for phones & keyboards)
    const titleButton = document.createElement('button');
    titleButton.type = 'button';
    titleButton.className = 'project-title';
    titleButton.textContent = title;
    titleButton.addEventListener('click', () => openProject(p));
    article.querySelector('h5').replaceChildren(titleButton);

    // VIEW PROJECT opens the pop-up too (unless it's been given a real link)
    const viewLink = article.querySelector('.project-link[href="#"]');
    viewLink?.addEventListener('click', e => {
      e.preventDefault();
      openProject(p);
    });

    // Hovering a project in the journal lights up its planet out in space
    article.addEventListener('mouseenter', () => (listHover = p.clickable));
    article.addEventListener('mouseleave', () => { if (listHover === p.clickable) listHover = null; });
    article.addEventListener('focusin', () => (listHover = p.clickable));
    article.addEventListener('focusout', () => { if (listHover === p.clickable) listHover = null; });

    renderProjectPlanet(p);
    projectPlanets.push(p);
    if (article.dataset.featured) featured.push({ p, title, tag: article.dataset.featured });
  });
});

// ---------- Featured work (on the first screen) ----------
// Your data-featured projects drawn as a small constellation beside your name,
// so visitors can open your best work without flying. Each star is a button in
// its planet's colour, with a leader tick out to the name and a short tag.
// Positions are on a 440 x 214 grid: x stretches with the column, y stays put,
// so the text never shrinks on phones.
const CONSTELLATION = {
  1: { stars: [[40, 60, 'up']],                                    more: [210, 110], from: 0 },
  2: { stars: [[40, 48, 'up'], [172, 106, 'down']],                more: [302, 62],  from: 1 },
  3: { stars: [[40, 48, 'up'], [172, 106, 'down'], [98, 178, 'up']], more: [302, 62], from: 1 },
};
const SVG_NS = 'http://www.w3.org/2000/svg';

function starColor(type) {
  if (type.star) return type.star;
  const list = type.land || type.glow || type.palette;
  return list[list.length - 2];
}

function makeStar(x, y, color, cls) {
  const star = document.createElement('span');
  star.className = 'cstar-glyph';
  star.style.setProperty('--star', color);
  const el = document.createElement('button');
  el.type = 'button';
  el.className = cls;
  el.style.left = (x / 440) * 100 + '%';
  el.style.top = `calc(${y}px * var(--squash, 1))`;   // short screens squash it a little (styles.css)
  el.append(star);
  return el;
}

function makeLabel(name, tag) {
  const label = document.createElement('span');
  label.className = 'cstar-label';
  if (name) {
    const n = document.createElement('span');
    n.className = 'cstar-name';
    n.textContent = name;
    label.append(n);
  }
  const t = document.createElement('span');
  t.className = 'cstar-tag';
  t.textContent = tag;
  label.append(t);
  return label;
}

function buildConstellation(list) {
  const box = document.getElementById('constellation');
  if (!box) return;
  list = list.slice(0, 3);
  if (!list.length) { box.closest('.featured')?.remove(); return; }
  const layout = CONSTELLATION[list.length];
  const others = projectPlanets.length - list.length;

  // the dashed lines between the stars (stretched sideways only)
  const lines = document.createElementNS(SVG_NS, 'svg');
  lines.setAttribute('class', 'constellation-lines');
  lines.setAttribute('viewBox', '0 0 440 214');
  lines.setAttribute('preserveAspectRatio', 'none');
  lines.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  let d = layout.stars.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y).join(' ');
  if (others > 0) d += ` M${layout.stars[layout.from][0]} ${layout.stars[layout.from][1]} L${layout.more[0]} ${layout.more[1]}`;
  path.setAttribute('d', d);
  lines.append(path);
  box.append(lines);

  list.forEach(({ p, title, tag }, i) => {
    const [x, y, side] = layout.stars[i];
    const button = makeStar(x, y, starColor(p.type), 'cstar cstar-' + side);
    button.setAttribute('aria-label', `Open ${title} (${tag})`);

    // the little leader line from the star out to the label
    const tick = document.createElementNS(SVG_NS, 'svg');
    tick.setAttribute('class', 'cstar-tick');
    tick.setAttribute('aria-hidden', 'true');
    const tp = document.createElementNS(SVG_NS, 'path');
    tp.setAttribute('d', side === 'up' ? 'M12 -6 l14 -14 h10' : 'M12 6 l14 14 h10');
    tick.append(tp);
    button.append(tick, makeLabel(title, tag));

    button.addEventListener('click', () => openProject(p));
    // like the journal: pointing at a star lights up its planet, if it's on screen
    const on = () => (listHover = p.clickable);
    const off = () => { if (listHover === p.clickable) listHover = null; };
    button.addEventListener('mouseenter', on);
    button.addEventListener('mouseleave', off);
    button.addEventListener('focus', on);
    button.addEventListener('blur', off);
    box.append(button);
  });

  // a faint extra star for everything else, which opens the full list
  if (others > 0) {
    const more = makeStar(layout.more[0], layout.more[1], 'var(--text-muted)', 'cstar cstar-more');
    more.setAttribute('aria-label', `See all ${projectPlanets.length} projects`);
    more.append(makeLabel(null, `+ ${others} more`));
    more.addEventListener('click', () => openJournal('projects'));
    box.append(more);
  }
}

buildConstellation(featured);   // (down here, after the layout table above exists)

// Called by script.js whenever the page layout changes
function layoutProjectPlanets() {
  for (const sys of solarSystems) {
    sys.anchor = camForElement(sys.el); // camera position when this system is centred
  }
  for (const p of projectPlanets) {
    p.anchor = camForElement(p.system);
  }
}

// Called by script.js every frame, while drawing the background
function drawProjectPlanets(mx, my) {
  for (const p of projectPlanets) {
    if (p.anchor === undefined) continue;
    const slot = planetSlot(p);
    const x = margin + w * slot[0] + (p.anchor - cam) * PARALLAX.planets - mx * 8;
    const y = margin + h * slot[1] - my * 8;

    p.onScreen = x > -p.c && x < sceneW + p.c;
    if (!p.onScreen) {
      placeClickable(p.clickable, undefined);
      continue;
    }

    placeClickable(p.clickable, x, y, p.type.radius + 3, p.type.radius + 5);
    if (hovered === p.clickable) {
      if (p.outlineOf !== p.renders) {           // only rebuild when the planet changed
        p.outline = makeOutline(p.canvas);
        p.outlineOf = p.renders;
      }
      drawOutline(p, x, y);
    }
    drawSprite(p, x, y);
  }
}

// ---------- Project pop-up ----------

function openProject(p) {
  dialogPlanet = p;
  // Next to the planet: the title, tags and short description from the journal
  const intro = p.details.filter(el => !el.matches('template, .project-link[href="#"]'));
  dialogIntro.replaceChildren(...intro.map(el => el.cloneNode(true)));
  // Below: the full write-up, from the project's <template class="project-details">
  const details = p.details.find(el => el.matches('template.project-details'));
  if (details) dialogBody.replaceChildren(details.content.cloneNode(true));
  else dialogBody.replaceChildren();
  dialogBody.hidden = !details;
  dialogBody.querySelectorAll('.slideshow').forEach(setupSlideshow);

  dialogCtx.clearRect(0, 0, PLANET_SIZE, PLANET_SIZE);
  dialogCtx.drawImage(p.canvas, 0, 0);
  projectDialog.showModal();
  dialogInner.scrollTop = 0;
}

projectDialog.addEventListener('close', () => (dialogPlanet = null));
projectDialog.querySelector('.dialog-close').addEventListener('click', () => projectDialog.close());
projectDialog.querySelector('.dialog-x').addEventListener('click', () => projectDialog.close());
// left / right arrow keys flip through the project's pictures
projectDialog.addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const show = dialogBody.querySelector('.slideshow');
  if (!show?.slideBy) return;
  e.preventDefault();
  show.slideBy(e.key === 'ArrowRight' ? 1 : -1);
});
// click outside the box to close
projectDialog.addEventListener('click', e => {
  if (e.target === projectDialog) projectDialog.close();
});

// ---------- Spinning ----------

// Planets update ~12 times a second: a slightly choppy, retro sprite feel
let lastPlanetTick = 0;
function planetLoop(time) {
  const elapsed = time - lastPlanetTick;
  if (elapsed >= 80) {
    lastPlanetTick = time;
    const seconds = Math.min(elapsed, 200) / 1000;
    for (const p of projectPlanets) {
      const inDialog = p === dialogPlanet;
      if ((!p.onScreen || paused) && !inDialog) continue;   // don't spin what nobody can see
      const boost = inDialog || hovered === p.clickable ? 5 : 1;
      p.spin += p.type.spin * seconds * boost;
      (p.type.moons || []).forEach((m, j) => (p.moonAngles[j] += m.speed * seconds * boost));
      renderProjectPlanet(p);
      p.renders++;
      if (inDialog) {
        dialogCtx.clearRect(0, 0, PLANET_SIZE, PLANET_SIZE);
        dialogCtx.drawImage(p.canvas, 0, 0);
      }
    }
  }
  // animations turned off (script.js): stop here; startPlanetSpin restarts it
  if (reduceMotion) { planetsSpinning = false; return; }
  // sleep until the next update is due, instead of waking on every screen refresh
  const due = 80 - (time - lastPlanetTick);
  setTimeout(() => requestAnimationFrame(planetLoop), Math.max(0, due - 10));
}

let planetsSpinning = false;
function startPlanetSpin() {
  if (planetsSpinning || reduceMotion) return;
  planetsSpinning = true;
  requestAnimationFrame(planetLoop);
}
startPlanetSpin();
