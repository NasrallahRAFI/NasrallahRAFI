(() => {
  'use strict';
  const page = document.querySelector('.dc');
  if (!page) return;
  // Native links remain usable for opening a figure in its own tab.
  const viewer = page.querySelector('.dc-viewer');
  if (!viewer?.showModal) return;
  const pane = viewer.querySelector('div');
  const zoom = viewer.querySelector('button');
  function setZoom(large) {
    pane.classList.toggle('is-large', large);
    zoom.setAttribute('aria-pressed', String(large));
    pane.scrollTo(0, 0);
  }
  zoom.addEventListener('click', () => setZoom(!pane.classList.contains('is-large')));
  viewer.addEventListener('close', () => pane.replaceChildren());
  viewer.addEventListener('click', event => {
    if (event.target === viewer) viewer.close();
  });
  page.querySelectorAll('[data-zoom]').forEach(link => {
    link.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      const image = new Image();
      image.alt = link.querySelector('img')?.alt || link.textContent.trim();
      image.src = link.href;
      pane.replaceChildren(image);
      setZoom(false);
      viewer.showModal();
    });
  });
})();
