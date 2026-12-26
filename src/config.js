'use strict';

const { validateHoldKeys, validateCommandKeys } = require('./keys');
const { sanitizeHistory } = require('./history');
const { LANGUAGES, OUTPUT_LANGUAGES, WRITING_STYLES, whisperLanguage } = require('./language');

const THEMES = ['system', 'light', 'dark'];
const ENGINES = ['local', 'groq'];
const GROQ_MODELS = ['whisper-large-v3', 'whisper-large-v3-turbo'];
const HINGLISH_OUTPUTS = ['english', 'roman'];
const STYLES = ['clean', 'raw', 'email', 'chat', 'notes', 'prompt', 'developer'];
const WRITING_STYLE_ALIASES = { clean: 'natural', email: 'professional', chat: 'casual' };
const TALK_MODES = ['toggle', 'hold'];

function normalizeWritingStyle(value) {
  if (WRITING_STYLES.includes(value)) return value;
  return WRITING_STYLE_ALIASES[value] || '';
}

const LIMITS = {
  micName: 120,
  dictionary: 200,
  snippets: 200,
  pairKey: 80,
  pairText: 400,
  snippetText: 2000,
  cloudKey: 4000,
  appRules: 50,
  instructions: 20,
  instructionLabel: 40,
  instructionText: 500
};

const DEFAULT_SETTINGS = {
  holdKeys: ['F8'],
  talkMode: 'toggle',
  micName: '',
  language: 'en',
  hinglishOutput: 'english',
  outputLanguage: 'auto',
  writingStyle: 'auto',
  engine: 'groq',
  groqModel: 'whisper-large-v3',
  handsFree: true,
  autoPaste: true,
  soundCues: true,
  commandPreview: true,
  startWithWindows: false,
  cleanup: true,
  semantic: true,
  fillers: true,
  commands: true,
  capitalize: true,
  smartList: true,
  style: 'clean',
  appStyles: false,
  appOverrides: [],
  commandKeys: ['ControlLeft', 'ShiftLeft', 'KeyM'],
  theme: 'dark'
};

const isPlainObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const bool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);

function sanitizeSettings(input, base) {
  const src = isPlainObject(input) ? input : {};
  const cur = Object.assign({}, DEFAULT_SETTINGS, isPlainObject(base) ? base : {});
  const pick = (key) => (key in src ? src[key] : cur[key]);

  const holdKeys = validateHoldKeys(pick('holdKeys'));
  const effectiveHold = holdKeys.length ? holdKeys : DEFAULT_SETTINGS.holdKeys;
  const curCommandKeys = validateCommandKeys(cur.commandKeys);
  let commandKeys = 'commandKeys' in src ? validateCommandKeys(src.commandKeys) : curCommandKeys;
  if (!commandKeys.length) {
    const fallback = curCommandKeys.length ? curCommandKeys : DEFAULT_SETTINGS.commandKeys.slice();
    commandKeys = fallback;
  }
  // A command chord that contains the whole talk chord would trigger dictation
  // inside the helper hook, so refuse it instead of registering a broken combo.
  if (commandKeys.length && effectiveHold.every((code) => commandKeys.includes(code))) commandKeys = [];
  const rawMic = pick('micName');
  let writingStyle = 'auto';
  if ('writingStyle' in src) {
    writingStyle = normalizeWritingStyle(src.writingStyle) || 'auto';
  } else if ('style' in src) {
    const migrated = normalizeWritingStyle(src.style);
    if (migrated === 'natural') writingStyle = 'auto';
    else if (migrated) writingStyle = migrated;
    else if (isPlainObject(base) && 'writingStyle' in base) writingStyle = normalizeWritingStyle(base.writingStyle) || 'auto';
  } else if (isPlainObject(base) && 'writingStyle' in base) {
    writingStyle = normalizeWritingStyle(base.writingStyle) || 'auto';
  }
  return {
    holdKeys: holdKeys.length ? holdKeys : DEFAULT_SETTINGS.holdKeys.slice(),
    talkMode: oneOf(pick('talkMode'), TALK_MODES, 'toggle'),
    commandKeys,
    micName: (typeof rawMic === 'string' ? rawMic : '').trim().slice(0, LIMITS.micName),
    language: oneOf(pick('language'), LANGUAGES, 'en'),
    hinglishOutput: oneOf(pick('hinglishOutput'), HINGLISH_OUTPUTS, 'english'),
    outputLanguage: oneOf(pick('outputLanguage'), OUTPUT_LANGUAGES, 'auto'),
    writingStyle,
    engine: oneOf(pick('engine'), ENGINES, 'groq'),
    groqModel: oneOf(pick('groqModel'), GROQ_MODELS, GROQ_MODELS[0]),
    handsFree: bool(src.handsFree, bool(cur.handsFree, true)),
    autoPaste: bool(src.autoPaste, bool(cur.autoPaste, true)),
    startWithWindows: bool(src.startWithWindows, bool(cur.startWithWindows, false)),
    cleanup: bool(src.cleanup, bool(cur.cleanup, true)),
    semantic: bool(src.semantic, bool(cur.semantic, true)),
    fillers: bool(src.fillers, bool(cur.fillers, true)),
    commands: bool(src.commands, bool(cur.commands, true)),
    soundCues: bool(src.soundCues, bool(cur.soundCues, true)),
    commandPreview: bool(src.commandPreview, bool(cur.commandPreview, true)),
    capitalize: bool(src.capitalize, bool(cur.capitalize, true)),
    smartList: bool(src.smartList, bool(cur.smartList, true)),
    style: oneOf(pick('style'), STYLES, 'clean'),
    appStyles: bool(src.appStyles, bool(cur.appStyles, false)),
    appOverrides: sanitizeAppOverrides(pick('appOverrides')),
    theme: oneOf(pick('theme'), THEMES, 'dark')
  };
}

