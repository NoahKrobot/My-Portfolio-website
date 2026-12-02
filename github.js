// Live GitHub contributions: the count, plus a year of days drawn like
// GitHub's contribution graph (one column per week, Sunday at the top).
// Uses a free community API that reads the public profile (no token needed).
// If the API is down or slow, the whole card simply stays hidden.
(function () {
  const USERNAME = 'NoahKrobot';
  const API = `https://github-contributions-api.jogruber.de/v4/${USERNAME}?y=last`;

  const stat = document.getElementById('gh-stat');
  const countEl = document.getElementById('gh-count');
  const graphEl = document.getElementById('gh-graph');
  const monthsEl = document.getElementById('gh-months');
  if (!stat || !countEl) return;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  fetch(API, { signal: controller.signal })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      const total = data && data.total && data.total.lastYear;
      if (typeof total !== 'number') throw new Error('Unexpected response');
      if (graphEl && monthsEl && Array.isArray(data.contributions)) {
        drawGraph(data.contributions, total);
      }
      stat.hidden = false;
      stat.title = `${total} contributions on GitHub in the last year`;
      countUp(total);
    })
    .catch(() => { /* leave it hidden */ })
    .finally(() => clearTimeout(timeout));

  // Dates come as "2026-03-04". Read them as UTC so the time zone can't shift a day.
  const toDate = (s) => new Date(s + 'T00:00:00Z');
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function drawGraph(days, total) {
    if (!days.length) return;
    const pad = toDate(days[0].date).getUTCDay();          // empty slots before the first day (0 = Sunday)
    const weeks = Math.ceil((pad + days.length) / 7);
    stat.style.setProperty('--weeks', weeks);

    const cells = [];
    for (let i = 0; i < pad; i++) cells.push('<span class="gh-day gh-pad"></span>');
    days.forEach((d, i) => {
      const date = toDate(d.date);
      const when = `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
      const what = d.count === 0 ? 'No contributions' : `${d.count} contribution${d.count === 1 ? '' : 's'}`;
      const week = Math.floor((pad + i) / 7);
      cells.push(`<span class="gh-day" data-level="${d.level}" style="--w:${week}" title="${what} on ${when}"></span>`);
    });
    graphEl.innerHTML = cells.join('');
    graphEl.setAttribute('aria-label', `GitHub contribution graph: ${total} contributions in the last year`);

    // A month name over the first week of each month (the week's Sunday is in it).
    // The leftover days of the month before at the very start get no label if
    // there's no room before the next one.
    const starts = [];
    for (let wk = 0; wk < weeks; wk++) {
      const month = toDate(days[Math.max(0, wk * 7 - pad)].date).getUTCMonth();
      if (!starts.length || starts[starts.length - 1].month !== month) starts.push({ wk, month });
    }
    if (starts.length > 1 && starts[1].wk - starts[0].wk < 3) starts.shift();
    monthsEl.innerHTML = starts
      .map((s) => `<span style="grid-column:${s.wk + 1}">${MONTHS[s.month]}</span>`)
      .join('');
  }

  // Ticks the number up from 0 in chunky steps, like an old arcade score.
  function countUp(target) {
    // animations off: the system setting, or the hero button (script.js sets .no-motion)
    if (document.documentElement.classList.contains('no-motion') || target === 0) {
      countEl.textContent = target.toLocaleString();
      return;
    }
    const steps = 20;
    let step = 0;
    const timer = setInterval(() => {
      step++;
      countEl.textContent = Math.round((target * step) / steps).toLocaleString();
      if (step >= steps) clearInterval(timer);
    }, 40);
  }
})();
