'use strict';

const { STYLES, OUTPUT_LANGUAGES, normalizeWritingStyle } = require('./config');

const BROWSER_PROCESSES = new Set([
  'chrome', 'msedge', 'firefox', 'brave', 'opera', 'vivaldi', 'arc', 'chromium', 'librewolf', 'floorp', 'waterfox'
]);

// Terminal emulators and console hosts that expect Ctrl+Shift+V instead of
// Ctrl+V. Shells hosted by Windows Terminal usually report the terminal's
// process; the shell names cover legacy console and standalone windows.
const TERMINAL_PROCESSES = new Set([
  'windowsterminal', 'wt', 'openconsole', 'conhost', 'cmd', 'powershell', 'pwsh',
  'mintty', 'git-bash', 'bash', 'wsl', 'wslhost', 'alacritty', 'kitty', 'wezterm',
  'wezterm-gui', 'hyper', 'tabby', 'terminus', 'putty', 'puttytel', 'mobaxterm',
  'xshell', 'securecrt', 'ttermpro'
]);

// Built-in context profiles. Matching uses only the local process name and
// window title supplied by the helper; nothing about the window leaves Yapp.
// Browser windows are only classified when the title names a known web app.
const APP_CONTEXT_RULES = [
  {
    profile: 'notion',
    style: 'notes',
    label: 'Notion',
    processes: ['notion'],
    titles: [/\bnotion\b/i],
    browserTitles: [/\bnotion\b/i]
  },
  {
    profile: 'obsidian',
    style: 'notes',
    label: 'Obsidian',
    processes: ['obsidian'],
    titles: [/\bobsidian\b/i],
    browserTitles: [/\bobsidian\b/i]
  },
  {
    profile: 'instagram',
    style: 'chat',
    label: 'Instagram',
    processes: ['instagram'],
    titles: [/\binstagram\b/i],
    browserTitles: [/\binstagram\b/i]
  },
  {
    profile: 'whatsapp',
    style: 'chat',
    label: 'WhatsApp',
    processes: ['whatsapp'],
    titles: [/\bwhatsapp\b/i],
    browserTitles: [/\bwhatsapp\b/i]
  },
  {
    profile: 'telegram',
    style: 'chat',
    label: 'Telegram',
    processes: ['telegram'],
    titles: [/\btelegram\b/i],
    browserTitles: [/\btelegram\b/i]
  },
  {
    profile: 'chatgpt',
    style: 'prompt',
    label: 'ChatGPT',
    processes: ['chatgpt'],
    titles: [/\bchatgpt\b/i],
    browserTitles: [/\bchatgpt\b/i],
    excludeTitles: [/google search/i, /bing search/i, /duckduckgo/i]
  },
  {
    profile: 'claude',
    style: 'prompt',
    label: 'Claude',
    processes: ['claude'],
    titles: [/\bclaude\b/i],
    browserTitles: [/\bclaude\b/i],
    excludeTitles: [/google search/i, /bing search/i, /duckduckgo/i]
  },
  {
    profile: 'gemini',
    style: 'prompt',
    label: 'Gemini',
    processes: ['gemini'],
    titles: [/\bgemini\b/i],
    browserTitles: [/\bgemini\b/i],
    excludeTitles: [/google search/i, /bing search/i, /duckduckgo/i]
  },
  {
    profile: 'prompt',
    style: 'prompt',
    label: 'AI chat',
    processes: ['perplexity', 'copilot', 'grok', 'ollama', 'lmstudio', 'lm studio', 'jan', 'character.ai'],
    titles: [/\bperplexity\b/i, /\bcopilot\b/i, /\bgrok\b/i, /\bdeepseek\b/i, /\bopenrouter\b/i, /\bai chat\b/i, /\bnew chat\b/i],
    browserTitles: [/\bperplexity\b/i, /\bcopilot\b/i, /\bgrok\b/i, /\bdeepseek\b/i, /\bopenrouter\b/i],
    excludeTitles: [/google search/i, /bing search/i, /duckduckgo/i]
  },
  {
    profile: 'gmail',
    style: 'email',
    label: 'Gmail',
    processes: [],
    titles: [],
    browserTitles: [/\bgmail\b/i],
    excludeTitles: [/google search/i, /bing search/i]
  },
  {
    profile: 'outlook',
    style: 'email',
    label: 'Outlook',
    processes: ['outlook', 'olk'],
    titles: [/\boutlook\b/i],
    browserTitles: [/\boutlook\b/i],
    excludeTitles: [/google search/i, /bing search/i]
  },
  {
    profile: 'developer',
    style: 'developer',
    label: 'Editor or terminal',
    processes: ['code', 'cursor', 'windsurf', 'zed', 'devenv', 'idea64', 'webstorm64', 'pycharm64', 'goland64', 'rider64', 'clion64', 'studio64', 'sublime_text', 'notepad++', 'vim', 'nvim', 'emacs', 'windowsterminal', 'wt', 'powershell', 'pwsh', 'cmd', 'conhost', 'mintty', 'git-bash', 'postman', 'insomnia', 'docker desktop', 'github desktop'],
    titles: [/\bvisual studio\b/i, /\bvs ?code\b/i, /\bterminal\b/i, /\bwindows powershell\b/i, /\bcommand prompt\b/i, /\bgithub desktop\b/i, /\bdocker desktop\b/i],
    browserTitles: [/\bvscode\.dev\b/i, /\bgithub\.dev\b/i, /\bcodespaces\b/i, /\bstackblitz\b/i]
  },
  {
    profile: 'text',
    style: 'clean',
    label: 'Plain text',
    processes: ['notepad', 'wordpad'],
    titles: [/\bnotepad\b/i, /\bwordpad\b/i]
  },
  {
    profile: 'email',
    style: 'email',
    label: 'Email',
    processes: ['thunderbird', 'spark', 'mailspring', 'em client', 'emclient', 'superhuman'],
    titles: [/\binbox\b/i, /\bnew message\b/i, /\bre: /i, /\bmail\b/i]
  },
  {
    profile: 'chat',
    style: 'chat',
    label: 'Chat',
    processes: ['discord', 'slack', 'teams', 'ms-teams', 'signal', 'messenger', 'skype', 'line', 'wechat', 'google-chat', 'zulip', 'element', 'mattermost'],
    titles: [/discord/i, /slack/i, /microsoft teams/i, /\bsignal\b/i, /messenger/i]
  },
  {
    profile: 'notes',
    style: 'notes',
    label: 'Notes',
    processes: ['logseq', 'onenote', 'joplin', 'evernote', 'keep', 'bear', 'craft', 'roam', 'typora', 'simplenote', 'xmind', 'sticky notes'],
    titles: [/logseq/i, /onenote/i, /\bnotes?\b/i]
  }
];

