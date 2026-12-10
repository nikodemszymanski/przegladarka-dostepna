// Szybkie testy bez Electrona: node test/unit.js
const assert = require('assert');
const A11Y = require('../lib/adapt');
const { createAI } = require('../lib/ai');
const { STRINGS, t } = require('../lib/i18n');
const { baseUrl, keyId } = require('../lib/providers');
const { DEFAULTS, PROFILES } = require('../lib/profiles');
const colours = require('./kolory');

function fakeClient(reply, seen) {
  return {
    beta: {
      messages: {
        stream: (params) => {
          seen.push(params);
          return { finalMessage: async () => reply };
        },
      },
    },
  };
}

async function main() {
  // Każdy profil korzysta tylko ze znanych ustawień.
  for (const profile of Object.values(PROFILES)) {
    for (const key of Object.keys(profile)) assert.ok(key in DEFAULTS, key);
  }

  // Korekcja barw nie może zmieniać bieli ani czerni (suma wiersza = 1).
  for (const type of ['protanopia', 'deuteranopia', 'tritanopia']) {
    for (const row of A11Y.correctionMatrix(type)) {
      const sum = row.reduce((a, b) => a + b, 0);
      assert.ok(Math.abs(sum - 1) < 0.01, `${type}: ${sum}`);
    }
  }

  // Siła 0 niczego nie zmienia, a pełna korekcja częściej pomaga niż szkodzi.
  assert.deepStrictEqual(A11Y.correctionMatrix('tritanopia', 0), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  const sample = colours.pairs(1500, 2024);
  for (const type of colours.TYPES) {
    for (const model of Object.keys(colours.MODELS)) {
      const result = colours.measure(type, A11Y.correctionMatrix(type), sample, model);
      assert.ok(result.better > 75 && result.worse < 27 && result.textLoss < 0.6, `${type} ${model}: ${colours.row(result)}`);
    }
  }

  const seen = [];
  const ok = createAI({ client: fakeClient({ stop_reason: 'end_turn', content: [{ type: 'text', text: ' Opis ' }] }, seen) });
  assert.strictEqual(await ok.describeImage('data:image/png;base64,AAAA'), 'Opis');
  assert.strictEqual(seen[0].model, 'claude-opus-5-5');
  assert.strictEqual(seen[0].messages[0].content[0].source.media_type, 'image/png');
  await ok.describeImage('https://example.com/a.jpg');
  assert.strictEqual(seen[1].messages[0].content[0].source.type, 'url');
  await assert.rejects(ok.describeImage('data:image/svg+xml,<svg/>'), /format/);

  const refused = createAI({ client: fakeClient({ stop_reason: 'refusal', content: [] }, []) });
  await assert.rejects(refused.summarize('x'), /odmówił/);

  const cut = createAI({ client: fakeClient({ stop_reason: 'max_tokens', content: [{ type: 'text', text: 'abc' }] }, []) });
  assert.match(await cut.simplify('x'), /ucięta/);

  // Inni dostawcy.
  assert.throws(() => baseUrl('custom', 'http://example.com/v1'), /https/);
  assert.throws(() => baseUrl('custom', 'bzdura'), /adres/);
  assert.strictEqual(baseUrl('custom', 'http://localhost:1234/v1/'), 'http://localhost:1234/v1');
  assert.notStrictEqual(keyId('custom', 'https://a.example/v1'), keyId('custom', 'https://b.example/v1'));

  const calls = [];
  const answer = (status, body) => async (target, options) => {
    calls.push({ target, options });
    return new Response(JSON.stringify(body), { status });
  };
  const image = async () => new Response('x', { headers: { 'content-type': 'image/jpeg' } });
  const gemini = createAI({
    provider: 'gemini', apiKey: 'k', model: 'm', loadImage: image,
    fetchImpl: answer(200, { choices: [{ finish_reason: 'length', message: { content: 'Opis' } }] }),
  });
  assert.match(await gemini.describeImage('https://example.com/a.jpg'), /ucięta/);
  assert.ok(calls[0].target.startsWith('https://generativelanguage.googleapis.com/'));
  assert.strictEqual(calls[0].options.redirect, 'error');
  assert.match(JSON.parse(calls[0].options.body).messages[1].content[1].image_url.url, /^data:image\/jpeg;base64,/);

  const wrong = createAI({ provider: 'openai', apiKey: 'k', model: 'm', fetchImpl: answer(401, {}) });
  await assert.rejects(wrong.summarize('x'), (error) => error.fatal && /klucz/.test(error.message));
  await assert.rejects(createAI({ provider: 'ollama' }).summarize('x'), /Wybierz model/);

  const haiku = [];
  await createAI({ model: 'claude-haiku-5-5', client: fakeClient({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'a' }] }, haiku) }).summarize('x');
  assert.strictEqual(haiku[0].model, 'claude-haiku-5-5');
  assert.ok(!('fallbacks' in haiku[0]));

  // Oba języki mają te same teksty i te same miejsca na wartości.
  const holes = (text) => (text.match(/\{\w+\}/g) || []).sort().join();
  assert.deepStrictEqual(Object.keys(STRINGS.en).sort(), Object.keys(STRINGS.pl).sort());
  for (const key of Object.keys(STRINGS.pl)) assert.strictEqual(holes(STRINGS.en[key]), holes(STRINGS.pl[key]), key);
  assert.strictEqual(t('en', 'imagesDone', { done: 1, total: 2 }), 'Images described: 1 of 2.');

  const english = [];
  await createAI({ lang: 'en', client: fakeClient({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'a' }] }, english) }).summarize('x');
  assert.match(english[0].system, /Answer in English/);

  console.log('Testy jednostkowe: OK');
}

main().catch((error) => { console.error(error); process.exit(1); });
