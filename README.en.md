# Accessible Browser

A browser built on Electron (Chromium engine) that adapts web pages to different needs.
The interface is available in English and Polish (switch it in the panel).

## Demo

![Before and after: standard view and high contrast at 150%](media/przed-po.jpg)

[Watch the 22-second demo (MP4, Polish captions)](media/demo-przegladarka-dostepna.mp4)

The video shows the actual Electron app adapting the same fictional library page: default view, high contrast with 150% zoom, a reading ruler for dyslexia, and a distraction-free reading view. The AI features are off in the demo.

## Running

- Windows, with the `runtime` folder: double-click `Uruchom.bat`.
- From the repository: `npm install`, `npx install-electron`, then `npm start`.

## Profiles

| Profile | What it does |
|---|---|
| Low vision | 150% zoom, high contrast |
| Colour blindness | colour correction with adjustable strength, underlined links |
| Dyslexia | readable font, wider spacing, reading ruler |
| Motor skills | large buttons, fields and cursor, visible focus |
| Focus | reading mode, no motion |
| No motion | stops animations, GIFs and autoplay |
| Screen reader | adds missing labels and a “Skip to content” link |

Read aloud uses the voices installed in the system.
F6 moves focus between the page and the toolbar and panel.

The colour correction was tuned on a computer model of colour vision (`node test/kolory.js`);
people with colour vision deficiencies have not tested it yet. Some colours become harder to
tell apart with the filter on, so adjust the strength or turn it off.

## AI (optional)

Off by default. Summarises a page, rewrites it in plain language and describes images
(up to 8 at a time). No provider is preselected: choose one and a model in the panel.

- Claude (default model `claude-opus-5-5`; Sonnet and Haiku are cheaper),
- OpenAI, Google Gemini, OpenRouter, Mistral,
- Ollama on your own computer (no key, nothing leaves the machine),
- any server compatible with the OpenAI API (e.g. LM Studio).

Keys are stored encrypted, separately for each provider, outside the project folder.
Text and images are sent only when you click a button. Image descriptions need a model
that can see images. Cloud providers usually charge for use.

## Limitations

- Improves accessibility but **does not guarantee WCAG conformance**.
- Adaptations cover the main document, not embedded frames (iframes).
- Canvas-based applications stay unchanged.
- No video captions, bookmarks, history or automatic updates.
- Electron does not update itself: update it regularly for security fixes.

## Open source

Before publishing: choose a licence (e.g. MIT) and add a `LICENSE` file. Ship the `LICENSE`
and `LICENSES.chromium.html` files from `runtime` with the program. Do not use the Chrome
name or logo.

## Tests

`npm test`, or without npm: `node test/unit.js` and `runtime\electron.exe test\app-smoke.js`.