const APP_STYLE_RULES = APP_CONTEXT_RULES;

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

function isBrowser(info) {
  return appTokens(info).some((token) => BROWSER_PROCESSES.has(token));
}

function isTerminal(info) {
  if (!info || typeof info !== 'object') return false;
  if (appTokens(info).some((token) => TERMINAL_PROCESSES.has(token))) return true;
  if (isBrowser(info)) return false;
  const title = clean(info.title).toLowerCase().replace(/^administrator:\s*/, '');
  if (!title) return false;
  return /^(?:windows powershell|command prompt|powershell|pwsh|cmd)\b/.test(title)
    || /\b(?:mintty|windows terminal)\b/.test(title);
}

// Ctrl+Shift+V is the paste binding terminals and consoles reliably accept.
function pasteShortcutFor(info) {
  return isTerminal(info) ? 'ctrl-shift-v' : 'ctrl-v';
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
  const processHit = (rule.processes || []).some((proc) => tokens.includes(normalizeProcess(proc)));
  if (processHit) return true;
  if (!title) return false;
  if ((rule.excludeTitles || []).some((re) => re.test(title))) return false;
  const titles = isBrowser(info) ? rule.browserTitles || [] : rule.titles || [];
  return titles.some((re) => re.test(title));
}

const WRITING_STYLE_TO_INTERNAL = {
  natural: 'clean',
  casual: 'chat',
  professional: 'email',
  notes: 'notes',
  prompt: 'prompt',
  developer: 'developer',
  raw: 'raw'
};

const STYLE_AUTO_POLICY = {
  clean: { outputLanguage: 'preserve', writingStyle: 'natural' },
  email: { outputLanguage: 'english', writingStyle: 'professional' },
  chat: { outputLanguage: 'preserve', writingStyle: 'casual' },
  notes: { outputLanguage: 'preserve', writingStyle: 'notes' },
  prompt: { outputLanguage: 'english', writingStyle: 'prompt' },
  developer: { outputLanguage: 'preserve', writingStyle: 'developer' },
  raw: { outputLanguage: 'preserve', writingStyle: 'raw' }
};

const PROFILE_AUTO_POLICY = {
  notion: { outputLanguage: 'preserve', writingStyle: 'notes' },
  gmail: { outputLanguage: 'english', writingStyle: 'professional' },
  outlook: { outputLanguage: 'english', writingStyle: 'professional' },
  email: { outputLanguage: 'english', writingStyle: 'professional' },
  chatgpt: { outputLanguage: 'english', writingStyle: 'prompt' },
  claude: { outputLanguage: 'english', writingStyle: 'prompt' },
  gemini: { outputLanguage: 'english', writingStyle: 'prompt' },
  prompt: { outputLanguage: 'english', writingStyle: 'prompt' },
  whatsapp: { outputLanguage: 'preserve', writingStyle: 'casual' },
  instagram: { outputLanguage: 'preserve', writingStyle: 'casual' },
  discord: { outputLanguage: 'preserve', writingStyle: 'casual' },
  telegram: { outputLanguage: 'preserve', writingStyle: 'casual' },
  chat: { outputLanguage: 'preserve', writingStyle: 'casual' },
  developer: { outputLanguage: 'preserve', writingStyle: 'developer' }
};

