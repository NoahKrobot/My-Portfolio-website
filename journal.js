// =====================================================
//  Space journal
//  The notebook pop-up that holds all the text: instructions,
//  about me, projects and contact. Opened with the button at
//  the bottom of the screen, or by clicking a shortcut planet.
// =====================================================

const journal = document.getElementById('journal');
const journalTabs = [...journal.querySelectorAll('[role="tab"]')];
const journalPages = [...journal.querySelectorAll('.journal-page')];
const journalPaper = journal.querySelector('.journal-paper');
const journalBook = journal.querySelector('.journal-book');

function selectJournalTab(name) {
  for (const tab of journalTabs) {
    const active = tab.dataset.tab === name;
    tab.setAttribute('aria-selected', active);
    tab.tabIndex = active ? 0 : -1;
  }
  revealJournalTab();
}

// On phones the tabs scroll sideways: bring the open one into view (centred)
// if it's cut off. Does nothing while the journal is closed (nothing to measure).
function revealJournalTab() {
  const bar = journal.querySelector('.journal-tabs');
  const tab = journalTabs.find(t => t.getAttribute('aria-selected') === 'true');
  if (!journal.open || !tab || bar.scrollWidth <= bar.clientWidth) return;
  const b = bar.getBoundingClientRect(), r = tab.getBoundingClientRect();
  if (r.left < b.left || r.right > b.right - b.width * 0.15) {     // (the right edge fades out)
    bar.scrollLeft += r.left - b.left - (b.width - r.width) / 2;
  }
}

function showJournalPage(name) {
  for (const page of journalPages) {
    page.hidden = page.dataset.page !== name;
  }
  journalPaper.scrollTop = 0; // start each page at the top
}

// Switch tab instantly (used when the journal opens)
function showJournalTab(name) {
  finishPageTurn();
  selectJournalTab(name);
  showJournalPage(name);
}

// ---------- Page turning ----------
// A copy of a page is laid on top of the paper and rotated around the binding
// (the left edge), like flipping a notebook page:
//   going right: the current page turns away, revealing the new one underneath
//   going left:  the earlier page flips back in on top of the current one
let pageTurn = null;

function finishPageTurn() {
  if (pageTurn) pageTurn();
}

function turnToTab(name) {
  const from = journalTabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
  const to = journalTabs.findIndex(t => t.dataset.tab === name);
  if (to === from) return;
  if (reduceMotion || from < 0) { showJournalTab(name); return; }
  finishPageTurn();                         // a page still turning? finish it first

  const forward = to > from;
  const pageToCopy = forward
    ? journalPages.find(p => !p.hidden)                 // the page you're leaving
    : journalPages.find(p => p.dataset.page === name);  // the page you're going back to

  const flip = document.createElement('div');
  flip.className = 'journal-paper page-flip ' + (forward ? 'turn-away' : 'turn-in');
  flip.setAttribute('aria-hidden', 'true');
  const copy = pageToCopy.cloneNode(true);
  copy.hidden = false;
  flip.append(copy);
  journalBook.append(flip);

  selectJournalTab(name);
  if (forward) {
    flip.scrollTop = journalPaper.scrollTop;   // the copy shows exactly what you were looking at
    showJournalPage(name);                     // the new page is already underneath
  }

  pageTurn = () => {
    pageTurn = null;
    flip.remove();
    if (!forward) showJournalPage(name);       // the flipped-in page is now the real one
  };
  flip.addEventListener('animationend', finishPageTurn, { once: true });
}

// Open the journal on a tab: 'instructions', 'about', 'experience', 'education', 'projects' or 'contact'
function openJournal(tab = 'instructions') {
  showJournalTab(tab);
  if (!journal.open) journal.showModal();
  revealJournalTab();
}

document.getElementById('journal-open').addEventListener('click', () => openJournal('instructions'));

