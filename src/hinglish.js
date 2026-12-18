'use strict';

// Casual Devanagari -> Latin transliteration for Hinglish. Whisper's Hindi
// output is mostly Devanagari; chat Hinglish is written in Latin letters.
// The tables handle consonants, vowels and marks; a small schwa rule and a
// word list keep the spelling close to how people actually type Hinglish
// (karna, isko, nahi, theek, hoon, mein, meeting) instead of literal
// Devanagari transliteration (karana, isako, thik, hun). No dependencies.

const CONS = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh',
  ष: 'sh', स: 's', ह: 'h', ळ: 'l',
  क़: 'q', ख़: 'kh', ग़: 'g', ज़: 'z', ड़: 'd', ढ़: 'dh', फ़: 'f', य़: 'y'
};

const NUKTA = { क: 'q', ख: 'kh', ग: 'g', ज: 'z', ड: 'd', ढ: 'dh', फ: 'f', य: 'y' };

const VOWELS = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri',
  ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e', ऎ: 'e', ॲ: 'a'
};

const MATRAS = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e', 'ॆ': 'e', 'ॊ': 'o'
};

const DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };
const LABIALS = new Set(['प', 'फ', 'ब', 'भ', 'म']);

const VIRAMA = '\u094D';
const ANUSVARA = '\u0902';
const CHANDRABINDU = '\u0901';
const VISARGA = '\u0903';
const NUKTA_SIGN = '\u093C';
const DEVANAGARI = /[\u0900-\u097F]/;

// Devanagari words whose literal transliteration is not how Hinglish is
// usually typed. Only words that came from Devanagari are replaced, so real
// English words in the same sentence are never touched.
const SPELLINGS = {
  nahin: 'nahi',
  hun: 'hoon',
  thik: 'theek',
  yah: 'ye',
  vah: 'wo',
  ve: 'wo',
  vo: 'wo',
  vala: 'wala',
  vali: 'wali',
  vale: 'wale',
  vahan: 'wahan',
  vahin: 'wahin',
  men: 'mein',
  kyon: 'kyun',
  kyonki: 'kyunki',
  mainne: 'maine',
  ham: 'hum',
  hamne: 'humne',
  hamen: 'humein',
  hamein: 'humein',
  tumhen: 'tumhe',
  tumhein: 'tumhe',
  inhen: 'inhe',
  inhein: 'inhe',
  unhen: 'unhe',
  unhein: 'unhe',
  inhonne: 'inhone',
  unhonne: 'unhone',
  bahan: 'behen',
  yar: 'yaar',
  bat: 'baat',
  nam: 'naam',
  rat: 'raat',
  kuchh: 'kuch',
  han: 'haan',
  hamko: 'humko',
  sikhna: 'seekhna',
  zarurat: 'zaroorat',
  jarurat: 'zaroorat',
  zaruri: 'zaroori',
  kripaya: 'kripya',
  tin: 'teen',
  matalab: 'matlab',
  svagat: 'swagat',
  kolakata: 'kolkata',
  haidarabad: 'hyderabad',
  pina: 'peena',
  jina: 'jeena',
  gae: 'gaye',
  nae: 'naye',
  miting: 'meeting',
  kainsil: 'cancel',
  kansil: 'cancel',
  kanpharm: 'confirm',
  kampharm: 'confirm',
  tikat: 'ticket',
  tren: 'train',
  plij: 'please',
  plis: 'please',
  phri: 'free',
  inglis: 'English',
  inglish: 'English',
  skul: 'school',
  kalij: 'college',
  ofis: 'office',
  projekt: 'project',
  projakt: 'project',
  phon: 'phone',
  fon: 'phone',
  maisej: 'message',
  imel: 'email',
  vidiyo: 'video',
  myujik: 'music',
  pikchar: 'picture',
  sistm: 'system',
  sistam: 'system',
  baitari: 'battery',
  charjar: 'charger',
  charj: 'charge',
  laipatop: 'laptop',
  laiptop: 'laptop',
  kolej: 'college',
  daunalod: 'download',
  aplod: 'upload',
  gugal: 'google',
  yutyub: 'youtube',
  phesabuk: 'facebook',
  kampyutar: 'computer',
  minat: 'minute',
  sekand: 'second',
  transkrap: 'transcript',
  transkript: 'transcript'
};

const isConsonant = (ch) => Object.prototype.hasOwnProperty.call(CONS, ch);
const isDevanagari = (ch) => DEVANAGARI.test(ch || '');

