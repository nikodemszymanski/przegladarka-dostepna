// Proces główny: okno, karty, ustawienia i polecenia z interfejsu.
const { app, BrowserWindow, WebContentsView, ipcMain, Menu, session, safeStorage } = require('electron');
const fs = require('fs');
const { createHash } = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');
const pages = require('./lib/apply');
const { LANGS, t, fail } = require('./lib/i18n');
const { createAI, listModels } = require('./lib/ai');
const { PROVIDERS, keyId } = require('./lib/providers');
const { DEFAULTS, PROFILES, KEEP } = require('./lib/profiles');

const TOP = 96; // wysokość paska kart i adresu (musi zgadzać się z ui/ui.css)
const PANEL = 320; // szerokość panelu dostępności
const PARTITION = 'persist:web';
const START_URL = pathToFileURL(path.join(__dirname, 'ui', 'start.html')).href;

let win;
let nextId = 1;
let activeId = null;
let settings = { ...DEFAULTS };
let message = '';
let busy = false;
let modelList = []; // modele pobrane od bieżącego dostawcy
const tabs = new Map(); // id -> WebContentsView

const userFile = (name) => path.join(app.getPath('userData'), name);
const tr = (key, vars) => t(settings.lang, key, vars);
const errorText = (error) => (error.key ? tr(error.key, error.vars) : error.message);
const startUrl = () => `${START_URL}?lang=${settings.lang}`;
const isStart = (url) => url.startsWith(START_URL);

function loadSettings() {
  try {
    settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(userFile('ustawienia.json'), 'utf8')) };
    if (!Object.hasOwn(PROVIDERS, settings.aiProvider)) settings.aiProvider = 'none';
  } catch { /* pierwsze uruchomienie */ }
  if (!LANGS.includes(settings.lang)) settings.lang = app.getLocale().toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

function saveSettings() {
  fs.writeFileSync(userFile('ustawienia.json'), JSON.stringify(settings, null, 2));
}

// Klucze API: szyfrowane przez system (DPAPI) i nigdy nie wracają do interfejsu.
function keyFile() {
  const id = keyId(settings.aiProvider, settings.aiUrl);
  if (id === 'claude') return userFile('klucz.bin');
  return userFile(`klucz-${createHash('sha256').update(id).digest('hex').slice(0, 16)}.bin`);
}

function readKey() {
  try {
    return safeStorage.decryptString(fs.readFileSync(keyFile()));
  } catch {
    return '';
  }
}

function writeKey(key) {
  if (!key) return fs.rmSync(keyFile(), { force: true });
  if (!safeStorage.isEncryptionAvailable()) throw fail('noEncrypt');
  fs.writeFileSync(keyFile(), safeStorage.encryptString(key));
}

function hasKey() {
  try {
    return fs.existsSync(keyFile());
  } catch {
    return false; // własny adres jeszcze niewpisany
  }
}

const aiOptions = () => ({
  provider: settings.aiProvider,
  model: settings.aiModels[settings.aiProvider],
  url: settings.aiUrl,
  lang: settings.lang,
  apiKey: readKey(),
});

const active = () => tabs.get(activeId)?.webContents;

function sendState() {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('state', {
    tabs: [...tabs].map(([id, view]) => {
      const wc = view.webContents;
      const url = wc.getURL();
      return {
        id,
        title: wc.getTitle() || tr('newTab'),
        url: isStart(url) ? '' : url,
        loading: wc.isLoading(),
        canBack: wc.navigationHistory.canGoBack(),
        canForward: wc.navigationHistory.canGoForward(),
      };
    }),
    activeId,
    settings,
    message,
    busy,
    hasKey: hasKey(),
    providers: Object.entries(PROVIDERS).map(([id, p]) => ({ id, name: p.nameKey ? tr(p.nameKey) : p.name })),
    provider: PROVIDERS[settings.aiProvider],
    models: PROVIDERS[settings.aiProvider].models || modelList,
  });
}

function say(text) {
  message = text;
  sendState();
}

// Interfejs rośnie razem z powiększeniem (do 200%), o ile panel zmieści się na pół okna.
function uiScale() {
  const [width] = win.getContentSize();
  return Math.max(1, Math.min(settings.zoom, 2, width / (PANEL * 2)));
}

function layout() {
  const [width, height] = win.getContentSize();
  const scale = uiScale();
  win.webContents.setZoomFactor(scale);
  const top = Math.round(TOP * scale);
  const panel = settings.panelOpen ? Math.round(PANEL * scale) : 0;
  for (const [id, view] of tabs) {
    view.setVisible(id === activeId);
    view.setBounds({ x: 0, y: top, width: Math.max(0, width - panel), height: Math.max(0, height - top) });
  }
}

async function applyTo(wc) {
  try {
    const report = await pages.apply(wc, settings);
    if (wc === active() && report) say(report);
  } catch (error) {
    // Strony wbudowane Chromium i zamykane karty mogą odrzucić skrypt.
    console.warn('Nie udało się dostosować strony:', error.message);
  }
}

function applyAll() {
  for (const view of tabs.values()) applyTo(view.webContents);
}

