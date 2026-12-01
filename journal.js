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

// Open the journal on a tab: 'instructions', 'about', 'experience', 'projects' or 'contact'
function openJournal(tab = 'instructions') {
  showJournalTab(tab);
  if (!journal.open) journal.showModal();
}

document.getElementById('journal-open').addEventListener('click', () => openJournal('instructions'));
document.getElementById('journal-menu').addEventListener('click', () => openJournal('instructions'));
document.getElementById('view-projects')?.addEventListener('click', () => openJournal('projects'));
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