// ---------- "Start here" over the Menu key ----------
// The screen is busy, so a small yellow tag bobs over Menu a moment after the page
// loads, and stays until Menu is pressed. Then it's gone for the rest of the visit
// (sessionStorage), and back on the next one.
const menuButton = document.getElementById('journal-menu');
let menuHint = null, menuHintTimer = null;

function placeMenuHint() {
  const r = menuButton.getBoundingClientRect();
  menuHint.style.left = Math.round(r.left + r.width / 2) + 'px';
  menuHint.style.top = Math.round(r.top - 10) + 'px';
}

function hideMenuHint(found = false) {
  if (found) { try { sessionStorage.setItem('menuHintSeen', '1'); } catch {} }
  clearTimeout(menuHintTimer);
  if (!menuHint) return;
  const hint = menuHint;
  menuHint = null;
  window.removeEventListener('resize', placeMenuHint);
  hint.classList.remove('show');
  setTimeout(() => hint.remove(), 450);   // after it fades out
}

(function showMenuHintOnce() {
  let seen = false;
  try {
    localStorage.removeItem('menuHintSeen');                 // from an older version: it hid the tag for good
    seen = sessionStorage.getItem('menuHintSeen') === '1';
  } catch {}
  if (seen || !menuButton) return;
  menuHint = document.createElement('div');
  menuHint.className = 'menu-hint';
  menuHint.setAttribute('aria-hidden', 'true');   // Menu is already a labelled button
  menuHint.textContent = 'Start here';
  document.body.append(menuHint);
  window.addEventListener('resize', placeMenuHint);
  menuHintTimer = setTimeout(() => {
    if (!menuHint || !menuButton.getClientRects().length) return;   // console hidden
    placeMenuHint();
    menuHint.classList.add('show');
  }, 1500);
})();


// ---------- The game menu (the yellow Menu key) ----------
// "Scroll to fly", or open the planet map, then every page of the journal, like a
// game's pause menu. Picking one closes it and opens that page. Arrow keys move
// through the list, Esc or a click outside closes it, and so does scrolling:
// that's flying, so the menu gets out of the way and the scroll goes through.
const gameMenu = document.getElementById('game-menu');
const menuItems = [...gameMenu.querySelectorAll('.gm-item')];

function openGameMenu() {
  hideMenuHint(true);
  if (!gameMenu.open) gameMenu.showModal();
}

menuButton.addEventListener('click', openGameMenu);

menuItems.forEach(item => item.addEventListener('click', () => menuToJournal(item.dataset.tab)));

// ---------- The menu turning into the journal ----------
// Both are the same size in the same place, so the panel stays put and only what's
// in it changes: the journal takes over (the menu closes underneath it in the same
// frame), the menu's words fade away from where they were, each menu item slides
// and shrinks into its tab along the top (the one you picked keeps its yellow for
// a moment), the tab the menu doesn't have grows in, and the page fades up into place.
// While a switch is playing, things slide in from outside where they'll end up, so
// the panel (and the journal's page) hide any overflow until every animation in
// it has finished: no scrollbars flashing up for a moment.
function hideOverflowWhileMoving(panel) {
  panel.classList.add('morphing');
  const moving = panel.getAnimations({ subtree: true })
    .filter(a => a.effect?.getComputedTiming().endTime !== Infinity);   // not ones that loop forever
  const done = () => panel.classList.remove('morphing');
  Promise.allSettled(moving.map(a => a.finished)).then(done);
  setTimeout(done, 1500);                                               // just in case
}

