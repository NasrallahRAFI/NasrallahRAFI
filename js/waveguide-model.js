// Illustrative TE10 field in the 50 mm model, projected onto an oblique cutaway.
(() => {
  const model = document.querySelector('.wg-model');
  const canvas = model.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const fr = document.documentElement.lang === 'fr';
  const number = value => value.toFixed(2).replace('.', fr ? ',' : '.');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const materials = model.querySelectorAll('[data-er]');
  const pause = model.querySelector('.wg-pause');
  const tau = 2 * Math.PI;
  let wavelength, request, last;
  let phase = 0.6;
  let playing = !reduced.matches;
  let visible = false;

  // Each aperture spans (162,86) on screen. The guide runs (380,-164)
  // from the front aperture to the back. Paint only the field each frame.
  function layer(draw) {
    const sheet = document.createElement('canvas');
    sheet.width = canvas.width;
    sheet.height = canvas.height;
    const pen = sheet.getContext('2d');
    pen.scale(2, 2);
    draw(pen);
    return sheet;
  }

  function plate(pen, x, y) {
    pen.save();
    pen.transform(1, 86/162, 0, 1, x, y);
    const rim = new Path2D();
    rim.roundRect(-18, -18, 198, 134, 6);
    rim.rect(0, 0, 162, 98);
    const metal = pen.createLinearGradient(-12, 0, 170, 68);
    ['#fce2aa', '#ad7039', '#ffe2a1', '#c0833b', '#674122', '#f3b966']
      .forEach((color, i) => metal.addColorStop(i / 5, color));
    pen.save();
    pen.fillStyle = '#87542d';
    for (let k = 0; k < 9; k++) {
      pen.translate(1, -164/380 - 86/162);
      pen.fill(rim, 'evenodd');
    }
    pen.restore();
    pen.fillStyle = metal;
    pen.fill(rim, 'evenodd');
    pen.strokeStyle = '#ffdfa2';
    pen.lineWidth = 1.15;
    pen.stroke(rim);
    pen.strokeStyle = '#392915';
    pen.strokeRect(-3, -3, 168, 104);
    for (const u of [-9, 171]) {
      for (const v of [-9, 107]) {
        pen.beginPath();
        pen.arc(u, v, 4.2, 0, tau);
        pen.fillStyle = '#0b1119';
        pen.fill();
        pen.strokeStyle = '#f9d59a';
        pen.stroke();
      }
    }
    pen.restore();
  }

  function path(pen, d, stroke, fill) {
    const line = new Path2D(d);
    if (fill) {
      pen.fillStyle = fill;
      pen.fill(line);
    }
    pen.strokeStyle = stroke;
    pen.stroke(line);
  }

  const back = layer(pen => {
    plate(pen, 447, 50);
    path(pen, 'M67 214L447 50V148L67 312Z', '#dfad68', '#182838');
    path(pen, 'M67 312L447 148L609 234L229 398Z', '#deb26e', '#10212d');
    pen.lineWidth = .65;
    for (let i = 1; i < 20; i++) {
      const x = 67 + 19*i, y = 214 - 8.2*i;
      path(pen, `M${x} ${y}v98l162 86`, '#355062');
    }
    for (let i = 1; i < 10; i++) {
      path(pen, `M${67+16.2*i} ${312+8.6*i}l380 -164`, '#355062');
      path(pen, `M67 ${214+9.8*i}l380 -164`, '#355062');
    }
  });

  function dimension(pen, x, y, dx, dy, text) {
    const length = Math.hypot(dx, dy);
    pen.save();
    pen.translate(x, y);
    pen.rotate(Math.atan2(dy, dx));
    pen.font = '500 17px Outfit, sans-serif';
    pen.fillStyle = '#d1deeb';
    pen.textAlign = 'center';
    const gap = pen.measureText(text).width / 2 + 9;
    pen.fillText(text, length/2, 5);
    path(pen, `M0 -6V6M0 0H${length/2-gap}M${length/2+gap} 0H${length}m0 -6V6`, '#8296aa');
    pen.restore();
  }

  const front = layer(pen => {
    path(pen, 'M229 300L609 136V234L229 398Z', '#a0d5e39c', '#6eb8f410');
    path(pen, 'M67 214L447 50L609 136L229 300Z', '#9cc5dc88', '#95d2ff08');
    pen.lineWidth = 3;
    path(pen, 'M67 214L447 50M229 398L609 234', '#dea967');
    pen.lineWidth = 1;
    plate(pen, 67, 214);
    dimension(pen, 54, 355, 162, 86, number(22.86)+' mm');
    dimension(pen, 249, 430, 380, -164, '50 mm');
    dimension(pen, 24, 289, 0, -98, number(10.16)+' mm');
  });

  // Two cubic segments approximate sin(pi*x/a) across the broad wall.
  // Reversing the same curve closes the ribbon between adjacent sections.
  function section(line, x, y, height, reverse = false) {
    const dx = reverse ? -162 : 162;
    const dy = reverse ? -86 : 86;
    if (reverse) { x += 162; y += 86; }
    const tangent = height * Math.PI / 6;
    line.lineTo(x, y);
    line.bezierCurveTo(x+dx/6, y+dy/6-tangent, x+dx/3, y+dy/3-height, x+dx/2, y+dy/2-height);
    line.bezierCurveTo(x+2*dx/3, y+2*dy/3-height, x+5*dx/6, y+5*dy/6-tangent, x+dx, y+dy);
  }

  // E_y / E_max = sin(pi*x/a) cos(2*pi*z/lambda_g - phase).
  // Mesh height represents signed field, with slowed time.
  function render() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(back, 0, 0);
    ctx.save();
    ctx.scale(2, 2);
    const rows = 120;
    const columns = 28;
    const waves = tau * 50 / wavelength;
    const heights = new Float32Array(rows + 1);
    for (let i = rows; i >= 0; i--) {
      const z = i / rows;
      const field = Math.cos(waves*z - phase);
      const x = 67 + 380*z, y = 263 - 164*z;
      heights[i] = field*46;
      const hue = field > 0 ? 186 - field*151 : 186 - field*43;
      ctx.strokeStyle = ctx.fillStyle = `hsl(${hue} 98% ${56 + 16*Math.abs(field)}%)`;
      ctx.beginPath();
      section(ctx, x, y, heights[i]);
      ctx.lineWidth = i % 4 === 0 ? 1.35 : .8;
      ctx.globalAlpha = .88;
      ctx.stroke();
      if (i < rows) {
        section(ctx, x+380/rows, y-164/rows, heights[i+1], true);
        ctx.globalAlpha = .52;
        ctx.fill();
      }
    }
    ctx.strokeStyle = '#ecfaff';
    for (let j = 0; j <= columns; j += 2) {
      const w = j / columns;
      const amp = Math.sin(Math.PI*w);
      ctx.beginPath();
      for (let i = 0; i <= rows; i++) {
        const z = i / rows;
        ctx.lineTo(67 + 162*w + 380*z, 263 + 86*w - 164*z - amp*heights[i]);
      }
      ctx.globalAlpha = j === columns/2 ? .9 : .45;
      ctx.lineWidth = j === columns/2 ? 1.45 : .75;
      ctx.stroke();
    }
    ctx.restore();
    ctx.drawImage(front, 0, 0);
  }

  function tick(now) {
    if (now - last >= 32) {
      phase = (phase + Math.min(now-last, 80)*tau/3800) % tau;
      last = now;
      render();
    }
    request = requestAnimationFrame(tick);
  }

  function sync() {
    cancelAnimationFrame(request);
    pause.setAttribute('aria-label', playing ? pause.dataset.pause : pause.dataset.play);
    pause.classList.toggle('is-paused', !playing);
    if (visible && playing && !document.hidden) {
      last = performance.now();
      request = requestAnimationFrame(tick);
    }
  }

  function select(button) {
    materials.forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    // At 10 GHz the study uses a 30 mm free-space wavelength.
    wavelength = 30 / Math.sqrt(Number(button.dataset.er) - (15 / 22.86)**2);
    model.querySelector('output').textContent = number(wavelength) + ' mm';
    render();
  }

  materials.forEach(button => button.addEventListener('click', () => select(button)));
  pause.addEventListener('click', () => { playing = !playing; sync(); });
  reduced.addEventListener('change', () => { playing = !reduced.matches; sync(); });
  document.addEventListener('visibilitychange', sync);
  select(model.querySelector('[aria-pressed="true"]'));
  model.hidden = false;
  model.previousElementSibling.hidden = true;
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(canvas);
})();
