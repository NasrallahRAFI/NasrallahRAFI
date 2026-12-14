(() => {
  'use strict';
  const fr = document.documentElement.lang === 'fr';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function enter(element, direction = 1) {
    if (!element || reduced.matches || !element.animate) return;
    element.animate([
      { opacity: .45, transform: 'translateX(' + (direction * 16) + 'px)' },
      { opacity: 1, transform: 'translateX(0)' }
    ], { duration: 320, easing: 'cubic-bezier(.2,.8,.25,1)' });
  }

  function choices(group, change, initial = 0) {
    const buttons = [...group.querySelectorAll('button')];
    let selected;
    function select(i) {
      if (selected === i) return;
      buttons.forEach((button, j) => button.setAttribute('aria-pressed', String(j === i)));
      change(i, selected);
      selected = i;
    }
    buttons.forEach((button, i) => button.addEventListener('click', () => select(i)));
    select(initial);
    group.hidden = false;
    return select;
  }

  document.querySelectorAll('.study-switch').forEach(group => {
    const panels = group.querySelectorAll(':scope > .study-panel');
    choices(group.querySelector('.dc-options'), (index, old) => {
      panels.forEach((panel, i) => { panel.hidden = i !== index; });
      if (old !== undefined) enter(panels[index], Math.sign(index - old));
    });
  });

  // Each gallery is a list of linked figures until the controls are ready.
  document.querySelectorAll('.study-reel').forEach(reel => {
    const slides = [...reel.querySelectorAll('figure')];
    if (slides.length < 2) return;
    const controls = document.createElement('div');
    controls.className = 'reel-controls';
    const counter = document.createElement('span');
    counter.setAttribute('aria-live', 'polite');
    let index = 0;
    function show(step) {
      index = (index + step + slides.length) % slides.length;
      slides.forEach((slide, i) => { slide.hidden = i !== index; });
      counter.textContent = (index + 1) + ' / ' + slides.length;
      if (step) enter(slides[index], step);
    }
    function arrow(direction, label) {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', label);
      button.addEventListener('click', () => show(direction));
      return button;
    }
    controls.append(arrow(-1, fr ? 'Image précédente' : 'Previous image'), counter,
      arrow(1, fr ? 'Image suivante' : 'Next image'));
    reel.append(controls);
    reel.addEventListener('keydown', event => {
      if (!['ArrowRight', 'ArrowLeft'].includes(event.key)) return;
      event.preventDefault();
      const wasLink = event.target.closest('a');
      show(event.key === 'ArrowRight' ? 1 : -1);
      if (wasLink) slides[index].querySelector('a').focus({ preventScroll: true });
    });
    show(0);
  });

  const video = document.querySelector('.study-film video');
  if (video) {
    const group = video.parentElement.querySelector('.dc-options');
    const buttons = [...group.querySelectorAll('button')];
    const syncSpeed = () => buttons.forEach(button => {
      button.setAttribute('aria-pressed', String(video.playbackRate === Number(button.dataset.rate)));
    });
    buttons.forEach(button => button.addEventListener('click', () => {
      video.playbackRate = Number(button.dataset.rate);
    }));
    video.addEventListener('ratechange', syncSpeed);
    syncSpeed();
    group.hidden = false;
  }

  const filter = document.querySelector('[data-filter]');
  if (filter) {
    const works = document.querySelector('.portfolio-works');
    choices(filter, (index, old) => {
      for (const work of works.children) {
        work.hidden = index !== 0 && !work.dataset.topics.split(' ').includes(String(index));
      }
      if (old !== undefined) enter(works);
    });
  }

  const experience = document.querySelector('[data-experience]');
  if (experience) {
    const blocks = document.querySelectorAll('#experience .experience-block');
    const select = choices(experience, (index, old) => {
      blocks.forEach((block, i) => { block.hidden = i !== index; });
      if (old !== undefined) enter(blocks[index]);
    }, location.hash === '#academic-background' ? 0 : 1);
    window.addEventListener('hashchange', () => {
      if (location.hash === '#academic-background') select(0);
      if (['#experience', '#work-experience'].includes(location.hash)) select(1);
    });
  }

  if (!reduced.matches && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('study-visible');
        observer.unobserve(entry.target);
      }
    }, { rootMargin: '0px 0px -5% 0px' });
    document.querySelectorAll('.study-chart, .portfolio-works article, .study-reel').forEach(item => observer.observe(item));
  }
})();