function sanitizeAppOverrides(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!isPlainObject(item)) continue;
    const app = String(item.app == null ? '' : item.app).trim().slice(0, LIMITS.pairKey);
    const rawLanguage = item.language != null ? item.language : item.outputLanguage;
    const language = oneOf(rawLanguage, OUTPUT_LANGUAGES, '');
    const rawStyle = item.style != null ? item.style : item.writingStyle;
    const style = normalizeWritingStyle(rawStyle);
    if (!app || (!language && !style)) continue;
    const rule = { app, language: language || 'auto', style: style || 'auto' };
    const existing = out.findIndex((entry) => entry.app.toLowerCase() === app.toLowerCase());
    if (existing >= 0) out[existing] = rule;
    else out.push(rule);
    if (out.length >= LIMITS.appRules) break;
  }
  return out;
}

function sanitizePairs(list, keyA, keyB, maxA, maxB, limit) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!isPlainObject(item)) continue;
    const a = String(item[keyA] == null ? '' : item[keyA]).trim().slice(0, maxA);
    const b = String(item[keyB] == null ? '' : item[keyB]).trim().slice(0, maxB);
    if (!a || !b) continue;
    out.push({ [keyA]: a, [keyB]: b });
    if (out.length >= limit) break;
  }
  return out;
}

const sanitizeDictionary = (list) => sanitizePairs(list, 'from', 'to', LIMITS.pairKey, LIMITS.pairText, LIMITS.dictionary);
const sanitizeSnippets = (list) => sanitizePairs(list, 'trigger', 'text', LIMITS.pairKey, LIMITS.snippetText, LIMITS.snippets);

function sanitizeInstructions(list) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(list) ? list : []) {
    if (!isPlainObject(item)) continue;
    const label = String(item.label == null ? '' : item.label).trim().slice(0, LIMITS.instructionLabel);
    const text = String(item.text == null ? '' : item.text).replace(/\r/g, '').trim().slice(0, LIMITS.instructionText);
    if (!label || !text) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label, text });
    if (out.length >= LIMITS.instructions) break;
  }
  return out;
}

// The API key is stored encrypted (safeStorage) as base64, never in plain text.
function sanitizeCloudKey(value) {
  if (typeof value !== 'string') return '';
  const key = value.trim();
  return /^[A-Za-z0-9+/=]{20,4000}$/.test(key) ? key : '';
}

function sanitizeData(raw) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    settings: sanitizeSettings(src.settings),
    dictionary: sanitizeDictionary(src.dictionary),
    snippets: sanitizeSnippets(src.snippets),
    instructions: sanitizeInstructions(src.instructions),
    history: sanitizeHistory(src.history),
    cloudKey: sanitizeCloudKey(src.cloudKey)
  };
}

module.exports = {
  DEFAULT_SETTINGS,
  LANGUAGES,
  OUTPUT_LANGUAGES,
  THEMES,
  ENGINES,
  GROQ_MODELS,
  HINGLISH_OUTPUTS,
  STYLES,
  WRITING_STYLES,
  TALK_MODES,
  LIMITS,
  whisperLanguage,
  normalizeWritingStyle,
  sanitizeSettings,
  sanitizeDictionary,
  sanitizeSnippets,
  sanitizeInstructions,
  sanitizeAppOverrides,
  sanitizeCloudKey,
  sanitizeData
};