function detectAppContext(info) {
  if (!info || typeof info !== 'object') return null;
  const rule = APP_CONTEXT_RULES.find((item) => matchesRule(item, info));
  if (!rule) return null;
  return {
    style: rule.style,
    profile: rule.profile,
    label: rule.label,
    source: 'auto'
  };
}

function normalizeOverrideRule(rule) {
  if (!rule || typeof rule !== 'object') return null;
  return {
    app: rule.app,
    language: OUTPUT_LANGUAGES.includes(rule.language) ? rule.language : 'auto',
    style: normalizeWritingStyle(rule.style) || 'auto'
  };
}

function resolveAppPolicy(settings, info) {
  const s = settings && typeof settings === 'object' ? settings : {};
  const hasInfo = !!info && typeof info === 'object';
  const rule = hasInfo ? APP_CONTEXT_RULES.find((item) => matchesRule(item, info)) || null : null;
  const override = hasInfo
    ? (Array.isArray(s.appOverrides) ? s.appOverrides : [])
      .map(normalizeOverrideRule)
      .find((candidate) => candidate && matchesApp(candidate.app, info)) || null
    : null;
  const detectedPolicy = rule
    ? PROFILE_AUTO_POLICY[rule.profile] || STYLE_AUTO_POLICY[rule.style] || STYLE_AUTO_POLICY.clean
    : STYLE_AUTO_POLICY.clean;
  const globalLanguage = OUTPUT_LANGUAGES.includes(s.outputLanguage) ? s.outputLanguage : 'auto';
  const globalWritingStyle = normalizeWritingStyle(s.writingStyle) || 'auto';

  function choose(field, overrideValue, globalValue, autoValue) {
    if (override) {
      if (overrideValue && overrideValue !== 'auto') return { value: overrideValue, source: 'override' };
      return { value: autoValue, source: rule ? 'auto' : 'manual' };
    }
    if (globalValue !== 'auto') return { value: globalValue, source: 'global' };
    return { value: autoValue, source: rule ? 'auto' : 'manual' };
  }

  const language = choose('language', override && override.language, globalLanguage, detectedPolicy.outputLanguage);
  const writingStyle = choose('style', override && override.style, globalWritingStyle, detectedPolicy.writingStyle);
  const style = WRITING_STYLE_TO_INTERNAL[writingStyle.value] || 'clean';
  let profile = profileForStyle(style);
  if (rule && profileForStyle(rule.style) === style) profile = rule.profile;
  let source = 'manual';
  if (override) source = 'override';
  else if (rule && (language.source === 'auto' || writingStyle.source === 'auto')) source = 'auto';
  const label = override ? override.app : rule ? rule.label : '';

  return {
    style,
    profile,
    label: label || '',
    source,
    outputLanguage: language.value,
    writingStyle: writingStyle.value,
    languageSource: language.source,
    writingStyleSource: writingStyle.source
  };
}

function detectAppStyle(info) {
  const context = detectAppContext(info);
  return context ? context.style : '';
}

function profileForStyle(style) {
  return STYLES.includes(style) ? style : 'clean';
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

// Per-app overrides win, then automatic context matching (when enabled),
// then the user's manual style. Unknown browser windows keep the manual style.
function resolveContext(settings, info) {
  const s = settings || {};
  const manual = STYLES.includes(s.style) ? s.style : 'clean';
  const fallback = { style: manual, profile: profileForStyle(manual), source: 'manual', label: '' };
  if (!info || typeof info !== 'object') return fallback;
  const overrides = Array.isArray(s.appOverrides) ? s.appOverrides : [];
  for (const rule of overrides) {
    if (!rule) continue;
    const normalized = normalizeWritingStyle(rule.style);
    const style = normalized && normalized !== 'auto' ? WRITING_STYLE_TO_INTERNAL[normalized] : '';
    if (!style || !STYLES.includes(style)) continue;
    if (matchesApp(rule.app, info)) {
      return { style, profile: profileForStyle(style), source: 'override', label: rule.app };
    }
  }
  if (s.appStyles) {
    const detected = detectAppContext(info);
    if (detected) return detected;
  }
  return fallback;
}

function resolveStyle(settings, info) {
  return resolveContext(settings, info).style;
}

module.exports = {
  BROWSER_PROCESSES,
  TERMINAL_PROCESSES,
  APP_CONTEXT_RULES,
  APP_STYLE_RULES,
  describeApp,
  detectAppContext,
  detectAppStyle,
  resolveAppPolicy,
  matchesApp,
  profileForStyle,
  isBrowser,
  isTerminal,
  pasteShortcutFor,
  resolveContext,
  resolveStyle
};
