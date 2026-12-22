'use strict';

const { validateHoldKeys, validateCommandKeys } = require('./keys');
const { sanitizeHistory } = require('./history');

const LANGUAGES = ['en', 'hinglish', 'auto', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'ru', 'hi', 'ja', 'ko', 'zh'];
const THEMES = ['system', 'light', 'dark'];
const ENGINES = ['local', 'groq'];
const GROQ_MODELS = ['whisper-large-v3', 'whisper-large-v3-turbo'];
const HINGLISH_OUTPUTS = ['english', 'roman'];
const STYLES = ['clean', 'raw', 'email', 'chat', 'notes', 'prompt', 'developer'];

// Hinglish is Hindi+English speech written in Latin letters, so whisper gets
// "hi" and the transcript is romanised afterwards.
function whisperLanguage(language) {
  return language === 'hinglish' ? 'hi' : language;
}

const LIMITS = {
  micName: 120,
  dictionary: 200,
  snippets: 200,
  pairKey: 80,
  pairText: 400,
  snippetText: 2000,
  cloudKey: 4000,
  appRules: 50
};

const DEFAULT_SETTINGS = {
  holdKeys: ['ControlLeft', 'AltLeft'],
  micName: '',
  language: 'en',
  hinglishOutput: 'english',
  engine: 'local',
  groqModel: 'whisper-large-v3',
  handsFree: true,
  autoPaste: true,
  startWithWindows: false,
  cleanup: true,
  fillers: true,
  commands: true,
  capitalize: true,
  smartList: true,
  style: 'clean',
  appStyles: false,
  appOverrides: [],
  commandKeys: ['ControlLeft', 'ShiftLeft', 'KeyM'],
  theme: 'system'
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
  return {
    holdKeys: holdKeys.length ? holdKeys : DEFAULT_SETTINGS.holdKeys.slice(),
    commandKeys,
    micName: (typeof rawMic === 'string' ? rawMic : '').trim().slice(0, LIMITS.micName),
    language: oneOf(pick('language'), LANGUAGES, 'en'),
    hinglishOutput: oneOf(pick('hinglishOutput'), HINGLISH_OUTPUTS, 'english'),
    engine: oneOf(pick('engine'), ENGINES, 'local'),
    groqModel: oneOf(pick('groqModel'), GROQ_MODELS, GROQ_MODELS[0]),
    handsFree: bool(src.handsFree, bool(cur.handsFree, true)),
    autoPaste: bool(src.autoPaste, bool(cur.autoPaste, true)),
    startWithWindows: bool(src.startWithWindows, bool(cur.startWithWindows, false)),
    cleanup: bool(src.cleanup, bool(cur.cleanup, true)),
    fillers: bool(src.fillers, bool(cur.fillers, true)),
    commands: bool(src.commands, bool(cur.commands, true)),
    capitalize: bool(src.capitalize, bool(cur.capitalize, true)),
    smartList: bool(src.smartList, bool(cur.smartList, true)),
    style: oneOf(pick('style'), STYLES, 'clean'),
    appStyles: bool(src.appStyles, bool(cur.appStyles, false)),
    appOverrides: sanitizeAppOverrides(pick('appOverrides')),
    theme: oneOf(pick('theme'), THEMES, 'system')
  };
}

function sanitizeAppOverrides(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (!isPlainObject(item)) continue;
    const app = String(item.app == null ? '' : item.app).trim().slice(0, LIMITS.pairKey);
    const style = oneOf(item.style, STYLES, '');
    if (!app || !style) continue;
    const existing = out.findIndex((rule) => rule.app.toLowerCase() === app.toLowerCase());
    if (existing >= 0) out[existing] = { app, style };
    else out.push({ app, style });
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
    history: sanitizeHistory(src.history),
    cloudKey: sanitizeCloudKey(src.cloudKey)
  };
}

module.exports = {
  DEFAULT_SETTINGS,
  LANGUAGES,
  THEMES,
  ENGINES,
  GROQ_MODELS,
  HINGLISH_OUTPUTS,
  STYLES,
  LIMITS,
  whisperLanguage,
  sanitizeSettings,
  sanitizeDictionary,
  sanitizeSnippets,
  sanitizeAppOverrides,
  sanitizeCloudKey,
  sanitizeData
};
