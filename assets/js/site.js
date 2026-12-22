(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const clamp = v => Math.min(1, Math.max(0, v));

  // Header: a slim bar once the first screen has started to scroll away
  const top = $('.top'), stick = () => top.classList.toggle('stuck', scrollY > 260);
  addEventListener('scroll', stick, { passive: true }); stick();

  const drop = $('.top details');
  let hover = false, leave = 0;
  drop.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { clearTimeout(leave); hover = drop.open = true; } });
  drop.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hover = false; leave = setTimeout(() => { drop.open = false; }, 220); } });
  $('summary', drop).addEventListener('click', e => { if (hover && e.detail) e.preventDefault(); });
  document.addEventListener('click', e => { if (!drop.contains(e.target)) drop.open = false; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drop.open) { drop.open = false; $('summary', drop).focus(); } });
  const sheet = $('.sheet');
  $('.burger').addEventListener('click', () => sheet.showModal());
  $('button', sheet).addEventListener('click', () => sheet.close());

  // Photo reveals and the closing truss
  const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { threshold: .15 });
  $$('.pic').forEach(p => seen.observe(p));
  const truss = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); truss.disconnect(); } }), { threshold: .8 });
  $$('.truss').forEach(t => truss.observe(t));

  // Project showcase: the picture follows whichever name is hovered, focused or up next
  const show = $('.show');
  if (show) {
    const items = $$('li', show), pics = $$('.show-pics img', show);
    let now = 0, timer = 0, busy = false, inView = false, moved = false;
    const pick = i => {
      if (i === now) return;
      moved = true;
      pics.forEach((p, j) => { p.classList.toggle('was', j === now); p.classList.remove('on'); });
      pics[i].loading = 'eager'; void pics[i].offsetWidth; pics[i].classList.add('on');
      items.forEach((li, j) => li.classList.toggle('on', j === i)); now = i;
    };
    // The first change comes quickly, so it is clear the pictures move; after that each one holds longer
    const FIRST = 1300, HOLD = 3600;
    const next = () => {
      clearTimeout(timer); if (calm || busy || !inView) return;
      const mine = timer = setTimeout(async () => {
        const i = (now + 1) % items.length;
        await pics[i].decode().catch(() => {});
        if (mine === timer && !busy && inView) { pick(i); next(); }
      }, moved ? HOLD : FIRST);
    };
    items.forEach((li, i) => {
      li.addEventListener('pointerenter', () => pick(i)); li.addEventListener('focusin', () => pick(i));
    });
    const list = $('ul', show);
    for (const [on, off] of [['pointerenter', 'pointerleave'], ['focusin', 'focusout']]) {
      list.addEventListener(on, () => { busy = true; next(); }); list.addEventListener(off, () => { busy = false; next(); });
    }
    new IntersectionObserver(es => { inView = es[es.length - 1].isIntersecting; if (inView) pics.forEach(p => { p.loading = 'eager'; }); next(); }, { threshold: .4 }).observe(show);
  }

  // Swap the fallback photograph for a live scene
  const mount = (stage, scene) => {
    const canvas = document.createElement('canvas'), photo = $('img', stage);
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', stage.dataset.label);
    photo.replaceWith(canvas);
    const paint = window.Timber && Timber[scene](canvas);
    if (!paint) canvas.replaceWith(photo);
    return paint;
  };
  const near = (el, fn) => { const o = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { o.disconnect(); fn(); } }, { rootMargin: '500px' }); o.observe(el); };

  // Build animations: play while in view, pause on request, jump to any step
  $$('.play').forEach(root => near(root, () => {
    const stage = $('.stage', root), rows = $$('li button', root), paint = mount(stage, root.dataset.scene);
    if (!paint) { rows.forEach(b => { b.disabled = true; }); return; }
    const UNIT = +root.dataset.pace || 3400, HOLD = .82; // ms per step, and how much of it moves
    const ctl = document.createElement('button'), cap = document.createElement('p');
    ctl.type = 'button'; ctl.className = 'ctl'; cap.className = 'cap';
    stage.append(ctl); root.append(cap);
    let t = calm ? 5 : 0, playing = !calm, inView = false, raf = 0, prev = 0, shown = -1;
    const draw = () => {
      const n = Math.min(4, Math.floor(t));
      paint(t >= 5 ? 5 : n + Math.min(1, (t - n) / HOLD) * .9999);
      rows.forEach((b, i) => {
        b.classList.toggle('on', i === n); b.style.setProperty('--p', clamp(t - i));
        i === n ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current');
      });
      if (shown !== n) { shown = n; const h = document.createElement('b'); h.textContent = $('b', rows[n]).textContent; cap.replaceChildren(h, $('span', rows[n]).textContent); }
      const label = playing ? 'Pause' : t >= 5 ? 'Watch it again' : 'Play';
      if (ctl.textContent !== label) ctl.textContent = label;
    };
    const tick = now => {
      raf = 0; if (!playing || !inView) return;
      t = Math.min(5, t + Math.min(100, Math.max(0, now - prev)) / UNIT); prev = now;
      if (t >= 5) playing = false;
      draw(); run();
    };
    const run = () => { if (playing && inView && !raf) raf = requestAnimationFrame(tick); };
    const start = () => { playing = true; prev = performance.now(); draw(); run(); };
    ctl.addEventListener('click', () => { if (playing) { playing = false; draw(); } else { if (t >= 5) t = 0; start(); } });
    // With reduced motion a step shows its finished state and nothing moves
    rows.forEach((b, i) => b.addEventListener('click', () => { if (calm) { t = i + .999; draw(); } else { t = i; start(); } }));
    new IntersectionObserver(es => { const r = es[es.length - 1].intersectionRatio; inView = r >= .6 || (inView && r > .15); prev = performance.now(); run(); }, { threshold: [.15, .6] }).observe(stage);
    draw();
  }));

  // Design page: turn the frame by hand, change the wood, switch to the drawing
  const turn = $('.turn');
  if (turn) near(turn, () => {
    const stage = $('.stage', turn), paint = mount(stage, 'barn');
    if (!paint) { $('.opts', turn).hidden = true; return; }
    const canvas = $('canvas', stage), v = { yaw: .62, pitch: .27, frame: true, drawing: true, wood: 'pine' };
    let queued = 0, from = null, idle = !calm, last = 0, inView = false;
    // Keeps the frame filling the box at every tilt: [tilt, distance, height aimed at]
    const FIT = [[.04, 60, 9.9], [.27, 60, 6.6], [.5, 71, 6.3], [.8, 81, 6.6], [1.2, 83, 7.7]];
    const settle = () => {
      const i = Math.max(1, FIT.findIndex(f => f[0] >= v.pitch)), a = FIT[i - 1], b = FIT[i], k = (v.pitch - a[0]) / (b[0] - a[0]);
      v.dist = a[1] + (b[1] - a[1]) * k; v.aim = a[2] + (b[2] - a[2]) * k; v.fit = 1.34;
    };
    settle();
    const draw = () => { queued = 0; paint(2.999, v); };
    const ask = () => { if (!queued) queued = requestAnimationFrame(draw); };
    const drift = now => { if (!idle || !inView) return; v.yaw += Math.min(60, now - last) * .00012; last = now; paint(2.999, v); requestAnimationFrame(drift); };
    new IntersectionObserver(es => { inView = es[es.length - 1].isIntersecting; if (inView && idle) { last = performance.now(); requestAnimationFrame(drift); } }).observe(stage);
    const move = (dx, dy) => { idle = false; v.yaw -= dx; v.pitch = Math.min(1.2, Math.max(.04, v.pitch + dy)); settle(); ask(); };
    canvas.tabIndex = 0;
    canvas.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY]; idle = false; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!from) return; move((e.clientX - from[0]) * .008, (e.clientY - from[1]) * .005); from = [e.clientX, e.clientY]; });
    for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { from = null; });
    canvas.addEventListener('keydown', e => {
      const k = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowUp: [0, .08], ArrowDown: [0, -.08] }[e.key];
      if (k) { e.preventDefault(); move(...k); }
    });
    turn.addEventListener('change', () => {
      const pick = $('input:checked', turn).value; v.drawing = pick === 'drawing'; if (!v.drawing) v.wood = pick; ask();
    });
    draw();
  });

  // Photo viewer
  const all = $$('.rows button');
  if (all.length) {
    const box = document.createElement('dialog'); box.className = 'box'; box.setAttribute('aria-label', 'Photo viewer');
    box.innerHTML = '<figure><img alt=""><figcaption aria-live="polite"></figcaption></figure><button type="button" class="prev" aria-label="Previous photo"></button><button type="button" class="next" aria-label="Next photo"></button><button type="button" class="x">Close</button>';
    document.body.append(box);
    const img = $('img', box), cap = $('figcaption', box);
    let set = [], at = 0, x0 = null;
    const go = i => {
      at = (i + set.length) % set.length; const s = $('img', set[at]);
      img.src = set[at].dataset.full; img.alt = s.alt; cap.textContent = `${s.alt}. ${at + 1} of ${set.length}`;
      new Image().src = set[(at + 1) % set.length].dataset.full;
    };
    all.forEach(b => b.addEventListener('click', () => { set = $$('button', b.parentElement); go(set.indexOf(b)); box.showModal(); }));
    $('.prev', box).addEventListener('click', () => go(at - 1)); $('.next', box).addEventListener('click', () => go(at + 1));
    $('.x', box).addEventListener('click', () => box.close());
    box.addEventListener('close', () => { img.removeAttribute('src'); set[at] && set[at].focus(); });
    box.addEventListener('click', e => { if (e.target.tagName === 'FIGURE') box.close(); });
    box.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') go(at - 1); if (e.key === 'ArrowRight') go(at + 1); });
    box.addEventListener('pointerdown', e => { x0 = e.clientX; });
    box.addEventListener('pointerup', e => { if (x0 !== null && Math.abs(e.clientX - x0) > 60) go(at + (e.clientX < x0 ? 1 : -1)); x0 = null; });
    img.draggable = false;
  }

  // Project links along the top of a gallery follow the page
  const links = $$('.jump a');
  if (links.length) {
    const spots = links.map(a => $(a.getAttribute('href')));
    const mark = () => {
      let n = 0; spots.forEach((s, i) => { if (s.getBoundingClientRect().top < innerHeight * .4) n = i; });
      links.forEach((a, i) => { if (a.classList.toggle('on', i === n) && a.dataset.on !== '1') { const u = a.closest('ul'); u.scrollTo({ left: a.offsetLeft - u.offsetLeft - 40, behavior: calm ? 'auto' : 'smooth' }); } a.dataset.on = i === n ? '1' : ''; });
    };
    addEventListener('scroll', mark, { passive: true }); mark();
  }

  // Contact form: opens the visitor's email app with everything filled in. Nothing is sent from this page.
  const form = $('.ask');
  if (form) {
    form.noValidate = true;
    const need = $$('[required]', form);
    const check = el => {
      const ok = !!el.value.trim() && el.validity.valid, err = document.getElementById(el.getAttribute('aria-describedby'));
      err.textContent = ok ? '' : err.dataset.msg; el.setAttribute('aria-invalid', !ok); return ok;
    };
    let tried = false;
    form.addEventListener('input', e => { if (tried && need.includes(e.target)) check(e.target); });
    form.addEventListener('submit', e => {
      e.preventDefault(); tried = true;
      const bad = need.filter(el => !check(el));
      if (bad.length) { bad[0].focus(); return; }
      const data = [...new FormData(form)].filter(([, v]) => v.trim());
      const kind = form.elements['Type of project'].value;
      location.href = `mailto:info@mainetimberframes.com?subject=${encodeURIComponent(kind ? `Timber frame inquiry: ${kind}` : 'Timber frame inquiry')}&body=${encodeURIComponent(data.map(r => r.join(': ')).join('\r\n'))}`;
      $('.status', form).textContent = 'Your email app should now be open with these details. Press send there to reach us. If nothing opened, call 207-967-2747.';
    });
  }
})();
