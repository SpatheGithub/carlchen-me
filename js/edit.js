/* Carl Chen. index.html?edit: change the words on the page without opening the code.

   Click any text and type. "Save index.html" then makes a copy of the page's own file with the new words in place
   of the old ones and nothing else touched. The 3D is switched off while editing, so every piece of text is laid out
   in the open, including the ones that normally come and go as the keyboard scrolls. Nothing is sent anywhere: the
   new file is saved on this computer, and it goes online when it is uploaded like any other change. */

(() => {
  'use strict';

  const doc = document, root = doc.documentElement;
  const $$ = (s, el = doc) => Array.from(el.querySelectorAll(s));
  root.classList.add('editing');
  $$('.rise').forEach((el) => el.classList.add('in'));

  const style = doc.createElement('style');
  style.textContent = `
    .editing body { padding-bottom: 104px; }
    .editing .scans { display: grid; }
    .editing .bar nav { display: flex; position: static; flex-direction: row; flex-wrap: wrap; padding: 0; border: 0; }
    .editing .menu { display: none; }
    .editing [data-piece] { outline: 1px dashed transparent; outline-offset: 4px; border-radius: 2px; cursor: text; transition: outline-color 0.15s; }
    .editing [data-piece]:hover { outline-color: var(--line-2); }
    .editing [data-piece]:focus { outline: 2px solid var(--orange); }
    .editing [data-piece].changed { background: var(--peach-2); }
    .editbar { position: fixed; z-index: 30; left: 0; right: 0; bottom: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 12px 20px; padding: 14px var(--g) 18px; background: var(--paper-2); border-top: 1px solid var(--ink); font-size: 0.9375rem; }
    .editbar p { flex: 1 1 16rem; margin: 0; color: var(--ink-2); }
    .editbar b { font-weight: 500; color: var(--ink); }
  `;
  doc.head.appendChild(style);

  /* The pieces that can be changed: the smallest elements that hold a whole phrase, in the order they come in the file. */
  const PIECES = '.mark, .bar nav a, h1, h2, h3, h4, p, figcaption, dt, dd, .cap, .caps li, a.key, .links span, .links i, .foot span, .foot a';
  const pieces = $$(PIECES)
    .filter((el) => !el.parentElement.closest(PIECES) && el.textContent.trim())
    .map((el) => ({ el, was: el.innerHTML, saved: null, rich: el.children.length > 0 }));

  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  /* what a piece says now, written the way the file writes it */
  function value(p) {
    if (!p.rich) return esc(p.el.textContent.replace(/ /g, ' ').replace(/\s*\n\s*/g, ' ').trim());
    /* a piece with a link or small print inside keeps those; anything the browser added while typing is taken out */
    return p.el.innerHTML.replace(/&nbsp;/g, ' ').replace(/<br\s*\/?>/gi, ' ').replace(/<\/?(div|span|font)[^>]*>/gi, '').replace(/\sstyle="[^"]*"/gi, '').trim();
  }
  const onDisk = (p) => (p.saved === null ? p.was : p.saved);
  const unsaved = () => pieces.filter((p) => value(p) !== onDisk(p)).length;

  const bar = doc.createElement('div');
  bar.className = 'editbar';
  bar.innerHTML = '<p><b>Editing the text.</b> <span></span></p>' +
    '<button type="button" class="key primary">Save index.html</button><button type="button" class="key">Leave editing</button>';
  const sayEl = bar.querySelector('span'), [saveBtn, doneBtn] = bar.querySelectorAll('button');
  const HELP = 'Click any text and type. Enter finishes a piece, Esc puts it back.';
  const say = (text) => { sayEl.textContent = text; };
  function count() {
    const n = unsaved();
    say(n ? n + (n === 1 ? ' change' : ' changes') + ' not saved yet.' : HELP);
  }

  for (const p of pieces) {
    const el = p.el;
    el.dataset.piece = '';
    el.contentEditable = 'true';
    if (!p.rich) { try { el.contentEditable = 'plaintext-only'; } catch (_) { /* older browsers keep 'true' */ } }
    el.spellcheck = true;
    el.addEventListener('input', () => { el.classList.toggle('changed', value(p) !== onDisk(p)); count(); });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
      if (e.key === 'Escape') { el.innerHTML = onDisk(p); el.classList.remove('changed'); count(); el.blur(); }
    });
    el.addEventListener('paste', (e) => {
      e.preventDefault();
      const text = ((e.clipboardData || window.clipboardData).getData('text/plain') || '').replace(/\s+/g, ' ');
      doc.execCommand('insertText', false, text);
    });
  }
  doc.body.appendChild(bar);
  count();

  /* while editing, links and buttons on the page do nothing: a click only puts the cursor in the text */
  doc.addEventListener('click', (e) => { if (!e.target.closest('.editbar') && e.target.closest('a, button')) { e.preventDefault(); e.stopPropagation(); } }, true);
  doc.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); }, true);
  addEventListener('beforeunload', (e) => { if (unsaved()) { e.preventDefault(); e.returnValue = ''; } });

  /* the file as it is on disk or on the site; opened straight from a folder, the browser has to be handed it */
  async function source() {
    if (location.protocol !== 'file:') {
      try { const r = await fetch(location.pathname, { cache: 'no-store' }); if (r.ok) return await r.text(); } catch (_) { /* fall through */ }
    }
    return new Promise((resolve) => {
      const input = doc.createElement('input');
      input.type = 'file'; input.accept = '.html,text/html';
      input.onchange = () => { const f = input.files[0]; if (f) f.text().then(resolve, () => resolve(null)); else resolve(null); };
      say('Choose the index.html you are editing, so the new one can be made from it.');
      input.click();
    });
  }

  /* Walk the file once, in the same order as the pieces, and swap each piece's old words for its new ones.
     A piece is found as its old words sitting directly inside a tag of its own kind, so the same phrase
     elsewhere in the file is never mistaken for it. Everything between the pieces is copied as it is. */
  function build(src) {
    /* the search starts at the body, so nothing in the head (the tab title, say) can be taken for a piece */
    let cursor = Math.max(0, src.indexOf('<body')), out = src.slice(0, cursor), missed = 0, found = 0;
    for (const p of pieces) {
      const now = value(p), name = p.el.tagName.toLowerCase();
      let hit = -1, len = 0;
      for (const was of [p.saved, p.was]) {
        if (was === null || hit >= 0) continue;
        for (let i = src.indexOf(was, cursor); i >= 0; i = src.indexOf(was, i + 1)) {
          const open = src.lastIndexOf('<', i - 1);
          const own = src[i - 1] === '>' && src.startsWith(name, open + 1) && /[\s>]/.test(src[open + 1 + name.length]);
          if (own && src.startsWith('</', i + was.length)) { hit = i; len = was.length; break; }
        }
      }
      if (hit < 0) { if (now !== onDisk(p)) missed++; continue; }
      found++;
      out += src.slice(cursor, hit) + now;
      cursor = hit + len;
    }
    return { text: out + src.slice(cursor), missed, found };
  }

  async function save() {
    const src = await source();
    if (!src) return say('Nothing was saved.');
    const made = build(src);
    const done = (text) => {
      for (const p of pieces) { p.saved = value(p); p.el.classList.remove('changed'); }
      say(text + (made.missed ? ' ' + made.missed + ' piece(s) could not be placed and were left as they were.' : ''));
    };

    /* 1. The preview on this computer can write the file itself, straight into the site folder. */
    try {
      const r = await fetch('/__save', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: made.text });
      if (r.ok && (await r.text()) === 'saved') return done('Saved into your site folder. Upload index.html to put the change online.');
    } catch (_) { /* no such thing on the live site: go on */ }

    /* 2. A browser that can ask where to put a file. */
    const blob = new Blob([made.text], { type: 'text/html' });
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: 'index.html', types: [{ description: 'Web page', accept: { 'text/html': ['.html'] } }] });
        const w = await handle.createWritable();
        await w.write(blob); await w.close();
        return done('Saved where you chose. Upload it to put the change online.');
      } catch (err) {
        if (err && err.name === 'AbortError') return say('Nothing was saved.');
      }
    }

    /* 3. An ordinary download. The page cannot see whether it arrived, so it does not claim that it did,
          and the changes stay marked as not saved. */
    const a = doc.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'index.html';
    doc.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    say('Look in your downloads folder for index.html, put it in the site folder in place of the old one, then upload it. If no file arrived, this window cannot save files: open the page in your own browser.');
  }

  saveBtn.addEventListener('click', save);
  doneBtn.addEventListener('click', () => {
    if (unsaved() && !confirm('Leave without saving your changes?')) return;
    for (const p of pieces) p.saved = value(p);        /* so the browser does not ask a second time */
    location.href = location.pathname + location.hash;
  });

  /* A browser sometimes shows its own kept copy of a page instead of the file as it is now. Editing that would mean
     working on old words, so the page is checked against the file: if they differ it is loaded again, fresh, once. */
  (async () => {
    if (location.protocol === 'file:') return;
    try {
      const r = await fetch(location.pathname, { cache: 'no-store' });
      if (!r.ok || build(await r.text()).found === pieces.length) return;
      if (/[?&]fresh=/.test(location.search)) return say('This page does not match its file. Reload it before editing.');
      location.replace(location.pathname + '?edit&fresh=' + Date.now());
    } catch (_) { /* offline: nothing to compare with */ }
  })();

  window.__edit = { pieces, value, build, source, unsaved };
})();