function menuToJournal(tab) {
  if (reduceMotion || !journal.animate) { gameMenu.close(); openJournal(tab); return; }

  // where things are in the menu now
  const names = new Map(menuItems.map(i => [i.dataset.tab, i.querySelector('.gm-name')]));
  const from = new Map([...names].map(([t, el]) => [t, el.getBoundingClientRect()]));
  const nameSize = parseFloat(getComputedStyle(names.get(tab)).fontSize);
  const leaving = [...gameMenu.querySelectorAll('.gm-kicker, .gm-fly, .gm-or, .gm-note, .gm-links')]
    .map(el => ({ el, r: el.getBoundingClientRect() }));

  journal.classList.add('from-menu');
  openJournal(tab);
  gameMenu.close();
  const box = journal.getBoundingClientRect();
  const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

  // the menu's words, fading out where they were
  const ghosts = document.createElement('div');
  ghosts.className = 'morph-ghosts';
  ghosts.inert = true;
  for (const { el, r } of leaving) {
    const copy = el.cloneNode(true);
    copy.removeAttribute('id');
    Object.assign(copy.style, {
      position: 'absolute', margin: '0', boxSizing: 'border-box',
      left: r.left - box.left + 'px', top: r.top - box.top + 'px', width: r.width + 'px',
    });
    ghosts.append(copy);
  }
  journal.append(ghosts);
  ghosts.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-10px)' }],
                 { duration: 240, easing: 'ease-in', fill: 'forwards' }).onfinish = () => ghosts.remove();

  // each item slides and shrinks into its tab
  journalTabs.forEach((t, i) => {
    const f = from.get(t.dataset.tab);
    if (!f) {                                       // no menu item for it (How to fly): it grows in
      t.animate([{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'none' }],
                { duration: 420, delay: 220, easing: ease, fill: 'backwards' });
      return;
    }
    const cs = getComputedStyle(t);
    const padL = parseFloat(cs.paddingLeft), padT = parseFloat(cs.paddingTop);
    const to = t.getBoundingClientRect();
    const scale = nameSize / parseFloat(cs.fontSize);
    const dx = f.left - (to.left + padL), dy = f.top - (to.top + padT);
    const picked = t.dataset.tab === tab;
    t.style.transformOrigin = `${padL}px ${padT}px`;
    t.animate([
      { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, color: picked ? '#ffc56b' : cs.color },
      { transform: 'none', color: picked ? '#ffc56b' : cs.color, offset: 0.7 },
      { transform: 'none', color: cs.color },
    ], { duration: 620, delay: i * 18, easing: ease, fill: 'backwards' })
      .onfinish = () => { t.style.transformOrigin = ''; };
  });

  // the menu's glass firms up into the journal's (a little more solid, for reading)
  const solid = getComputedStyle(journal).backgroundColor;
  journal.animate([{ backgroundColor: getComputedStyle(gameMenu).backgroundColor }, { backgroundColor: solid }],
                  { duration: 520, easing: 'ease-out' });

  // the Menu button (to come back here) grows in at the left
  document.getElementById('journal-to-menu').animate(
    [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'none' }],
    { duration: 380, delay: 160, easing: ease, fill: 'backwards' });

  // the tab bar's line draws itself across
  const bar = journal.querySelector('.journal-tabs');
  const line = getComputedStyle(bar).borderBottomColor;
  bar.animate([{ borderBottomColor: 'transparent' }, { borderBottomColor: line }],
              { duration: 400, delay: 200, easing: 'ease-out', fill: 'backwards' });

  // and the page comes up into place, a piece at a time
  const page = journalPages.find(p => !p.hidden);
  [...(page?.children || [])].slice(0, 12).forEach((el, i) => {
    el.animate([{ opacity: 0, transform: 'translateY(16px) scale(0.98)' }, { opacity: 1, transform: 'none' }],
               { duration: 460, delay: 200 + i * 45, easing: ease, fill: 'backwards' });
  });
  hideOverflowWhileMoving(journal);
}

// opened any other way next time: the usual pop
journal.addEventListener('close', () => journal.classList.remove('from-menu'));

// ---------- ...and back: the journal turning into the menu ----------
// The Menu button at the left of the journal's tabs. The same move in reverse: the
// page and the bits the menu doesn't have fade away, each tab slides down and grows
// back into its menu item, and the menu's words fade back in around them.
document.getElementById('journal-to-menu').addEventListener('click', journalToMenu);