const isWordChar = (ch) => isConsonant(ch)
  || Object.prototype.hasOwnProperty.call(VOWELS, ch)
  || Object.prototype.hasOwnProperty.call(MATRAS, ch)
  || Object.prototype.hasOwnProperty.call(DIGITS, ch)
  || ch === VIRAMA || ch === ANUSVARA || ch === CHANDRABINDU || ch === VISARGA
  || ch === NUKTA_SIGN || ch === '\u0950';

// Hinglish mode always writes Roman letters. Auto-detect normally keeps the
// model's script, but a Devanagari result is converted too so mixed Hindi and
// English dictation does not suddenly switch to matras. Explicit Hindi keeps
// Devanagari.
function shouldRomanize(language, text) {
  if (language === 'hinglish') return true;
  return language === 'auto' && DEVANAGARI.test(String(text == null ? '' : text));
}

// Index just past the consonant at `idx`, including a following nukta sign.
function consonantEnd(chars, idx) {
  if (!isConsonant(chars[idx])) return -1;
  let k = idx + 1;
  if (chars[k] === NUKTA_SIGN) k += 1;
  return k;
}

function transliterateWord(chars) {
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];

    if (isConsonant(ch)) {
      let base = CONS[ch];
      let j = i + 1;
      if (chars[j] === NUKTA_SIGN) {
        base = NUKTA[ch] || base;
        j += 1;
      }
      const next = chars[j];
      if (next === VIRAMA) {
        const after = chars[j + 1];
        // च्छ is written chh, not chchh (achha), and ज्ञ is gya.
        if (base === 'ch' && after === 'छ') { out += 'chh'; i = j + 1; continue; }
        if (base === 'j' && after === 'ञ') { out += 'gy'; i = j + 1; continue; }
        out += base;
        i = j;
        continue;
      }
      if (next && MATRAS[next]) {
        let vowel = MATRAS[next];
        // Word-final ें is usually typed ein: करें -> karein.
        if (next === 'े' && chars[j + 1] === ANUSVARA && chars[j + 2] === undefined) vowel = 'ei';
        out += base + vowel;
        i = j;
        continue;
      }
      if (next === ANUSVARA || next === CHANDRABINDU) {
        out += base + 'a';
        i = j - 1;
        continue;
      }

      const atWordEnd = j >= chars.length;
      if (atWordEnd) {
        out += base;
        i = j - 1;
        continue;
      }

      // Schwa rule: drop the inherent "a" of a non-initial consonant when
      // the next consonant carries a matra (करना -> karna, इसको -> isko).
      // Keep it after a virama or a nasal coda (ज़िंदगी -> zindagi).
      let drop = false;
      if (isConsonant(chars[j]) && i > 0) {
        const prev = chars[i - 1];
        const prevIsCoda = prev === VIRAMA || prev === ANUSVARA || prev === CHANDRABINDU;
        const afterNext = chars[consonantEnd(chars, j)];
        drop = !prevIsCoda && !!MATRAS[afterNext];
      }
      out += drop ? base : base + 'a';
      i = j - 1;
      continue;
    }

    if (VOWELS[ch]) { out += VOWELS[ch]; continue; }
    if (MATRAS[ch]) { out += MATRAS[ch]; continue; }
    if (ch === ANUSVARA) {
      out += LABIALS.has(chars[i + 1]) ? 'm' : 'n';
      continue;
    }
    if (ch === CHANDRABINDU) { out += 'n'; continue; }
    if (ch === VISARGA) {
      if (!isConsonant(chars[i + 1])) out += 'h';
      continue;
    }
    if (ch === VIRAMA || ch === NUKTA_SIGN) continue;
    if (DIGITS[ch]) { out += DIGITS[ch]; continue; }
    if (ch === '\u0950') { out += 'om'; continue; }
    if (isDevanagari(ch)) continue;
    out += ch;
  }

  return out;
}

function applySpelling(word) {
  let w = word;
  if (/ie$/.test(w)) w = w.slice(0, -2) + 'iye';
  else if (/ae$/.test(w)) w = w.slice(0, -2) + 'aye';
  else if (/aenge$/.test(w)) w = w.slice(0, -5) + 'ayenge';
  return SPELLINGS[w] || w;
}

function toLatin(text) {
  const chars = Array.from(String(text == null ? '' : text));
  let out = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];

    if (isWordChar(ch)) {
      let end = i;
      while (end < chars.length && isWordChar(chars[end])) end += 1;
      const word = applySpelling(transliterateWord(chars.slice(i, end)));
      out += word;
      i = end - 1;
      continue;
    }

    if (ch === '।' || ch === '॥' || ch === '\u0970') { out += '.'; continue; }
    if (ch === VIRAMA || ch === NUKTA_SIGN) continue;
    out += ch;
  }

  return out.replace(/ {2,}/g, ' ');
}

module.exports = { toLatin, shouldRomanize };
