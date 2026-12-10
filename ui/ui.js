const $ = (selector) => document.querySelector(selector);
const send = (name, arg) => window.browser.command(name, arg);
let state = null;
let shownLang = '';
const tr = (key, vars) => window.I18N.t(state.settings.lang, key, vars);

function translate() {
  const { lang } = state.settings;
  if (lang === shownLang) return;
  shownLang = lang;
  document.documentElement.lang = lang;
  document.title = tr('appName');
  for (const element of document.querySelectorAll('[data-i18n]')) element.textContent = tr(element.dataset.i18n);
  for (const element of document.querySelectorAll('[data-i18n-label]')) element.setAttribute('aria-label', tr(element.dataset.i18nLabel));
  for (const element of document.querySelectorAll('[data-i18n-title]')) element.title = tr(element.dataset.i18nTitle);
  for (const element of document.querySelectorAll('[data-i18n-placeholder]')) element.placeholder = tr(element.dataset.i18nPlaceholder);
  $('#provider').replaceChildren(...state.providers.map(({ id, name }) => new Option(name, id)));
}

function renderTabs() {
  const focused = document.activeElement?.dataset.key;
  $('#tabs').replaceChildren(...state.tabs.map((tab) => {
    const selected = tab.id === state.activeId;
    const wrap = document.createElement('div');
    wrap.className = selected ? 'tab active' : 'tab';

    const title = document.createElement('button');
    title.className = 'title';
    if (selected) title.setAttribute('aria-current', 'page');
    title.dataset.key = `t${tab.id}`;
    title.textContent = (tab.loading ? '… ' : '') + tab.title;
    title.onclick = () => send('switchTab', tab.id);

    const close = document.createElement('button');
    close.textContent = '×';
    close.dataset.key = `c${tab.id}`;
    close.setAttribute('aria-label', tr('closeTab', { title: tab.title }));
    close.onclick = () => send('closeTab', tab.id);

    wrap.append(title, close);
    return wrap;
  }));
  if (focused) document.querySelector(`[data-key="${focused}"]`)?.focus();
}

function renderProvider() {
  const { settings, provider } = state;
  $('#provider').value = settings.aiProvider;

  $('#urlRow').hidden = !provider.custom;
  $('#modelRow').hidden = Boolean(provider.none);
  if (document.activeElement !== $('#apiUrl')) $('#apiUrl').value = settings.aiUrl;
  if (document.activeElement !== $('#model')) $('#model').value = settings.aiModels[settings.aiProvider] || '';
  $('#model').placeholder = provider.defaultModel || tr('modelPlaceholder');
  $('#models').replaceChildren(...state.models.map((model) => new Option(model, model)));
  $('#listModels').hidden = Boolean(provider.none || provider.models);
  $('#keyForm').hidden = Boolean(provider.none || provider.local);
  const to = provider.custom ? tr('privacyCustom') : provider.name || '';
  const shown = state.providers.find((item) => item.id === settings.aiProvider)?.name || to;
  if (provider.none) $('#privacy').textContent = tr('privacyNone');
  else $('#privacy').textContent = provider.local ? tr('privacyLocal') : tr('privacyCloud', { to: provider.custom ? to : shown });
}

window.browser.onState((next) => {
  state = next;
  const { settings } = state;
  translate();
  $('#language').value = settings.lang;
  renderTabs();

  const tab = state.tabs.find((item) => item.id === state.activeId);
  if (tab && document.activeElement !== $('#address')) $('#address').value = tab.url;
  $('#back').disabled = !tab?.canBack;
  $('#forward').disabled = !tab?.canForward;

  $('#panel').hidden = !settings.panelOpen;
  $('#panelButton').setAttribute('aria-expanded', String(settings.panelOpen));
  $('#message').textContent = state.message;

  $('#zoom').value = settings.zoom;
  $('#zoomValue').textContent = `${Math.round(settings.zoom * 100)}%`;
  $('#zoom').setAttribute('aria-valuetext', $('#zoomValue').textContent);
  $('#colorVision').value = settings.colorVision;
  $('#strengthRow').hidden = settings.colorVision === 'none';
  $('#colorStrength').value = settings.colorStrength;
  $('#strengthValue').textContent = `${Math.round(settings.colorStrength * 100)}%`;
  $('#colorStrength').setAttribute('aria-valuetext', $('#strengthValue').textContent);
  for (const box of document.querySelectorAll('[data-setting]')) box.checked = settings[box.dataset.setting];
  document.body.classList.toggle('contrast', settings.contrast);

  $('#aiBox').hidden = !settings.ai;
  for (const button of document.querySelectorAll('.ai')) button.setAttribute('aria-disabled', String(state.busy));
  $('#keyState').textContent = state.hasKey ? tr('keySaved') : '';
  renderProvider();
});

window.browser.onFocusAddress(() => $('#address').select());

for (const button of document.querySelectorAll('[data-command]')) {
  button.addEventListener('click', () => send(button.dataset.command));
}
for (const button of document.querySelectorAll('[data-profile]')) {
  button.addEventListener('click', () => send('profile', button.dataset.profile));
}
for (const box of document.querySelectorAll('[data-setting]')) {
  box.addEventListener('change', () => send('settings', { [box.dataset.setting]: box.checked }));
}

$('#zoom').addEventListener('change', (event) => send('settings', { zoom: Number(event.target.value) }));
$('#colorVision').addEventListener('change', (event) => send('settings', { colorVision: event.target.value }));
$('#colorStrength').addEventListener('change', (event) => send('settings', { colorStrength: Number(event.target.value) }));
$('#panelButton').addEventListener('click', () => send('settings', { panelOpen: !state.settings.panelOpen }));

$('#language').addEventListener('change', (event) => send('settings', { lang: event.target.value }));
$('#provider').addEventListener('change', (event) => send('settings', { aiProvider: event.target.value }));
$('#apiUrl').addEventListener('change', (event) => send('settings', { aiUrl: event.target.value.trim() }));
$('#model').addEventListener('change', (event) => send('aiModel', event.target.value));

$('#addressForm').addEventListener('submit', (event) => {
  event.preventDefault();
  $('#address').blur();
  send('navigate', $('#address').value);
});

$('#keyForm').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!$('#key').value.trim()) return;
  send('saveKey', $('#key').value);
  $('#key').value = '';
});
$('#removeKey').addEventListener('click', () => send('saveKey', ''));

send('getState');