const isWebUrl = (url) => /^https?:\/\//i.test(url);

function createTab(url = startUrl()) {
  const view = new WebContentsView({
    webPreferences: {
      partition: PARTITION,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      autoplayPolicy: 'document-user-activation-required',
    },
  });
  view.setBackgroundColor('#ffffff');
  const id = nextId++;
  const wc = view.webContents;
  tabs.set(id, view);
  win.contentView.addChildView(view);

  for (const event of ['page-title-updated', 'did-start-loading', 'did-stop-loading', 'did-navigate-in-page']) {
    wc.on(event, sendState);
  }
  wc.on('did-navigate', () => say(''));
  wc.on('dom-ready', () => applyTo(wc));
  wc.on('did-fail-load', (_e, code, description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) say(tr('openFailed', { reason: description }));
  });
  wc.on('will-navigate', (event, target) => {
    if (!isWebUrl(target) && !target.startsWith('file:')) event.preventDefault();
  });
  wc.setWindowOpenHandler(({ url: target }) => {
    if (isWebUrl(target)) createTab(target);
    return { action: 'deny' };
  });

  switchTab(id);
  wc.loadURL(url).catch(() => { /* obsługuje did-fail-load */ });
  return id;
}

function switchTab(id) {
  if (!tabs.has(id)) return;
  if (active() && activeId !== id) pages.run(active(), 'A11Y.stop()').catch(() => {});
  activeId = id;
  message = '';
  layout();
  sendState();
}

function closeTab(id) {
  const view = tabs.get(id);
  if (!view) return;
  const order = [...tabs.keys()];
  const index = order.indexOf(id);
  tabs.delete(id);
  win.contentView.removeChildView(view);
  view.webContents.close();
  if (!tabs.size) return createTab();
  if (activeId === id) switchTab([...tabs.keys()][Math.max(0, index - 1)]);
  else sendState();
}

