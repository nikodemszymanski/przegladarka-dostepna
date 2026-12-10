// Test całej aplikacji: klika interfejs i sprawdza, co zmieniło się na stronie.
// Uruchomienie: runtime\electron.exe test\app-smoke.js
const { app, BrowserWindow, Menu } = require('electron');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

const out = process.env.SMOKE_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'a11y-smoke-'));
app.setPath('userData', path.join(out, 'profil'));

// Udawane API: prawdziwy SDK, ale żadne dane nie wychodzą z komputera.
const requests = [];
const compatible = [];
let fakeUrl = '';
let rejectKey = false;
const fakeApi = http.createServer((req, res) => {
  let body = '';
  req.on('data', (part) => { body += part; });
  req.on('end', () => {
    // Dostawcy zgodni z OpenAI
    if (req.url.startsWith('/v1/models') && req.method === 'GET') {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ data: [{ id: 'model-b' }, { id: 'models/model-a' }] }));
    }
    if (req.url === '/v1/chat/completions') {
      compatible.push({ headers: req.headers, body: JSON.parse(body) });
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '<think>x</think>- Inny model' } }] }));
    }
    requests.push({ headers: req.headers, body: JSON.parse(body) });
    if (rejectKey) {
      res.writeHead(401, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'bad key' } }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (type, data) => res.write(`event: ${type}
data: ${JSON.stringify({ type, ...data })}

`);
    send('message_start', { message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    send('content_block_delta', { index: 0, delta: { type: 'text_delta', text: '- Odpowiedź testowa <img src=x>' } });
    send('content_block_stop', { index: 0 });
    send('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } });
    send('message_stop', {});
    res.end();
  });
});
fakeApi.listen(0, '127.0.0.1', () => {
  fakeUrl = `http://127.0.0.1:${fakeApi.address().port}`;
  process.env.ANTHROPIC_BASE_URL = fakeUrl;
});
process.env.ANTHROPIC_API_KEY = 'klucz-testowy';

// Polski na start niezależnie od języka systemu, a okno testowe nie reaguje na mysz,
// żeby przypadkowe kliknięcie nie zmieniło wyniku.
fs.mkdirSync(path.join(out, 'profil'), { recursive: true });
fs.writeFileSync(path.join(out, 'profil', 'ustawienia.json'), JSON.stringify({ lang: 'pl' }));
app.on('browser-window-created', (_event, window) => setImmediate(() => {
  window.setIgnoreMouseEvents(true);
  window.setFocusable(false);
}));

require('../main.js');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: Boolean(ok), detail });

