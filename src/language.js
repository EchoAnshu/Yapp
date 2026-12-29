'use strict';

const HINGLISH_PROMPT =
  'Transcribe Hindi and English exactly as spoken. Write Hindi words in natural Roman letters, the way people type Hinglish, but keep English words and loanwords in standard English spelling rather than phonetic transliteration. Do not translate. Preserve Indian names, technical terms, and symbols. Example: haan bhai, kal meeting hai. Main theek hoon, aaj meeting nahi hai, kal karte hain.';

const OUTPUT_LANGUAGE_OPTIONS = [
  { code: 'auto', label: 'Auto', hint: 'Follow the app: keep your spoken language in general text, notes, and chat, and use English for email and AI prompts.' },
  { code: 'preserve', label: 'Preserve spoken', hint: 'Keep what you spoke. Roman Hinglish keeps Hindi words and fixes English spellings with Groq.' },
  { code: 'hinglish', label: 'Roman Hinglish', hint: 'Keep Hindi and English in natural Roman Hinglish, fixing English spellings with Groq.' },
  { code: 'english', label: 'English', hint: 'Translate Hinglish or Hindi into natural English with Groq.' }
];

const WRITING_STYLE_OPTIONS = [
  { value: 'auto', label: 'Auto', hint: 'Pick a writing style from the app in front.' },
  { value: 'natural', label: 'Natural', hint: 'Fix punctuation and fillers without changing your tone.' },
  { value: 'casual', label: 'Casual', hint: 'Short, relaxed chat messages.' },
  { value: 'professional', label: 'Professional', hint: 'Clear, polite email writing.' },
  { value: 'notes', label: 'Notes', hint: 'Clean structured notes and lists.' },
  { value: 'prompt', label: 'AI Prompt', hint: 'A clear structured prompt for an AI assistant.' },
  { value: 'developer', label: 'Developer', hint: 'Keep technical terms, paths, and symbols intact.' },
  { value: 'raw', label: 'Raw', hint: 'No local cleanup or style rewriting.' }
];

const OUTPUT_LANGUAGES = OUTPUT_LANGUAGE_OPTIONS.map((item) => item.code);
const WRITING_STYLES = WRITING_STYLE_OPTIONS.map((item) => item.value);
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

function hinglishOutputPlan(settings, hasGroqKey, options) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const o = options && typeof options === 'object' ? options : {};
  const source = s.language;
  const optionSpecified = OUTPUT_LANGUAGES.includes(o.outputLanguage);
  const settingSpecified = OUTPUT_LANGUAGES.includes(s.outputLanguage);
  let output = optionSpecified ? o.outputLanguage : settingSpecified && s.outputLanguage !== 'auto' ? s.outputLanguage : '';
  if (!output) {
    if (optionSpecified || settingSpecified) output = 'preserve';
    else if (source === 'hinglish') output = s.hinglishOutput === 'roman' ? 'hinglish' : 'english';
    else return 'none';
  }

  const romanized = !!o.romanized;
  if (source === 'hinglish') {
    if (output === 'english') return hasGroqKey ? 'convert' : 'keep-roman';
    return hasGroqKey ? 'correct' : 'keep-roman';
  }
  if (source === 'hi') {
    if (output === 'english') return hasGroqKey ? 'convert' : 'keep-source';
    if (output === 'hinglish') return hasGroqKey ? 'correct' : 'keep-roman';
    return 'none';
  }
  if (source === 'auto' && romanized) {
    if (output === 'english') return hasGroqKey ? 'convert' : 'keep-source';
    return hasGroqKey ? 'correct' : 'keep-roman';
  }
  return 'none';
}

module.exports = {
  LANGUAGE_OPTIONS,
  LANGUAGES,
  OUTPUT_LANGUAGE_OPTIONS,
  OUTPUT_LANGUAGES,
  WRITING_STYLE_OPTIONS,
  WRITING_STYLES,
  HINGLISH_PROMPT,
  languageProfile,
  languageHint,
  whisperLanguage,
  languageClientOptions,
  buildTranscriptionPrompt,
  hinglishOutputPlan
};
