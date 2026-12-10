// Nakłada ustawienia na otwartą stronę.
// CSS wstrzykuje Chromium (omija to CSP strony). Nie używamy cssOrigin: 'user',
// bo takiego arkusza Electron nie potrafi potem usunąć. Skrypt działa w odizolowanym świecie, więc strona nie może go podmienić.
const fs = require('fs');
const A11Y = require('./adapt');

const SOURCE = ['./i18n', './adapt'].map((file) => fs.readFileSync(require.resolve(file), 'utf8')).join('\n;');
const WORLD = 999;

const cssKeys = new WeakMap();
const queues = new WeakMap();

function run(wc, expression, userGesture = false) {
  return wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code: `${SOURCE}\n;${expression}` }], userGesture);
}

async function applyNow(wc, settings) {
  if (wc.isDestroyed()) return '';
  wc.setZoomFactor(settings.zoom);
  const old = cssKeys.get(wc);
  if (old) await wc.removeInsertedCSS(old).catch(() => {});
  const css = A11Y.buildCss(settings);
  cssKeys.set(wc, css ? await wc.insertCSS(css) : null);
  return run(wc, `A11Y.applyDom(${JSON.stringify(settings)})`);
}

// Kolejka na kartę: dwa szybkie kliknięcia nie mogą się przeplatać.
function apply(wc, settings) {
  const next = (queues.get(wc) || Promise.resolve())
    .catch(() => {})
    .then(() => applyNow(wc, settings));
  queues.set(wc, next);
  return next;
}

module.exports = { apply, run };
