// Ustawienia domyślne i gotowe profile. Profil to po prostu zestaw ustawień.
const DEFAULTS = {
  lang: '', // puste: według języka systemu
  zoom: 1,
  contrast: false,
  colorVision: 'none',
  colorStrength: 1,
  dyslexia: false,
  ruler: false,
  motor: false,
  reader: false,
  noMotion: false,
  labels: false,
  ai: false,
  aiProvider: 'none',
  aiModels: {}, // wybrany model osobno dla każdego dostawcy
  aiUrl: '',
  panelOpen: true,
};

const PROFILES = {
  wzrok: { zoom: 1.5, contrast: true },
  daltonizm: { colorVision: 'deuteranopia' },
  dysleksja: { dyslexia: true, ruler: true },
  motoryka: { motor: true, zoom: 1.2 },
  skupienie: { reader: true, noMotion: true },
  bezRuchu: { noMotion: true },
  czytnik: { labels: true },
};

// Tego profile i „Wyłącz wszystko” nie zmieniają.
const KEEP = ['lang', 'ai', 'aiProvider', 'aiModels', 'aiUrl', 'panelOpen'];

module.exports = { DEFAULTS, PROFILES, KEEP };