async function main() {
  await app.whenReady();
  await sleep(2500);
  const win = BrowserWindow.getAllWindows()[0];
  const ui = win.webContents;
  const page = () => win.contentView.children.find((view) => view.getVisible()).webContents;
  const inUi = (code) => ui.executeJavaScript(code, true);
  const inPage = (code) => page().executeJavaScript(code, true);
  const click = async (selector) => { await inUi(`document.querySelector('${selector}').click()`); await sleep(900); };
  const shot = async (name, wc) => fs.writeFileSync(path.join(out, `${name}.png`), (await wc.capturePage()).toPNG());
  const style = (selector, property) => inPage(`getComputedStyle(document.querySelector('${selector}')).${property}`);
  const change = async (selector, value) => {
    await inUi(`(() => { const field = document.querySelector('${selector}'); field.value = ${JSON.stringify(value)}; field.dispatchEvent(new Event('change')); })()`);
    await sleep(700);
  };

  const url = pathToFileURL(path.join(__dirname, 'strona-testowa.html')).href;
  await inUi(`window.browser.command('navigate', ${JSON.stringify(url)})`);
  await sleep(1500);
  check('strona otwarta', (await inPage('document.title')).startsWith('Strona testowa'));

  // Ikona z maską i tekst ukryty tylko dla czytników, jak na prawdziwych stronach.
  await inPage(`(() => {
    const article = document.querySelector('article');
    const icon = article.appendChild(document.createElement('span'));
    icon.id = 'icon';
    icon.style.cssText = 'display:inline-block;width:20px;height:20px;background-color:#222;mask-image:linear-gradient(#000,#000)';
    const hidden = article.appendChild(document.createElement('div'));
    hidden.textContent = 'UKRYTE';
    hidden.style.cssText = 'position:absolute;left:-9999px';
  })()`);

  await click('[data-profile="wzrok"]');
  check('ikona widoczna w kontraście', (await style('#icon', 'backgroundColor')) === 'rgb(255, 255, 255)', await style('#icon', 'backgroundColor'));
  check('kontrast', (await style('body', 'backgroundColor')) === 'rgb(0, 0, 0)', await style('body', 'backgroundColor'));
  check('powiększenie', Math.abs(page().getZoomFactor() - 1.5) < 0.01, String(page().getZoomFactor()));
  await shot('strona-wzrok', page());
  await shot('interfejs', ui);

  await click('[data-profile="daltonizm"]');
  check('kontrast cofnięty', (await style('body', 'backgroundColor')) !== 'rgb(0, 0, 0)');
  check('ikona przywrócona', (await style('#icon', 'backgroundColor')) === 'rgb(34, 34, 34)');
  check('filtr barw', (await inPage('document.documentElement.style.filter')).includes('a11y-color'));
  const filterValues = () => inPage("document.querySelector('#a11y-color feColorMatrix')?.getAttribute('values')");
  const full = await filterValues();
  await change('#colorStrength', '0.5');
  const half = await filterValues();
  check('suwak siły korekcji', full !== half && half.startsWith('0.6524 ')
    && (await inUi("document.querySelector('#strengthValue').textContent")) === '50%', half);

  await click('[data-profile="dysleksja"]');
  check('krój dla dysleksji', (await style('article p', 'fontFamily')).startsWith('Verdana'));
  check('linijka', await inPage("Boolean(document.getElementById('a11y-ruler'))"));
  check('filtr usunięty', (await inPage('document.documentElement.style.filter')) === '');

  await click('[data-profile="motoryka"]');
  check('duże pola', (await style('#field', 'minHeight')) === '44px');

  await click('[data-profile="czytnik"]');
  const labels = await inPage(`[document.getElementById('nodesc').alt,
    document.getElementById('emptylink').getAttribute('aria-label'),
    document.getElementById('emptybutton').getAttribute('aria-label'),
    document.getElementById('field').getAttribute('aria-label'),
    document.getElementById('field').tabIndex]`);
  check('opisy uzupełnione', labels[0] && labels[1] === 'kontakt z nami' && labels[2] === 'Szukaj' && labels[3] === 'Twój e-mail' && labels[4] === 0, JSON.stringify(labels));

  await click('[data-profile="skupienie"]');
  const reader = await inPage("document.getElementById('a11y-reader')?.innerText || ''");
  check('tryb czytania', reader.includes('Drugi akapit') && !reader.includes('Menu') && !reader.includes('Stopka'), reader.slice(0, 80));
  check('tryb czytania pomija ukryte', !reader.includes('UKRYTE'));
  check('opisy cofnięte', (await inPage("document.getElementById('nodesc').hasAttribute('alt')")) === false);
  await shot('strona-czytanie', page());

  await click('[data-command="reset"]');
  check('reset', (await inPage("!document.getElementById('a11y-reader') && !document.getElementById('a11y-ruler')"))
    && page().getZoomFactor() === 1);
  const after = [await style('body', 'backgroundColor'), await style('article p', 'fontFamily'), await style('#field', 'minHeight')];
  check('style cofnięte', after[0] !== 'rgb(0, 0, 0)' && !after[1].startsWith('Verdana') && after[2] !== '44px', JSON.stringify(after));

  await click('[data-command="speak"]');
  const spoken = await inUi("document.querySelector('#message').textContent");
  check('czytanie na głos startuje', spoken === 'Czytam stronę.', spoken);
  await click('[data-command="stop"]');

  const aiState = () => inUi("[document.querySelector('#aiBox').hidden, document.querySelector('[data-setting=ai]').checked, document.querySelector('#message').textContent].join('|')");
  check('AI domyślnie ukryte', await inUi("document.querySelector('#aiBox').hidden"), await aiState());
  await click('[data-setting="ai"]');
  const message = () => inUi("document.querySelector('#message').textContent");
  const ai = async (command) => {
    await click(`[data-command="${command}"]`);
    for (let i = 0; i < 40 && /AI pracuje|AI is working/.test(await message()); i += 1) await sleep(500);
    return message();
  };

  const noProvider = await ai('aiSummary');
  check('bez dostawcy nic nie jest wysyłane', noProvider === 'Najpierw wybierz dostawcę AI.' && !requests.length, noProvider);
  await inUi("(() => { const select = document.querySelector('#provider'); select.value = 'claude'; select.dispatchEvent(new Event('change')); })()");
  await sleep(700);

  const summary = await ai('aiSummary');
  const overlay = await inPage("document.getElementById('a11y-reader')?.innerHTML || ''");
  check('streszczenie AI', summary === 'Gotowe.' && overlay.includes('<li>Odpowiedź testowa'), `${summary} ${overlay.slice(0, 200)}`);
  check('odpowiedź AI nie staje się kodem HTML', overlay.includes('&lt;img'), overlay.slice(0, 200));
  const sent = requests[0];
  check('zapytanie do API', sent && sent.body.model === 'claude-opus-5-5' && sent.body.fallbacks === 'default'
    && sent.headers['anthropic-beta'].includes('server-side-fallback-2026-07-01'), JSON.stringify(sent?.headers));

  const images = await ai('aiImages');
  const alt = await inPage("document.getElementById('photo').alt");
  check('opis obrazka przez AI', alt.includes('Odpowiedź testowa'), `${images} / ${alt}`);

  rejectKey = true;
  const rejected = await ai('aiSimplify');
  check('zły klucz', rejected === 'Nieprawidłowy klucz API.', rejected);

  // Inny dostawca: własny adres zgodny z OpenAI.
  await change('#provider', 'custom');
  await change('#apiUrl', `${fakeUrl}/v1`);
  await inUi("document.querySelector('#key').value = 'inny-klucz'; document.querySelector('#keyForm').requestSubmit()");
  await sleep(700);
  await click('[data-command="aiListModels"]');
  const list = await inUi("[...document.querySelectorAll('#models option')].map((o) => o.value).join()");
  check('lista modeli', list === 'model-a,model-b', `${list} / ${await message()}`);
  await change('#model', 'model-a');

  const other = await ai('aiSummary');
  const otherOverlay = await inPage("document.getElementById('a11y-reader')?.innerHTML || ''");
  check('streszczenie z innego modelu', otherOverlay.includes('<li>Inny model') && !otherOverlay.includes('think'), `${other} ${otherOverlay.slice(0, 200)}`);
  await inPage("document.getElementById('photo').alt = ''; document.getElementById('photo').removeAttribute('alt')");
  const otherImages = await ai('aiImages');
  const last = compatible.at(-1);
  check('obrazek do innego modelu', last?.body.messages[1].content[1]?.image_url.url.startsWith('data:image/png;base64,'), otherImages);
  check('tylko właściwy klucz', compatible.every((r) => r.headers.authorization === 'Bearer inny-klucz' && !r.headers['x-api-key']), JSON.stringify(last?.headers));

  await click('[data-profile="dysleksja"]');
  check('profil nie kasuje dostawcy', (await inUi("document.querySelector('#provider').value + '|' + document.querySelector('#model').value")) === 'custom|model-a');
  await click('[data-command="reset"]');
  await change('#provider', 'openai');
  check('klucz nie przechodzi do innego dostawcy', (await inUi("document.querySelector('#keyState').textContent")) === '');

  // Wersja angielska i powrót do polskiej.
  await change('#language', 'en');
  const english = await inUi("[document.title, document.querySelector('#panel h2').textContent, document.querySelector('[data-profile=wzrok]').textContent, document.querySelector('#provider option').textContent, document.documentElement.lang].join('|')");
  check('interfejs po angielsku', english === 'Accessible Browser|Ready-made profiles|Low vision|— choose —|en', english);
  await shot('interfejs-en', ui);
  await click('[data-command="speak"]');
  check('komunikat ze strony po angielsku', (await message()) === 'Reading the page.', await message());
  await click('[data-command="stop"]');
  await change('#provider', 'claude');
  rejectKey = false;
  await ai('aiSummary');
  const englishOverlay = await inPage("document.getElementById('a11y-reader')?.innerText || ''");
  check('streszczenie po angielsku', englishOverlay.includes('Summary (AI)') && englishOverlay.includes('Close (Esc)')
    && requests.at(-1).body.system.includes('Answer in English'), englishOverlay.slice(0, 200));
  await click('[data-command="newTab"]');
  const startPage = await inPage('document.body.innerText');
  check('strona startowa po angielsku', startPage.includes('Accessible Browser') && startPage.includes('Address bar'), startPage);
  await change('#language', 'pl');
  const polish = await inPage('document.body.innerText');
  check('powrót do polskiego', polish.includes('Przeglądarka dostępna'), polish);
  await click('.tab.active button:last-child');

  // WCAG 2.0 AA: interfejs.
  await click('[data-command="reset"]');
  const pageTop = () => win.contentView.children.find((view) => view.getVisible()).getBounds().y;
  await change('#zoom', '2');
  const scale = ui.getZoomFactor();
  check('interfejs powiększa się', scale > 1.5 && pageTop() === Math.round(96 * scale), `${scale} ${pageTop()}`);
  await shot('interfejs-200', ui);
  await change('#zoom', '1');
  check('interfejs wraca do 100%', ui.getZoomFactor() === 1 && pageTop() === 96);

  const roles = await inUi("[document.querySelectorAll('[role=tab], [role=tablist]').length, document.querySelectorAll('#tabs [aria-current=page]').length, document.querySelector('#zoom').getAttribute('aria-valuetext')].join('|')");
  check('karty i suwak opisane', roles === '0|1|100%', roles);

  const textColor = () => inPage("getComputedStyle(document.querySelector('#a11y-reader p')).color");
  await inPage("document.querySelector('article p').style.setProperty('color', 'rgb(255, 255, 255)')");
  await click('[data-setting="reader"]');
  check('tekst w trybie czytania czytelny', (await textColor()) === 'rgb(20, 23, 31)', await textColor());
  check('strona pod nakładką nieaktywna', await inPage("document.querySelector('article').inert"));
  await inPage("document.querySelector('#a11y-reader button').click()");
  check('po zamknięciu strona aktywna', await inPage("!document.getElementById('a11y-reader') && !document.querySelector('article').inert"));
  await click('[data-setting="reader"]');

  // F6 wymaga okna, które może dostać fokus.
  win.setFocusable(true);
  win.focus();
  ui.focus();
  await sleep(500);
  const f6 = Menu.getApplicationMenu().items[0].submenu.items.find((entry) => entry.accelerator === 'F6');
  f6.click();
  await sleep(500);
  const toPage = page().isFocused();
  f6.click();
  await sleep(500);
  const toBar = await inUi("document.activeElement.id");
  check('F6 przełącza fokus', toPage && !page().isFocused() && toBar === 'address', `${toPage} ${page().isFocused()} ${toBar}`);

  await click('[data-command="newTab"]');
  check('druga karta', (await inUi("document.querySelectorAll('.tab').length")) === 2);
  await click('.tab.active button:last-child');
  check('zamknięcie karty', (await inUi("document.querySelectorAll('.tab').length")) === 1);
}

main()
  .catch((error) => check('wyjątek', false, error.stack))
  .finally(() => {
    for (const r of results) console.log(`${r.ok ? 'OK  ' : 'BŁĄD'} ${r.name}${r.ok ? '' : `: ${r.detail}`}`);
    console.log(`Zrzuty ekranu: ${out}`);
    app.exit(results.every((r) => r.ok) ? 0 : 1);
  });