function journalToMenu() {
  if (reduceMotion || !journal.animate) { journal.close(); openGameMenu(); return; }

  // where things are in the journal now
  const tabs = new Map(journalTabs.map(t => {
    const cs = getComputedStyle(t);
    const r = t.getBoundingClientRect();
    return [t.dataset.tab, { left: r.left + parseFloat(cs.paddingLeft), top: r.top + parseFloat(cs.paddingTop),
                             size: parseFloat(cs.fontSize), color: cs.color, selected: t.getAttribute('aria-selected') === 'true' }];
  }));
  const bar = journal.querySelector('.journal-tabs');
  const barRect = bar.getBoundingClientRect();
  const paperRect = journalPaper.getBoundingClientRect();
  const page = journalPages.find(p => !p.hidden);
  const pageRect = page?.getBoundingClientRect();
  const journalGlass = getComputedStyle(journal).backgroundColor;

  gameMenu.classList.add('from-journal');
  openGameMenu();
  journal.close();
  const box = gameMenu.getBoundingClientRect();
  const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

  // the journal's leftovers fading out where they were: the tab bar (minus the tabs
  // that become menu items) and the page
  const ghosts = document.createElement('div');
  ghosts.className = 'morph-ghosts';
  ghosts.inert = true;
  const barCopy = bar.cloneNode(true);
  barCopy.querySelectorAll('[data-tab]').forEach(t => {
    if (menuItems.some(i => i.dataset.tab === t.dataset.tab)) t.style.visibility = 'hidden';
  });
  Object.assign(barCopy.style, { position: 'absolute', margin: '0', boxSizing: 'border-box',
    left: barRect.left - box.left + 'px', top: barRect.top - box.top + 'px', width: barRect.width + 'px' });
  ghosts.append(barCopy);
  if (page) {
    const clip = document.createElement('div');           // the paper's window onto the page
    Object.assign(clip.style, { position: 'absolute', overflow: 'hidden',
      left: paperRect.left - box.left + 'px', top: paperRect.top - box.top + 'px',
      width: paperRect.width + 'px', height: paperRect.height + 'px' });
    const copy = page.cloneNode(true);
    Object.assign(copy.style, { position: 'absolute', margin: '0',
      left: pageRect.left - paperRect.left + 'px', top: pageRect.top - paperRect.top + 'px', width: pageRect.width + 'px' });
    clip.append(copy);
    ghosts.append(clip);
  }
  ghosts.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));   // copies: no duplicate ids
  gameMenu.append(ghosts);
  ghosts.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(10px)' }],
                 { duration: 260, easing: 'ease-in', fill: 'forwards' }).onfinish = () => ghosts.remove();

  // the glass thins back to the menu's
  gameMenu.animate([{ backgroundColor: journalGlass }, { backgroundColor: getComputedStyle(gameMenu).backgroundColor }],
                   { duration: 520, easing: 'ease-out' });

  // each tab slides down and grows back into its menu item
  menuItems.forEach((item, i) => {
    const t = tabs.get(item.dataset.tab);
    const name = item.querySelector('.gm-name');
    if (!t || !name) return;
    const r = name.getBoundingClientRect();
    const cs = getComputedStyle(name);
    const scale = t.size / parseFloat(cs.fontSize);
    const origin = `${r.left - item.getBoundingClientRect().left}px ${r.top - item.getBoundingClientRect().top}px`;
    item.style.transformOrigin = origin;
    item.animate([
      { transform: `translate(${t.left - r.left}px, ${t.top - r.top}px) scale(${scale})`, color: t.selected ? '#ffffff' : t.color },
      { transform: 'none', color: getComputedStyle(item).color },
    ], { duration: 620, delay: i * 18, easing: ease, fill: 'backwards' })
      .onfinish = () => { item.style.transformOrigin = ''; };
    // the note beside it fades in once it has landed
    item.querySelector('.gm-note')?.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: 300, delay: 380 + i * 18, easing: 'ease-out', fill: 'backwards' });
  });

  // and the menu's words come back in
  [...gameMenu.querySelectorAll('.gm-kicker, .gm-fly, .gm-or, .gm-links')].forEach((el, i) => {
    el.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }],
               { duration: 420, delay: 220 + i * 50, easing: ease, fill: 'backwards' });
  });
  hideOverflowWhileMoving(gameMenu);
}

