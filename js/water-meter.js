(() => {
  const film = document.querySelector('.meter-motion video');
  const positions = document.querySelector('.meter-positions');
  const buttons = positions.querySelectorAll('[data-position]');

  // The twelve-second clip starts at sheet 1's zero-degree position.
  function showPosition() {
    for (const button of buttons) {
      const atPosition = film.paused && Math.abs(film.currentTime - Number(button.dataset.position)) < 1 / 30;
      button.setAttribute('aria-pressed', String(atPosition));
    }
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      film.pause();
      film.currentTime = Number(button.dataset.position);
      showPosition();
    });
  }
  function enablePositions() {
    positions.hidden = false;
    showPosition();
  }
  if (film.readyState >= 1) enablePositions();
  film.addEventListener('loadedmetadata', enablePositions);
  film.addEventListener('error', () => { positions.hidden = true; });
  for (const event of ['play', 'pause', 'seeked']) film.addEventListener(event, showPosition);
})();
