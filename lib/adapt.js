// Przeróbki dostępności. Ten plik działa w dwóch miejscach:
// w procesie głównym (buildCss) i w odizolowanym świecie strony (reszta).
(function (root) {
  if (root.A11Y) return; // stan (nasłuchy, linijka) musi przetrwać kolejne wywołania

  const I18N = root.I18N || require('./i18n');
  let lang = 'pl';
  const tr = (key, vars) => I18N.t(lang, key, vars);
  const OVERLAY = 'a11y-reader';
  const TEXT_LIMIT = 60000;
  let undo = [];

  // ---------- CSS ----------

  const arrow = (fill) =>
    `url('data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="48" height="48"%3E%3Cpath d="M4 4l14 38 6-14 14-6z" fill="${fill}" stroke="black" stroke-width="3"/%3E%3C/svg%3E') 4 4`;

  function buildCss(s) {
    const css = [];
    if (s.contrast) {
      css.push(`
        html, body, body *:not(img):not(video):not(canvas):not(picture):not(svg):not(svg *):not(#a11y-ruler) {
          background-color: #000 !important; color: #fff !important; border-color: #fff !important;
          text-shadow: none !important; box-shadow: none !important;
        }
        body a, body a * { color: #ffd84d !important; text-decoration: underline !important; }
        img[src*=".svg"] { background-color: #fff !important; }
        :focus-visible { outline: 3px solid #00e5ff !important; }`);
    }
    if (s.colorVision !== 'none') {
      // Kolor nie może być jedynym nośnikiem informacji.
      css.push(`
        a { text-decoration: underline !important; }
        [aria-invalid="true"], input:invalid:not(:placeholder-shown) { outline: 3px dashed #000 !important; }`);
    }
    if (s.dyslexia) {
      css.push(`
        body, body *:not(i):not(svg):not(svg *):not([class*="icon"]):not(pre):not(code) {
          font-family: Verdana, Tahoma, sans-serif !important;
          letter-spacing: .05em !important; word-spacing: .16em !important; line-height: 1.8 !important;
        }
        p, li, blockquote { max-width: 70ch !important; text-align: left !important; font-style: normal !important; }
        p { margin-bottom: 1.4em !important; }`);
    }
    if (s.motor) {
      css.push(`
        button, input:not([type="hidden"]), select, textarea, [role="button"] { min-height: 44px !important; min-width: 44px !important; }
        input[type="checkbox"], input[type="radio"] { width: 28px !important; height: 28px !important; min-height: 28px !important; min-width: 28px !important; }
        a { padding-block: 6px !important; }
        :focus-visible { outline: 5px solid #ff8c00 !important; outline-offset: 2px !important; }
        html, html * { cursor: ${arrow('white')}, auto !important; }
        html a, html a *, html button, html button *, html [role="button"] { cursor: ${arrow('orange')}, pointer !important; }`);
    }
    if (s.noMotion) {
      css.push(`
        *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
        marquee { display: block !important; }`);
    }
    css.push(`
      #${OVERLAY} { position: fixed !important; inset: 0 !important; z-index: 2147483646 !important; overflow: auto !important;
        background: #fdfcf7; color: #14171f; padding: 24px !important; margin: 0 !important; }
      #${OVERLAY} > div { max-width: 68ch; margin: 0 auto; font-size: 20px; line-height: 1.7; }
      #${OVERLAY} img { max-width: 100%; height: auto; }
      #${OVERLAY} * { color: #14171f !important; background-color: transparent !important; }
      #${OVERLAY} a, #${OVERLAY} a * { color: #1d4ed8 !important; text-decoration: underline !important; }
      #${OVERLAY} button { font-size: 16px; min-height: 44px; padding: 4px 16px; cursor: pointer; }
      #a11y-ruler { position: fixed !important; left: 0 !important; right: 0 !important; height: 2.4em !important;
        z-index: 2147483647 !important; pointer-events: none !important; background: rgba(255, 220, 0, .22) !important;
        border-top: 2px solid #b58900 !important; border-bottom: 2px solid #b58900 !important; top: -100px; }
      .a11y-skip { position: absolute; left: -10000px; }
      .a11y-skip:focus { left: 8px; top: 8px; z-index: 2147483647; background: #fff; color: #000; padding: 8px; }`);
    return css.join('\n');
  }

  // ---------- pomocnicze ----------

  function mainContent() {
    const marked = document.querySelector('article, main, [role="main"]');
    if (marked && marked.innerText.trim().length > 200) return marked;
    let best = document.body;
    let score = 0;
    for (const element of document.querySelectorAll('div, section')) {
      const length = [...element.children]
        .filter((child) => child.tagName === 'P')
        .reduce((sum, child) => sum + child.innerText.length, 0);
      if (length > score) { score = length; best = element; }
    }
    return best;
  }

  function add(parent, tag, text) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    parent.append(element);
    return element;
  }

  // ---------- nakładka: tryb czytania i wyniki AI ----------

  let restore = null; // cofa to, co zrobiło otwarcie nakładki

  function closeOverlay() {
    document.getElementById(OVERLAY)?.remove();
    restore?.();
    restore = null;
  }

  function openOverlay(title) {
    closeOverlay();
    const overlay = document.createElement('div');
    overlay.id = OVERLAY;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);
    overlay.tabIndex = -1;
    const column = add(overlay, 'div');
    const close = add(column, 'button', tr('close'));
    close.addEventListener('click', closeOverlay);
    overlay.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeOverlay(); });
    add(column, 'h1', title);
    // Reszta strony nie może przejmować fokusu spod nakładki.
    const previous = document.activeElement;
    const behind = [...document.body.children].filter((element) => !element.inert);
    for (const element of behind) element.inert = true;
    restore = () => {
      for (const element of behind) element.inert = false;
      previous?.focus?.();
    };
    document.body.append(overlay);
    overlay.focus();
    return column;
  }

  const KEEP = new Set(['H2', 'H3', 'H4', 'H5', 'H6', 'P', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE',
    'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'A', 'IMG', 'FIGURE', 'FIGCAPTION', 'STRONG', 'EM', 'B', 'I', 'BR']);
  const SKIP = new Set(['NAV', 'ASIDE', 'FOOTER', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'FORM', 'IFRAME', 'BUTTON',
    'SVG', 'INPUT', 'SELECT', 'TEXTAREA', 'TEMPLATE', 'H1']);

  // Menu zwinięte, teksty tylko dla czytników i inne rzeczy, których nie widać na stronie.
  function isHidden(element) {
    const style = getComputedStyle(element);
    if (style.display === 'contents') return false;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return true;
    if (style.position !== 'absolute' && style.position !== 'fixed') return false;
    const box = element.getBoundingClientRect();
    return box.width <= 1 || box.height <= 1 || box.right <= 0 || box.bottom + scrollY <= 0;
  }

  // Budujemy czystą kopię od zera: żadnych atrybutów strony poza href, src i alt.
  function copyContent(from, to) {
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) { to.append(node.textContent); continue; }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const tag = node.tagName.toUpperCase();
      if (SKIP.has(tag) || node.id === OVERLAY || node.getAttribute('aria-hidden') === 'true') continue;
      if (node.getAttribute('role') === 'navigation' || isHidden(node)) continue;
      if (!KEEP.has(tag)) { copyContent(node, to); continue; }
      const copy = add(to, tag.toLowerCase());
      if (tag === 'A' && /^(https?|mailto):/i.test(node.href)) copy.href = node.href;
      if (tag === 'IMG') { copy.src = node.currentSrc || node.src; copy.alt = node.alt; }
      copyContent(node, copy);
    }
  }

  function openReader() {
    const source = mainContent();
    const heading = document.querySelector('h1')?.innerText.trim() || document.title;
    const holder = document.createElement('div');
    copyContent(source, holder);
    openOverlay(heading || tr('readerTitle')).append(...holder.childNodes);
  }

  // Tekst z AI wstawiamy wyłącznie jako textContent.
  function showText(title, text) {
    const column = openOverlay(title);
    column.parentElement.dataset.lang = lang; // czytanie na głos wybierze właściwy głos
    add(column, 'p', tr('aiNote'));
    let list = null;
    for (const line of String(text).split(/\n+/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const bullet = trimmed.match(/^[-*•]\s+(.*)/);
      if (bullet) {
        list = list || add(column, 'ul');
        add(list, 'li', bullet[1]);
      } else {
        list = null;
        add(column, 'p', trimmed.replace(/^#+\s*/, ''));
      }
    }
  }

  // ---------- poszczególne przeróbki ----------

  // Macierze (na liniowym RGB) dobrane na modelu widzenia: mają rozdzielać zlewające się
  // kolory, nie zmieniać bieli i szarości i zostawiać linki oraz błędy rozpoznawalne.
  // Sprawdzenie: node test/kolory.js
  const CORRECTION = {
    protanopia: [[1.4662, -0.4713, 0.0052], [-0.0262, 1.0269, -0.0007], [-1.113, 1.1214, 0.9916]],
    deuteranopia: [[0.3048, 0.7417, -0.0465], [0.1151, 0.8728, 0.0122], [0.9073, -0.9238, 1.0166]],
    tritanopia: [[0.9972, -0.8892, 0.892], [0.0009, 1.2474, -0.2483], [-0.0008, 0.1673, 0.8335]],
  };

  // Siła 0 to brak zmian, 1 to pełna korekcja.
  function correctionMatrix(type, strength = 1) {
    return CORRECTION[type].map((row, r) => row.map((value, c) => {
      const same = r === c ? 1 : 0;
      return Number((same + strength * (value - same)).toFixed(6));
    }));
  }

  function colorFilter(type, strength) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.position = 'absolute';
    const filter = svg.appendChild(document.createElementNS(ns, 'filter'));
    filter.id = 'a11y-color';
    const matrix = filter.appendChild(document.createElementNS(ns, 'feColorMatrix'));
    matrix.setAttribute('type', 'matrix');
    const rows = correctionMatrix(type, strength).map((row) => `${row.join(' ')} 0 0`);
    matrix.setAttribute('values', `${rows.join(' ')} 0 0 0 1 0`);
    document.body.append(svg);
    const previous = document.documentElement.style.filter;
    document.documentElement.style.filter = 'url(#a11y-color)';
    undo.push(() => { svg.remove(); document.documentElement.style.filter = previous; });
  }

  // Ikony z maską mają kolor tła jako kolor ikony: na czarnym tle muszą być białe.
  function showIcons() {
    for (const element of document.body.querySelectorAll('*')) {
      const mask = getComputedStyle(element).maskImage;
      if (!mask || mask === 'none') continue;
      const previous = element.style.cssText;
      element.style.setProperty('background-color', '#fff', 'important');
      undo.push(() => { element.style.cssText = previous; });
    }
  }

  function ruler() {
    const bar = add(document.body, 'div');
    bar.id = 'a11y-ruler';
    bar.setAttribute('aria-hidden', 'true');
    const move = (event) => { bar.style.top = `${event.clientY - 20}px`; };
    document.addEventListener('mousemove', move, true);
    undo.push(() => { document.removeEventListener('mousemove', move, true); bar.remove(); });
  }

  function freezeGif(image) {
    if (!image.complete || !image.naturalWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    canvas.getContext('2d').drawImage(image, 0, 0);
    canvas.style.width = `${image.width}px`;
    canvas.style.height = `${image.height}px`;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', image.alt || tr('frozen'));
    const display = image.style.display;
    image.style.display = 'none';
    image.after(canvas);
    undo.push(() => { canvas.remove(); image.style.display = display; });
  }

  function stopMotion() {
    for (const media of document.querySelectorAll('video, audio')) media.pause();
    for (const svg of document.querySelectorAll('svg')) svg.pauseAnimations?.();
    for (const image of document.images) {
      if (/\.gif(\?|#|$)|^data:image\/gif/i.test(image.currentSrc || image.src)) freezeGif(image);
    }
    const block = (event) => { if (!navigator.userActivation.isActive) event.target.pause(); };
    document.addEventListener('play', block, true);
    undo.push(() => {
      document.removeEventListener('play', block, true);
      for (const svg of document.querySelectorAll('svg')) svg.unpauseAnimations?.();
    });
  }

  const fileName = (url) => {
    try {
      const name = new URL(url, location.href).pathname.split('/').filter(Boolean).pop() || '';
      return decodeURIComponent(name).replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').slice(0, 60);
    } catch {
      return '';
    }
  };

  function hasName(element) {
    return Boolean(element.innerText?.trim() || element.value
      || element.getAttribute('aria-label') || element.getAttribute('aria-labelledby')
      || element.querySelector('img[alt]:not([alt=""]), svg title'));
  }

  function setTemporary(element, name, value) {
    const previous = element.getAttribute(name);
    element.setAttribute(name, value);
    undo.push(() => (previous === null ? element.removeAttribute(name) : element.setAttribute(name, previous)));
  }

  function fixLabels() {
    const count = { images: 0, controls: 0, fields: 0 };

    for (const field of document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea')) {
      if (field.labels?.length || field.getAttribute('aria-label') || field.getAttribute('aria-labelledby')) continue;
      setTemporary(field, 'aria-label', field.placeholder || field.title || field.name || field.type || tr('formField'));
      count.fields += 1;
    }

    for (const control of document.querySelectorAll('a[href], button, [role="button"]')) {
      if (hasName(control)) continue;
      const image = control.querySelector('img');
      const guess = control.title || image?.title || (control.href ? fileName(control.href) || new URL(control.href).hostname : '');
      setTemporary(control, 'aria-label', guess || tr('buttonNoDesc'));
      count.controls += 1;
    }

    for (const image of document.querySelectorAll('img:not([alt])')) {
      const decorative = image.width > 0 && image.width < 32 && !image.closest('a, button');
      const guess = image.title || image.closest('figure')?.querySelector('figcaption')?.innerText.trim();
      setTemporary(image, 'alt', decorative ? '' : guess || tr('imageNoDesc'));
      if (!decorative && !guess) setTemporary(image, 'data-a11y-nodesc', '1');
      count.images += 1;
    }

    for (const element of document.querySelectorAll('[tabindex]')) {
      if (element.tabIndex > 0) setTemporary(element, 'tabindex', '0');
    }

    const target = mainContent();
    if (target !== document.body) {
      if (!target.id) setTemporary(target, 'id', 'a11y-content');
      if (!target.hasAttribute('tabindex')) setTemporary(target, 'tabindex', '-1');
      const skip = document.createElement('a');
      skip.className = 'a11y-skip';
      skip.href = `#${target.id}`;
      skip.textContent = tr('skipLink');
      skip.addEventListener('click', (event) => { event.preventDefault(); target.focus(); });
      document.body.prepend(skip);
      undo.push(() => skip.remove());
    }

    return tr('labelsReport', count);
  }

  // ---------- wywoływane z procesu głównego ----------

  function reset() {
    for (const step of undo.reverse()) step();
    undo = [];
    closeOverlay();
  }

  function applyDom(s) {
    reset();
    lang = s.lang || 'pl';
    if (!document.body) return '';
    let report = '';
    if (s.labels) report = fixLabels();
    if (s.contrast) showIcons();
    if (s.noMotion) stopMotion();
    if (s.colorVision !== 'none') colorFilter(s.colorVision, s.colorStrength);
    if (s.ruler) ruler();
    if (s.reader) openReader();
    return report;
  }

  function getText() {
    const full = (document.body ? mainContent().innerText : '').trim();
    return { text: full.slice(0, TEXT_LIMIT), truncated: full.length > TEXT_LIMIT };
  }

  function speak() {
    speechSynthesis.cancel();
    const selected = String(getSelection()).trim();
    const overlay = document.getElementById(OVERLAY);
    const text = selected || (overlay ? overlay.firstChild.innerText : getText().text);
    if (!text) return tr('nothingToRead');
    // Długie wypowiedzi Chromium potrafi urwać, więc czytamy po zdaniach.
    const parts = text.match(/[^.!?\n]{1,220}([.!?\n]+|$|(?=\s))/g) || [text];
    for (const part of parts) {
      if (!part.trim()) continue;
      const utterance = new SpeechSynthesisUtterance(part.trim());
      utterance.lang = (!selected && overlay?.dataset.lang) || document.documentElement.lang || (lang === 'en' ? 'en-US' : 'pl-PL');
      speechSynthesis.speak(utterance);
    }
    return tr(selected ? 'readingSelection' : 'readingPage');
  }

  function stop() {
    speechSynthesis.cancel();
  }

  function collectImages(limit) {
    const found = [];
    for (const image of document.images) {
      if (found.length >= limit) break;
      if (image.closest(`#${OVERLAY}`)) continue;
      const needs = !image.hasAttribute('alt') || image.dataset.a11yNodesc
        || /^(image|img|photo|zdjęcie|obrazek)$/i.test(image.alt.trim());
      const src = image.currentSrc || image.src;
      if (!needs || image.naturalWidth < 64 || image.naturalHeight < 64 || !/^(https?:|data:image\/)/i.test(src)) continue;
      image.dataset.a11yId = String(found.length);
      found.push({ id: image.dataset.a11yId, src });
    }
    return found;
  }

  function setAlt(id, text) {
    const image = document.querySelector(`img[data-a11y-id="${CSS.escape(id)}"]`);
    if (!image) return;
    image.alt = text;
    image.title = tr('aiDescription', { text });
    delete image.dataset.a11yNodesc;
  }

  const api = { buildCss, correctionMatrix, applyDom, getText, showText, speak, stop, collectImages, setAlt };
  root.A11Y = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
