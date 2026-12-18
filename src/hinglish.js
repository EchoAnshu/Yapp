'use strict';

// Casual Devanagari -> Latin transliteration for Hinglish. Whisper's Hindi
// output is mostly Devanagari; chat Hinglish is written in Latin letters.
// This is deliberately simple: consonant and vowel tables, inherent-vowel
// handling, word-final schwa deletion and nasal splitting. No dependencies.

const CONS = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh',
  ष: 'sh', स: 's', ह: 'h', ळ: 'l',
  क़: 'q', ख़: 'kh', ग़: 'g', ज़: 'z', ड़: 'r', ढ़: 'rh', फ़: 'f', य़: 'y'
};

const NUKTA = { क: 'q', ख: 'kh', ग: 'g', ज: 'z', ड: 'r', ढ: 'rh', फ: 'f', य: 'y' };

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

const isConsonant = (ch) => Object.prototype.hasOwnProperty.call(CONS, ch);
const isDevanagari = (ch) => DEVANAGARI.test(ch || '');

// Word-final consonants lose the inherent "a": घर -> ghar, कमल -> kamal.
function isWordBoundary(next) {
  if (!next) return true;
  if (next === '\u200C' || next === '\u200D') return true;
  return !isDevanagari(next);
}

// Hinglish mode always writes Roman letters. Auto-detect normally keeps the
// model's script, but a Devanagari result is converted too so mixed Hindi and
// English dictation does not suddenly switch to matras. Explicit Hindi keeps
// Devanagari.
function shouldRomanize(language, text) {
  if (language === 'hinglish') return true;
  return language === 'auto' && DEVANAGARI.test(String(text == null ? '' : text));
}

function toLatin(text) {
  const chars = Array.from(String(text == null ? '' : text));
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
        out += base;
        i = j;
        continue;
      }
      if (next && MATRAS[next]) {
        out += base + MATRAS[next];
        i = j;
        continue;
      }
      if (next === ANUSVARA || next === CHANDRABINDU) {
        out += base + 'a';
        continue;
      }
      out += isWordBoundary(next) ? base : base + 'a';
      continue;
    }

    if (VOWELS[ch]) { out += VOWELS[ch]; continue; }
    if (MATRAS[ch]) { out += MATRAS[ch]; continue; }
    if (ch === ANUSVARA) {
      const after = chars[i + 1];
      out += LABIALS.has(after) ? 'm' : 'n';
      continue;
    }
    if (ch === CHANDRABINDU) { out += 'n'; continue; }
    if (ch === VISARGA) {
      if (!isConsonant(chars[i + 1])) out += 'h';
      continue;
    }
    if (ch === VIRAMA || ch === NUKTA_SIGN) continue;
    if (ch === '।' || ch === '॥' || ch === '\u0970') { out += '.'; continue; }
    if (DIGITS[ch]) { out += DIGITS[ch]; continue; }
    if (ch === '\u0950') { out += 'om'; continue; }
    if (isDevanagari(ch)) continue;
    out += ch;
  }

  return out.replace(/ {2,}/g, ' ');
}

module.exports = { toLatin, shouldRomanize };