// opened any other way next time: the usual pop and drop-in
gameMenu.addEventListener('close', () => gameMenu.classList.remove('from-journal'));

gameMenu.querySelector('.gm-map').addEventListener('click', () => {
  gameMenu.close();
  openMap();                                                  // hud.js
});
gameMenu.querySelector('.journal-close').addEventListener('click', () => gameMenu.close());
gameMenu.addEventListener('click', e => {
  if (e.target === gameMenu) gameMenu.close();                // clicked outside the panel
});

// up / down through the list, wrapping round
gameMenu.addEventListener('keydown', e => {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const at = menuItems.indexOf(document.activeElement);
  const step = e.key === 'ArrowDown' ? 1 : -1;
  const next = at < 0 ? (step > 0 ? 0 : menuItems.length - 1) : (at + step + menuItems.length) % menuItems.length;
  menuItems[next].focus();
});

// scrolling (wheel or swipe) closes it and carries on flying
// (a swipe only counts once it's moved a bit, so a slightly shaky tap still picks an item)
const closeMenuOnScroll = () => { if (gameMenu.open) gameMenu.close(); };
let touchY = null;
window.addEventListener('wheel', closeMenuOnScroll, { passive: true });
window.addEventListener('touchstart', e => { touchY = e.touches[0]?.clientY ?? null; }, { passive: true });
window.addEventListener('touchmove', e => {
  const y = e.touches[0]?.clientY;
  if (touchY !== null && y !== undefined && Math.abs(y - touchY) > 12) closeMenuOnScroll();
}, { passive: true });

// the CV, GitHub and LinkedIn links from the name card, as quiet links at the bottom
(function copyNameCardLinks() {
  const links = gameMenu.querySelector('.gm-links');
  const cv = document.querySelector('.hero-actions a[href]');
  const sources = [cv, ...document.querySelectorAll('.hero-profiles a')].filter(Boolean);
  for (const a of sources) {
    const copy = a.cloneNode(true);
    copy.removeAttribute('class');
    links.append(copy);
  }
  links.hidden = !sources.length;
})();
document.getElementById('view-projects')?.addEventListener('click', () => openJournal('projects'));
document.getElementById('open-experience')?.addEventListener('click', () => openJournal('experience'));
journal.querySelector('.journal-close').addEventListener('click', () => journal.close());

// forget any project hover from inside the journal, so no planet stays highlighted
journal.addEventListener('close', () => (listHover = null));

// click outside the notebook to close it
journal.addEventListener('click', e => {
  if (e.target === journal) journal.close();
});

for (const tab of journalTabs) {
  tab.addEventListener('click', () => turnToTab(tab.dataset.tab));
}

// Left / right arrow keys move between tabs (standard for tab lists)
journal.querySelector('[role="tablist"]').addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const current = journalTabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
  const step = e.key === 'ArrowRight' ? 1 : -1;
  const next = journalTabs[(current + step + journalTabs.length) % journalTabs.length];
  turnToTab(next.dataset.tab);
  next.focus();
});

showJournalTab('instructions');

// The mono font is mostly used inside the journal and pop-ups, so the browser would
// only download it when one first opens (text would be invisible for a moment).
// Load it right away instead.
document.fonts?.load('500 13px "IBM Plex Mono"');