function toUrl(input) {
  const text = String(input).trim();
  if (!text) return startUrl();
  if (/^(https?|file):\/\//i.test(text)) return text;
  if (!/\s/.test(text) && /^(localhost(:\d+)?|[^/]+\.[a-z]{2,})(\/.*)?$/i.test(text)) return `https://${text}`;
  return `https://duckduckgo.com/?q=${encodeURIComponent(text)}`;
}

function updateSettings(patch) {
  if (patch.aiProvider && !Object.hasOwn(PROVIDERS, patch.aiProvider)) return;
  if (patch.lang && !LANGS.includes(patch.lang)) return;
  const newLang = Boolean(patch.lang) && patch.lang !== settings.lang;
  if (patch.aiProvider !== undefined || patch.aiUrl !== undefined) modelList = [];
  // Zmiana ustawień AI nie może przeładować przeróbek (zniknęłoby np. streszczenie).
  const pageChanged = newLang || Object.keys(patch).some((key) => !KEEP.includes(key));
  const zoom = Number(patch.zoom ?? settings.zoom);
  const strength = Number(patch.colorStrength ?? settings.colorStrength);
  settings = {
    ...settings,
    ...patch,
    zoom: Math.min(3, Math.max(0.8, zoom || 1)),
    colorStrength: Math.min(1, Math.max(0.2, strength || 1)),
  };
  saveSettings();
  layout();
  if (newLang) {
    message = '';
    buildMenu();
    for (const { webContents } of tabs.values()) {
      if (isStart(webContents.getURL())) webContents.loadURL(startUrl()).catch(() => {});
    }
  }
  if (pageChanged) applyAll();
  sendState();
}

async function withAI(task) {
  if (!settings.ai) return say(tr('aiOff'));
  if (PROVIDERS[settings.aiProvider].none) return say(tr('chooseProvider'));
  if (busy) return say(tr('aiBusy'));
  const wc = active();
  const url = wc.getURL();
  if (isStart(url)) return say(tr('openPageFirst'));
  busy = true;
  say(tr('aiWorking'));
  try {
    const loadImage = (src) => session.fromPartition(PARTITION).fetch(src, { credentials: 'omit' });
    const result = await task(createAI({ ...aiOptions(), loadImage }), wc, url);
    say(result);
  } catch (error) {
    say(errorText(error));
  } finally {
    busy = false;
    sendState();
  }
}

// Wynik pokazujemy tylko, jeśli karta nadal wyświetla tę samą stronę.
const stillThere = (wc, url) => !wc.isDestroyed() && wc.getURL() === url;

const textTask = (kind, titleKey) => withAI(async (ai, wc, url) => {
  const { text, truncated } = await pages.run(wc, 'A11Y.getText()');
  if (!text) return tr('noPageText');
  const answer = await ai[kind](text);
  if (!stillThere(wc, url)) return tr('pageChanged');
  const note = truncated ? tr('longPage') : '';
  await pages.run(wc, `A11Y.showText(${JSON.stringify(tr(titleKey))}, ${JSON.stringify(answer + note)})`);
  return `${tr('done')}${note}`;
});

const describeImages = () => withAI(async (ai, wc, url) => {
  const images = await pages.run(wc, 'A11Y.collectImages(8)');
  if (!images.length) return tr('noImages');
  let done = 0;
  let failure = '';
  for (const image of images) {
    try {
      const alt = await ai.describeImage(image.src);
      if (!stillThere(wc, url)) return tr('imagesAborted');
      await pages.run(wc, `A11Y.setAlt(${JSON.stringify(image.id)}, ${JSON.stringify(alt)})`);
      done += 1;
      say(tr('imagesProgress', { done, total: images.length }));
    } catch (error) {
      failure = errorText(error);
      if (error.fatal) break;
    }
  }
  return tr('imagesDone', { done, total: images.length }) + (failure ? tr('lastError', { error: failure }) : '');
});

const kept = () => Object.fromEntries(KEEP.map((key) => [key, settings[key]]));

const commands = {
  getState: () => sendState(),
  newTab: () => createTab(),
  closeTab: (id) => closeTab(id),
  switchTab: (id) => switchTab(id),
  navigate: (input) => {
    active().loadURL(toUrl(input)).catch(() => {});
    active().focus(); // po wpisaniu adresu klawiatura trafia na stronę
  },
  back: () => active().navigationHistory.goBack(),
  forward: () => active().navigationHistory.goForward(),
  reload: () => active().reload(),
  settings: (patch) => updateSettings(patch || {}),
  profile: (name) => {
    if (!Object.hasOwn(PROFILES, name)) return;
    updateSettings({ ...DEFAULTS, ...kept(), ...PROFILES[name] });
  },
  reset: () => updateSettings({ ...DEFAULTS, ...kept() }),
  aiModel: (model) => {
    const aiModels = { ...settings.aiModels, [settings.aiProvider]: String(model || '').trim().slice(0, 200) };
    updateSettings({ aiModels });
  },
  aiListModels: async () => {
    say(tr('loadingModels'));
    const { aiProvider } = settings;
    const list = await listModels(aiOptions());
    if (aiProvider !== settings.aiProvider) return;
    modelList = list;
    say(list.length ? tr('modelsListed', { count: list.length }) : tr('noModels'));
  },
  speak: () => pages.run(active(), 'A11Y.speak()', true).then(say),
  stop: () => pages.run(active(), 'A11Y.stop()'),
  aiSimplify: () => textTask('simplify', 'simpleTitle'),
  aiSummary: () => textTask('summarize', 'summaryTitle'),
  aiImages: () => describeImages(),
  saveKey: (key) => {
    writeKey(String(key || '').trim());
    say(tr(key ? 'keyStored' : 'keyRemoved'));
  },
};

function switchFocus() {
  const page = active();
  if (page.isFocused()) {
    win.webContents.focus();
    win.webContents.send('focus-address');
  } else {
    page.focus();
  }
}

function buildMenu() {
  const item = (label, accelerator, click) => ({ label, accelerator, click });
  const zoomBy = (delta) => updateSettings({ zoom: Math.round((settings.zoom + delta) * 100) / 100 });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {
      label: tr('menuApp'),
      submenu: [
        item(tr('newTab'), 'CmdOrCtrl+T', () => createTab()),
        item(tr('menuClose'), 'CmdOrCtrl+W', () => closeTab(activeId)),
        item(tr('menuAddress'), 'CmdOrCtrl+L', () => { win.webContents.focus(); win.webContents.send('focus-address'); }),
        item(tr('reload'), 'CmdOrCtrl+R', () => commands.reload()),
        item(tr('back'), 'Alt+Left', () => commands.back()),
        item(tr('forward'), 'Alt+Right', () => commands.forward()),
        item(tr('menuSwitchFocus'), 'F6', switchFocus),
        item(tr('a11yPanel'), 'CmdOrCtrl+Shift+A', () => updateSettings({ panelOpen: !settings.panelOpen })),
        item(tr('menuRead'), 'CmdOrCtrl+Shift+S', () => commands.speak()),
        item(tr('menuStop'), 'CmdOrCtrl+Shift+X', () => commands.stop()),
        item(tr('menuZoomIn'), 'CmdOrCtrl+=', () => zoomBy(0.1)),
        item(tr('menuZoomOut'), 'CmdOrCtrl+-', () => zoomBy(-0.1)),
        item(tr('menuZoomReset'), 'CmdOrCtrl+0', () => updateSettings({ zoom: 1 })),
        { role: 'quit', label: tr('menuQuit') },
      ],
    },
    { role: 'editMenu', label: tr('menuEdit') },
  ]));
}

app.whenReady().then(() => {
  loadSettings();
  const web = session.fromPartition(PARTITION);
  web.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'fullscreen'));
  web.setPermissionCheckHandler((_wc, permission) => permission === 'fullscreen');

  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 500,
    title: tr('appName'),
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true },
  });
  buildMenu();

  ipcMain.handle('command', async (event, name, arg) => {
    if (event.sender !== win.webContents || !Object.hasOwn(commands, name)) return;
    try {
      await commands[name](arg);
    } catch (error) {
      say(errorText(error));
    }
  });

  win.on('resize', layout);
  win.on('closed', () => { win = null; tabs.clear(); });
  win.webContents.once('did-finish-load', () => createTab());
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
});

app.on('window-all-closed', () => app.quit());
