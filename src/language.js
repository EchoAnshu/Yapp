'use strict';

const HINGLISH_PROMPT =
  'Transcribe Hindi and English exactly as spoken. Write everything in Roman letters, the way people type Hinglish. Example: haan bhai, kal meeting hai. Main theek hoon, aaj meeting nahi hai, kal karte hain.';

const LANGUAGE_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'hinglish', label: 'Hinglish (Hindi + English)', hint: 'Hindi and English, written in Roman letters.', prompt: HINGLISH_PROMPT },
  { code: 'auto', label: 'Auto-detect', hint: 'Auto-detect can return Hindi in Devanagari. Choose Hinglish to always get Roman letters.' },
  { code: 'hi', label: 'Hindi', hint: 'Hindi, written in Devanagari. Choose Hinglish for Roman letters.', group: 'Common languages' },
  { code: 'es', label: 'Spanish', group: 'Common languages' },
  { code: 'fr', label: 'French', group: 'Common languages' },
  { code: 'de', label: 'German', group: 'Common languages' },
  { code: 'it', label: 'Italian', group: 'Common languages' },
  { code: 'pt', label: 'Portuguese', group: 'Common languages' },
  { code: 'nl', label: 'Dutch', group: 'Common languages' },
  { code: 'ru', label: 'Russian', group: 'Common languages' },
  { code: 'ja', label: 'Japanese', group: 'Common languages' },
  { code: 'ko', label: 'Korean', group: 'Common languages' },
  { code: 'zh', label: 'Chinese', group: 'Common languages' },
  { code: 'bn', label: 'Bengali', hint: 'Bengali, written in Bengali script.', group: 'More Indian languages' },
  { code: 'mr', label: 'Marathi', hint: 'Marathi, written in Devanagari.', group: 'More Indian languages' },
  { code: 'ta', label: 'Tamil', hint: 'Tamil, written in Tamil script.', group: 'More Indian languages' },
  { code: 'te', label: 'Telugu', hint: 'Telugu, written in Telugu script.', group: 'More Indian languages' },
  { code: 'gu', label: 'Gujarati', hint: 'Gujarati, written in Gujarati script.', group: 'More Indian languages' },
  { code: 'kn', label: 'Kannada', hint: 'Kannada, written in Kannada script.', group: 'More Indian languages' },
  { code: 'ml', label: 'Malayalam', hint: 'Malayalam, written in Malayalam script.', group: 'More Indian languages' },
  { code: 'pa', label: 'Punjabi', hint: 'Punjabi, written in Gurmukhi script.', group: 'More Indian languages' },
  { code: 'ur', label: 'Urdu', hint: 'Urdu, written right to left in Urdu script.', group: 'More Indian languages' },
  { code: 'ar', label: 'Arabic', hint: 'Arabic, written right to left.', group: 'More world languages' },
  { code: 'tr', label: 'Turkish', group: 'More world languages' },
  { code: 'vi', label: 'Vietnamese', group: 'More world languages' },
  { code: 'th', label: 'Thai', hint: 'Thai, written in Thai script.', group: 'More world languages' },
  { code: 'id', label: 'Indonesian', group: 'More world languages' },
  { code: 'ms', label: 'Malay', group: 'More world languages' },
  { code: 'pl', label: 'Polish', group: 'More world languages' },
  { code: 'uk', label: 'Ukrainian', hint: 'Ukrainian, written in Cyrillic.', group: 'More world languages' },
  { code: 'fa', label: 'Persian', hint: 'Persian, written right to left.', group: 'More world languages' },
  { code: 'he', label: 'Hebrew', hint: 'Hebrew, written right to left.', group: 'More world languages' },
  { code: 'sw', label: 'Swahili', group: 'More world languages' }
];

const LANGUAGES = LANGUAGE_OPTIONS.map((item) => item.code);
const BY_CODE = new Map(LANGUAGE_OPTIONS.map((item) => [item.code, item]));
const UNKNOWN_PROFILE = { code: '', label: '', hint: '', prompt: '', group: '' };

function languageProfile(language) {
  return BY_CODE.get(language) || UNKNOWN_PROFILE;
}

function languageHint(language) {
  return languageProfile(language).hint || '';
}

function whisperLanguage(language) {
  return language === 'hinglish' ? 'hi' : language;
}

function languageClientOptions() {
  return LANGUAGE_OPTIONS.map((item) => ({
    code: item.code,
    label: item.label,
    hint: item.hint || '',
    group: item.group || ''
  }));
}

function buildTranscriptionPrompt(language, dictionary) {
  const profile = languageProfile(language);
  const words = (Array.isArray(dictionary) ? dictionary : [])
    .map((item) => (item && typeof item.to === 'string' ? item.to.trim() : ''))
    .filter(Boolean)
    .slice(0, 40);
  const parts = [];
  if (profile.prompt) parts.push(profile.prompt);
  if (words.length) parts.push(words.join(', ') + '.');
  return parts.join(' ');
}

function hinglishOutputPlan(settings, hasGroqKey) {
  const s = settings && typeof settings === 'object' ? settings : {};
  if (s.language !== 'hinglish' || s.hinglishOutput === 'roman') return 'none';
  return hasGroqKey ? 'convert' : 'keep-roman';
}

module.exports = {
  LANGUAGE_OPTIONS,
  LANGUAGES,
  HINGLISH_PROMPT,
  languageProfile,
  languageHint,
  whisperLanguage,
  languageClientOptions,
  buildTranscriptionPrompt,
  hinglishOutputPlan
};
