document.querySelectorAll('.wg-animated').forEach(gallery => {
  const button = gallery.querySelector('.wg-motion');
  const stillLabel = button.textContent;
  const fields = gallery.querySelectorAll('img[src$=".webp"]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let still = reduced.matches;

  // Canvas captures the first frame of an animated image, keeping the original
  // image's alt text and the link to the full animation available.
  function showFrame(image) {
    if (!still || !image.naturalWidth || image.parentElement.querySelector('canvas')) return;
    const frame = document.createElement('canvas');
    frame.width = image.naturalWidth;
    frame.height = image.naturalHeight;
    frame.setAttribute('aria-hidden', 'true');
    frame.getContext('2d').drawImage(image, 0, 0);
    image.after(frame);
  }

  function update() {
    gallery.querySelectorAll('canvas').forEach(frame => frame.remove());
    if (still) fields.forEach(showFrame);
    button.textContent = still ? button.dataset.play : stillLabel;
  }

  fields.forEach(image => {
    if (!image.complete) image.addEventListener('load', () => showFrame(image), { once: true });
    // The shared figure viewer opens the original GIF. Keep the still view
    // selected when a visitor enlarges a field plot.
    image.closest('a').addEventListener('click', () => {
      const enlarged = document.querySelector('.dc-viewer[open] img');
      const source = image.parentElement.querySelector('canvas');
      if (!enlarged || !source) return;
      const frame = source.cloneNode();
      frame.removeAttribute('aria-hidden');
      frame.setAttribute('role', 'img');
      frame.setAttribute('aria-label', image.alt);
      frame.getContext('2d').drawImage(source, 0, 0);
      enlarged.replaceWith(frame);
    });
  });
  reduced.addEventListener('change', () => {
    still = reduced.matches;
    update();
  });
  button.addEventListener('click', () => {
    still = !still;
    update();
  });
  update();
  button.hidden = false;
});
