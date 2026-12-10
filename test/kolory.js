// Pomiar korekcji barw na modelu widzenia: node test/kolory.js
// Losuje pary kolorów i sprawdza, jak łatwo je odróżnić przed filtrem i po nim.
// To model, nie badanie z ludźmi.
const A11Y = require('../lib/adapt');

const TYPES = ['protanopia', 'deuteranopia', 'tritanopia'];
const mul = (m, v) => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const clip = (v) => v.map((x) => Math.min(1, Math.max(0, x)));
const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

// Dwa niezależne modele (na liniowym RGB): Machado 2009 oraz Viénot / Brettel.
const MACHADO = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const VIENOT = {
  protanopia: [[0.11238, 0.88762, 0], [0.11238, 0.88762, 0], [0.00401, -0.00401, 1]],
  deuteranopia: [[0.29275, 0.70725, 0], [0.29275, 0.70725, 0], [-0.02234, 0.02234, 1]],
};
const BRETTEL = [
  [[1.01354, 0.14268, -0.15622], [-0.01181, 0.87561, 0.13619], [0.07707, 0.81208, 0.11085]],
  [[0.93337, 0.19999, -0.13336], [0.05809, 0.82565, 0.11626], [-0.37923, 1.13825, 0.24098]],
];
const MODELS = {
  machado: (type, v) => clip(mul(MACHADO[type], v)),
  drugi: (type, v) => {
    if (type !== 'tritanopia') return clip(mul(VIENOT[type], v));
    const side = 0.03901 * v[0] - 0.02788 * v[1] - 0.01113 * v[2];
    return clip(mul(BRETTEL[side >= 0 ? 0 : 1], v));
  },
};

// Odległość w przestrzeni Oklab (zbliżona do tego, jak różne wydają się kolory).
function oklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const distance = (a, b) => {
  const x = oklab(a);
  const y = oklab(b);
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
const luminance = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
const contrastOnWhite = (v) => 1.05 / (luminance(v) + 0.05);

// Powtarzalne losowanie, żeby wyniki dało się porównywać.
function pairs(count, seed) {
  let state = seed;
  const random = () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
  const colour = () => [linear(random()), linear(random()), linear(random())];
  return Array.from({ length: count }, () => [colour(), colour()]);
}

// Wynik dla jednego typu i jednej macierzy.
function measure(type, matrix, set, model = 'machado') {
  const see = MODELS[model];
  let confused = 0;
  let better = 0;
  let distinct = 0;
  let worse = 0;
  let gain = 0;
  let loss = 0;
  let change = 0;
  let textLoss = 0;
  for (const [a, b] of set) {
    const normal = distance(a, b);
    const ca = clip(mul(matrix, a));
    const cb = clip(mul(matrix, b));
    change += distance(a, ca);
    textLoss += Math.max(0, contrastOnWhite(a) - contrastOnWhite(ca));
    if (normal < 10) continue; // podobne także dla osoby widzącej wszystkie barwy
    const before = distance(see(type, a), see(type, b));
    const after = distance(see(type, ca), see(type, cb));
    distinct += 1;
    if (after < before * 0.8) worse += 1;
    loss += Math.max(0, before - after) / normal;
    if (before < normal * 0.5) {
      confused += 1;
      if (after > before * 1.2) better += 1;
      gain += (Math.min(after, normal) - before) / normal;
    }
  }
  return {
    better: (100 * better) / confused, // % zlewających się par, które widać wyraźnie lepiej
    worse: (100 * worse) / distinct, // % wszystkich par, które widać wyraźnie gorzej
    gain: gain / confused,
    loss: loss / distinct,
    change: change / set.length, // jak bardzo zmienia wygląd strony
    textLoss: textLoss / set.length, // utrata kontrastu na białym tle
  };
}

const row = (r) => `lepiej ${r.better.toFixed(0)}% | gorzej ${r.worse.toFixed(0)}% | utrata kontrastu ${r.textLoss.toFixed(2)} | zmiana wyglądu ${r.change.toFixed(1)}`;

if (require.main === module) {
  const set = pairs(4000, 987654);
  for (const type of TYPES) {
    for (const model of Object.keys(MODELS)) {
      console.log(`${type.padEnd(13)} ${model.padEnd(8)} ${row(measure(type, A11Y.correctionMatrix(type), set, model))}`);
    }
  }
}

module.exports = { TYPES, measure, pairs, row, luminance, MODELS };
