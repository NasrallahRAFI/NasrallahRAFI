(() => {
  'use strict';
  const page = document.querySelector('.dc');
  if (!page) return;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function switcher(group, select) {
    const buttons = [...group.querySelectorAll('button')];
    group.hidden = false;
    buttons.forEach((button, index) => {
      button.addEventListener('click', () => {
        if (button.getAttribute('aria-pressed') === 'true') return;
        buttons.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        select(index, true);
      });
    });
    select(buttons.findIndex(item => item.getAttribute('aria-pressed') === 'true'), false);
  }

  page.querySelectorAll('[data-gallery]').forEach(gallery => {
    const slides = gallery.querySelectorAll('figure');
    let current = 0;
    switcher(gallery.querySelector('.dc-options'), (index, animate) => {
      slides.forEach((slide, i) => { slide.hidden = i !== index; });
      if (animate && !reducedMotion.matches && slides[index].animate) {
        const offset = index > current ? '5%' : '-5%';
        slides[index].animate([
          { transform: 'translateX(' + offset + ')', opacity: .4 },
          { transform: 'translateX(0)', opacity: 1 }
        ], { duration: 310, easing: 'cubic-bezier(.2,.8,.25,1)' });
      }
      current = index;
    });
  });

  const chart = page.querySelector('[data-chart]');
  const outcomes = chart.querySelectorAll('.dc-allocation p');
  switcher(chart.querySelector('[data-model]'), index => {
    chart.dataset.focus = index ? 'student' : 'teacher';
    outcomes.forEach((outcome, i) => { outcome.hidden = i !== index; });
  });
  if ('IntersectionObserver' in window && !reducedMotion.matches) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        target.classList.add('dc-draw');
        observer.unobserve(target);
      });
    });
    page.querySelectorAll('.dc-limit, .dc-row').forEach(item => observer.observe(item));
  }
})();
