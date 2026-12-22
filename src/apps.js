'use strict';

const { STYLES } = require('./config');

// Built-in context profiles. Matching is local-only (process name / window
// title from the helper) and only chooses formatting; it never sends app
// details anywhere.
const APP_STYLE_RULES = [
  {
    style: 'prompt',
    processes: ['chatgpt', 'openai', 'claude', 'perplexity', 'copilot', 'gemini', 'grok', 'ollama', 'lmstudio', 'lm studio', 'jan', 'character.ai'],
    titles: [/\bchatgpt\b/i, /\bclaude\b/i, /\bperplexity\b/i, /\bcopilot\b/i, /\bgemini\b/i, /\bdeepseek\b/i, /\bopenrouter\b/i, /\bai chat\b/i, /\bnew chat\b/i]
  },
  {
    style: 'developer',
    processes: ['code', 'cursor', 'windsurf', 'zed', 'devenv', 'idea64', 'webstorm64', 'pycharm64', 'goland64', 'rider64', 'clion64', 'studio64', 'sublime_text', 'notepad++', 'vim', 'nvim', 'emacs', 'windowsterminal', 'wt', 'powershell', 'pwsh', 'cmd', 'conhost', 'mintty', 'git-bash', 'postman', 'insomnia', 'docker desktop', 'github desktop'],
    titles: [/\bvisual studio\b/i, /\bvs ?code\b/i, /\bterminal\b/i, /\bwindows powershell\b/i, /\bcommand prompt\b/i, /\bgithub desktop\b/i, /\bdocker desktop\b/i]
  },
  {
    style: 'email',
    processes: ['outlook', 'thunderbird', 'olk', 'spark', 'mailspring', 'em client', 'emclient', 'superhuman'],
    titles: [/\binbox\b/i, /\bnew message\b/i, /\bre: /i, /\bgmail\b/i, /\boutlook\b/i, /\bmail\b/i]
  },
  {
    style: 'chat',
    processes: ['whatsapp', 'telegram', 'discord', 'slack', 'teams', 'ms-teams', 'signal', 'messenger', 'skype', 'line', 'wechat', 'google-chat', 'zulip', 'element', 'mattermost'],
    titles: [/whatsapp/i, /telegram/i, /discord/i, /slack/i, /microsoft teams/i, /\bsignal\b/i, /messenger/i]
  },
  {
    style: 'notes',
    processes: ['notepad', 'wordpad', 'obsidian', 'notion', 'logseq', 'onenote', 'joplin', 'evernote', 'keep', 'bear', 'craft', 'roam', 'typora', 'simplenote', 'xmind', 'sticky notes'],
    titles: [/notepad/i, /obsidian/i, /notion/i, /onenote/i, /\bnotes?\b/i]
  }
];

function clean(value) {
  return String(value == null ? '' : value).trim();
}

function normalizeProcess(value) {
  const base = clean(value).split(/[\\/]/).pop().toLowerCase();
  return base.replace(/\.exe$/, '');
}

function appTokens(info) {
  const exe = normalizeProcess(info && info.exe);
  const name = normalizeProcess(info && info.name);
  return [exe, name].filter(Boolean);
}

function describeApp(info) {
  if (!info || typeof info !== 'object') return '';
  const name = clean(info.name) || clean(info.exe).split(/[\\/]/).pop() || '';
  const title = clean(info.title).replace(/\s+/g, ' ');
  if (!name && !title) return '';
  const shortTitle = title.length > 60 ? title.slice(0, 57).trimEnd() + '…' : title;
  if (name && shortTitle) return name + ' — ' + shortTitle;
  return name || shortTitle;
}

function matchesRule(rule, info) {
  if (!rule || !info) return false;
  const tokens = appTokens(info);
  const title = clean(info.title).toLowerCase();
  for (const proc of rule.processes || []) {
    if (tokens.includes(normalizeProcess(proc))) return true;
  }
  return (rule.titles || []).some((re) => re.test(title));
}

function detectAppStyle(info) {
  if (!info || typeof info !== 'object') return '';
  const rule = APP_STYLE_RULES.find((item) => matchesRule(item, info));
  return rule ? rule.style : '';
}

function matchesApp(ruleApp, info) {
  const query = clean(ruleApp).toLowerCase();
  if (!query || !info) return false;
  const tokens = appTokens(info);
  const queryBase = normalizeProcess(query);
  if (queryBase && tokens.includes(queryBase)) return true;
  const title = clean(info.title).toLowerCase();
  return !!title && query.length >= 2 && title.includes(query);
}

// Per-app overrides win, then automatic matching (when enabled), then the
// user's manual style. Unknown inputs fall back to the manual style.
function resolveStyle(settings, info) {
  const s = settings || {};
  const manual = STYLES.includes(s.style) ? s.style : 'clean';
  if (!info || typeof info !== 'object') return manual;
  const overrides = Array.isArray(s.appOverrides) ? s.appOverrides : [];
  for (const rule of overrides) {
    if (!rule || !STYLES.includes(rule.style)) continue;
    if (matchesApp(rule.app, info)) return rule.style;
  }
  if (s.appStyles) {
    const detected = detectAppStyle(info);
    if (detected) return detected;
  }
  return manual;
}

module.exports = {
  APP_STYLE_RULES,
  describeApp,
  detectAppStyle,
  matchesApp,
  resolveStyle
};
