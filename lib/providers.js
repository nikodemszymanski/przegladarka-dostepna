// Dostawcy AI. Poza Claude wszyscy mówią tym samym protokołem (zgodnym z OpenAI).
// Nazw modeli innych firm nie wpisujemy na sztywno: listę pobiera się od dostawcy.
const { fail } = require('./i18n');

const PROVIDERS = {
  none: { nameKey: 'provNone', none: true },
  claude: {
    name: 'Claude (Anthropic)',
    defaultModel: 'claude-opus-5-5',
    models: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  },
  openai: { name: 'OpenAI', url: 'https://api.openai.com/v1' },
  gemini: { name: 'Google Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  openrouter: { nameKey: 'provOpenrouter', url: 'https://openrouter.ai/api/v1' },
  mistral: { name: 'Mistral', url: 'https://api.mistral.ai/v1' },
  ollama: { nameKey: 'provOllama', url: 'http://localhost:11434/v1', local: true },
  custom: { nameKey: 'provCustom', custom: true },
};

// Adres, pod który pójdzie klucz i treść strony. Bez szyfrowania tylko na tym komputerze.
function baseUrl(provider, customUrl) {
  const preset = PROVIDERS[provider];
  if (!preset.custom) return preset.url;
  let url;
  try {
    url = new URL(String(customUrl || '').trim());
  } catch {
    throw fail('urlMissing');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw fail('urlNotHttps');
  }
  return url.href.replace(/\/+$/, '');
}

// Każdy klucz jest przypisany do dostawcy, a własny także do serwera,
// żeby po zmianie adresu nie trafił gdzie indziej.
function keyId(provider, customUrl) {
  if (!PROVIDERS[provider].custom) return provider;
  return `custom:${new URL(baseUrl(provider, customUrl)).origin}`;
}

module.exports = { PROVIDERS, baseUrl, keyId };
