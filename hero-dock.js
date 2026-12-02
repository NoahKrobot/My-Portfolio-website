// =====================================================
//  Phones: the name card crumbles into the Menu key
//  On a phone the name card (name, pitch, buttons, GitHub graph) sits at the top
//  of the first screen. As soon as you scroll, instead of scrolling away it
//  crumbles into the yellow Menu key on the console at the bottom: it breaks off
//  from the bottom up into little pixel bits that drop, then get pulled into the key.
//  (Menu itself opens the game menu, which has the card's links at the bottom.)
//  Scroll back to the top and it flies out of the key into its place.
//  At the top the card is pinned to the screen (a spacer keeps its place in the
//  page), so a scroll can never move it before it crumbles: phones start scrolling
//  before any script can react, and an unpinned card would slide up first.
//  Desktop is unaffected: there the card is fixed on screen anyway.
//  Uses reduceMotion and measureKeepOut from script.js.
// =====================================================
(function () {
  const card = document.querySelector('.hero-links');
  const btn = document.getElementById('journal-menu');
  if (!card || !btn) return;

  const phone = window.matchMedia('(max-width: 699.98px)');   // same line as styles.css and hud.js
  const DOCK_AT = 4;        // px scrolled before the card crumbles into the button (almost at once)
  const UNDOCK_AT = 1;      // ...and back at the very top, it comes out again (must stay below DOCK_AT)

  // keeps the card's place in the page while it's away, so nothing below it jumps
  const spacer = document.createElement('div');
  spacer.className = 'hero-spacer';
  spacer.setAttribute('aria-hidden', 'true');

  let state = 'open';     // 'open' (pinned in its place) | 'docked' (in the Menu key)
  let busy = false;       // an animation is playing; scroll checks wait for it

  // ---------- Helpers ----------

  // Lift the card out of the page and pin it at this spot on screen
  function float(rect) {
    if (!spacer.isConnected) {
      spacer.style.height = card.offsetHeight + 'px';
      card.before(spacer);
    }
    card.classList.add('is-floating');
    card.style.top = rect.top + 'px';
    card.style.left = rect.left + 'px';
    card.style.width = rect.width + 'px';
  }

  // Put it back in the page
  function land() {
    card.classList.remove('is-floating', 'is-docked', 'is-pinned');
    for (const prop of ['top', 'left', 'width', 'maxHeight']) card.style[prop] = '';
    spacer.remove();
  }

  // Pin it to the screen exactly where it sits in the page at the very top. If it's
  // taller than the screen, it scrolls inside itself (the rest of the page still
  // scrolls when you swipe anywhere else, or past its end).
  function pin() {
    land();                                            // measure it in its place
    const r = card.getBoundingClientRect();
    const top = r.top + window.scrollY;                // where it is with the page at the top
    float({ top, left: r.left, width: r.width });
    card.classList.add('is-pinned');
    card.style.maxHeight = Math.max(160, window.innerHeight - top - 84) + 'px';   // clear of the console at the bottom
    if (typeof measureKeepOut === 'function') measureKeepOut();
  }

  // The transform that makes box a look like box b (scaling from the top-left corner)
  const toward = (a, b) =>
    `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${b.width / a.width}, ${b.height / a.height})`;

  function updateButton() {
    if (typeof measureKeepOut === 'function') measureKeepOut();   // script.js: planet labels keep clear of the card
  }

  // a quick flash of the key as the card lands in it (a flash, not a bump: the
  // console clips anything that grows out of it)
  function pulse() {
    if (reduceMotion) return;
    btn.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(1.35)' }, { filter: 'brightness(1)' }],
                { duration: 320, easing: 'ease-out' });
  }

  // Little pixel bits break off the card, bottom row first, drop a little,
  // then get pulled into the button
  const CRUMB_COLORS = ['#ff9a3d', '#ffd08a', '#eef1f6', '#8f98aa', '#36557c', '#1c2e4a'];
  function crumble(from, to, count = 34) {
    const cx = to.left + to.width / 2, cy = to.top + to.height / 2;
    for (let i = 0; i < count; i++) {
      const size = [3, 4, 4, 5, 6][i % 5];
      const fx = Math.random(), fy = 0.15 + Math.random() * 0.85;
      const x = from.left + fx * from.width;
      const y = from.top + fy * from.height;
      const bit = document.createElement('span');
      bit.className = 'crumb';
      bit.style.left = x + 'px';
      bit.style.top = y + 'px';
      bit.style.width = bit.style.height = size + 'px';
      bit.style.background = CRUMB_COLORS[i % CRUMB_COLORS.length];
      document.body.appendChild(bit);

      const dx = cx - x, dy = cy - y;
      const drop = 14 + Math.random() * 26;               // falls a little first
      const drift = (Math.random() - 0.5) * 30;
      bit.animate([
        { transform: 'translate(0, 0)', opacity: 0 },
        { transform: `translate(${drift}px, ${drop}px)`, opacity: 1, offset: 0.3 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.5)`, opacity: 0.9, offset: 0.9 },
        { transform: `translate(${dx}px, ${dy}px) scale(0.2)`, opacity: 0 },
      ], {
        duration: 560 + Math.random() * 240,
        delay: (1 - fy) * 260 + Math.random() * 80,       // the bottom crumbles first
        easing: 'cubic-bezier(0.4, 0, 0.7, 0.35)',
        fill: 'backwards',
      }).onfinish = () => bit.remove();
    }
  }

  // ---------- Moves ----------

  // Into the Menu key, from its pinned place. It's already fixed on screen, so it
  // crumbles from exactly where you see it.
  function dock(instant = false) {
    busy = true;
    const rect = card.getBoundingClientRect();
    const finish = () => {
      card.classList.remove('is-pinned');
      card.style.maxHeight = '';
      card.classList.add('is-docked');
      state = 'docked';
      busy = false;
      updateButton();
      if (!instant) pulse();
      sync();                                   // the page may have moved on meanwhile
    };
    if (instant || reduceMotion) { finish(); return; }

    const target = btn.getBoundingClientRect();
    crumble(rect, target);
    card.animate([
      { transform: 'none', clipPath: 'inset(0 0 0% 0 round 12px)', opacity: 1 },
      // crumbles in place for a moment (no movement), then flies into the button
      { transform: 'none', clipPath: 'inset(0 0 25% 0 round 12px)', opacity: 1, offset: 0.3 },
      { transform: toward(rect, target), clipPath: 'inset(0 0 70% 0 round 12px)', opacity: 0 },
    ], { duration: 620, easing: 'cubic-bezier(0.5, 0, 0.75, 0.2)' }).onfinish = finish;
  }

  // Out of the Menu key and back into its pinned place. That place
  // is fixed on screen, so a scroll that's still coasting or the bounce at the very
  // top can't make it land somewhere else and jump.
  function undock() {
    busy = true;
    const from = btn.getBoundingClientRect();
    pin();
    state = 'open';
    updateButton();
    const finish = () => {
      busy = false;
      sync();
    };
    if (reduceMotion) { finish(); return; }
    const rect = card.getBoundingClientRect();
    card.animate([
      { transform: toward(rect, from), opacity: 0 },
      { transform: 'none', opacity: 1 },
    ], { duration: 420, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' }).onfinish = finish;
  }

  // ---------- When to move ----------

  function sync() {
    if (busy) return;
    if (!phone.matches) {                       // desktop: always in its place, no animation
      if (state !== 'open') { land(); state = 'open'; updateButton(); }
      return;
    }
    if (state === 'open' && !card.classList.contains('is-pinned')) pin();   // e.g. just turned into a phone
    const y = window.scrollY;
    if (state === 'open' && y > DOCK_AT) dock();
    else if (state === 'docked' && y <= UNDOCK_AT) undock();
  }

  let queued = false;
  window.addEventListener('scroll', () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; sync(); });
  }, { passive: true });
  window.addEventListener('resize', () => {
    // screen size changed: measure its place again (only while it's in its place)
    if (phone.matches && state === 'open' && !busy) pin();
    sync();
  });
  phone.addEventListener?.('change', sync);

  // Start pinned; opened part-way down (a reload, a link): start tucked away, no animation
  if (phone.matches) {
    pin();
    if (window.scrollY > DOCK_AT) dock(true);
  }
})();
