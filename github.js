// Live GitHub contributions count, shown next to the GitHub button.
// Uses a free community API that reads the public profile (no token needed).
// If the API is down or slow, the count simply stays hidden.
(function () {
  const USERNAME = 'NoahKrobot';
  const API = `https://github-contributions-api.jogruber.de/v4/${USERNAME}?y=last`;

  const stat = document.getElementById('gh-stat');
  const countEl = document.getElementById('gh-count');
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
      stat.hidden = false;
      stat.title = `${total} contributions on GitHub in the last year`;
      countUp(total);
    })
    .catch(() => { /* leave it hidden */ })
    .finally(() => clearTimeout(timeout));

  // Ticks the number up from 0 in chunky steps, like an old arcade score.
  function countUp(target) {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || target === 0) {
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
