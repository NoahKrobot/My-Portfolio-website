// =====================================================
//  Slideshows
//  Turns a <div class="slideshow"> holding plain <img>s into a
//  one-picture-at-a-time slideshow with < > buttons, a counter
//  and a caption (the caption is each image's alt text).
//  planets.js calls setupSlideshow() when a project pop-up opens.
// =====================================================

function setupSlideshow(show) {
  const images = [...show.querySelectorAll('img')];
  if (!images.length) return;

  // The picture area. Each image is also a link to the full-size file,
  // handy for reading small text in screenshots.
  const stage = document.createElement('div');
  stage.className = 'slide-stage';
  const slides = images.map(img => {
    const link = document.createElement('a');
    link.className = 'slide';
    link.href = img.getAttribute('src');
    link.target = '_blank';
    link.rel = 'noopener';
    link.title = 'Open full size';
    link.append(img);
    stage.append(link);
    return link;
  });

  // Controls underneath:  [<]  2 / 5 · caption  [>]
  const bar = document.createElement('div');
  bar.className = 'slide-bar';
  const caption = document.createElement('p');
  caption.className = 'slide-caption';
  caption.setAttribute('aria-live', 'polite');   // screen readers hear the new caption
  const prev = slideButton('<', 'Previous picture');
  const next = slideButton('>', 'Next picture');
  if (slides.length > 1) bar.append(prev, caption, next);
  else bar.append(caption);

  show.replaceChildren(stage, bar);

  let current = 0;
  function go(index) {
    current = (index + slides.length) % slides.length;   // wraps around at both ends
    slides.forEach((slide, i) => (slide.hidden = i !== current));
    const alt = images[current].alt;
    caption.textContent = slides.length > 1 ? `${current + 1} / ${slides.length} · ${alt}` : alt;
    // start loading the neighbours, so the next click is instant
    for (const i of [current + 1, current - 1]) {
      images[(i + slides.length) % slides.length].loading = 'eager';
    }
  }

  prev.addEventListener('click', () => go(current - 1));
  next.addEventListener('click', () => go(current + 1));
  show.slideBy = step => go(current + step);   // used for the arrow keys (planets.js)
  go(0);
}

function slideButton(label, name) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pixel-btn slide-btn';
  button.textContent = label;
  button.setAttribute('aria-label', name);
  button.title = name;
  return button;
}
