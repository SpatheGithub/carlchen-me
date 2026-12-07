/* Carl Chen. What every page needs: the menu on small screens, things arriving as they scroll in,
   film loops that play only while on screen, and the note form. */

(() => {
  'use strict';

  const doc = document;
  const $ = (s, el = doc) => el.querySelector(s);
  const $$ = (s, el = doc) => Array.from(el.querySelectorAll(s));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* index.html?edit: every piece of text can be clicked and changed, then saved as a new index.html (see edit.js) */
  if (/[?&]edit\b/.test(location.search)) { const s = doc.createElement('script'); s.src = 'js/edit.js'; doc.body.appendChild(s); }

  /* the menu */
  const menu = $('.menu'), nav = $('#nav');
  if (menu && nav) {
    const set = (open) => { menu.setAttribute('aria-expanded', String(open)); nav.classList.toggle('open', open); };
    menu.addEventListener('click', () => set(menu.getAttribute('aria-expanded') !== 'true'));
    nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  }

  /* arriving */
  const rise = $$('.rise');
  if ('IntersectionObserver' in window && !reduced) {
    const io = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }, { rootMargin: '0px 0px -10% 0px', threshold: 0.05 });
    rise.forEach((el) => io.observe(el));
  } else rise.forEach((el) => el.classList.add('in'));

  /* film loops */
  const vids = $$('video[data-src]');
  if ('IntersectionObserver' in window) {
    const vo = new IntersectionObserver((list) => {
      for (const e of list) {
        const v = e.target;
        if (e.isIntersecting) { if (!v.src) v.src = v.dataset.src; if (!reduced) v.play().catch(() => {}); } else if (v.src) v.pause();
      }
    }, { rootMargin: '200px 0px' });
    vids.forEach((v) => vo.observe(v));
  } else vids.forEach((v) => { v.src = v.dataset.src; });
  if (reduced) vids.forEach((v) => { if (!v.closest('a')) v.controls = true; });

  /* the note */
  const form = $('#note'), text = $('#note-text'), copy = $('#copy');
  if (form && text) {
    const send = () => { location.href = 'mailto:carlchen@college.harvard.edu?subject=' + encodeURIComponent('Hello, Carl') + '&body=' + encodeURIComponent(text.value || 'Hi Carl,'); };
    form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
    text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
    text.addEventListener('input', () => { text.style.height = 'auto'; text.style.height = text.scrollHeight + 'px'; });
  }
  if (copy) {
    copy.addEventListener('click', () => {
      const was = copy.textContent;
      const done = (ok) => { copy.textContent = ok ? 'Copied' : copy.dataset.email; setTimeout(() => { copy.textContent = was; }, 1800); };
      if (navigator.clipboard) navigator.clipboard.writeText(copy.dataset.email).then(() => done(true), () => done(false)); else done(false);
    });
  }
})();
