'use strict';

// Offline, rule-based transcript clean-up. Pure functions only so they can be
// unit tested with plain Node. No network, no model, no hidden state.

const FILLERS = /(?:,\s*)?\b(?:um+|uh+|erm+|uhm+|hmm+|mmm+)\b\s*,?\s*/gi;
const REPEAT = /\b([\w'-]+)(\s+\1\b)+/gi;
const BACKTRACK_MARKER = /\s*,?\s*\b(?:actually|no\s+wait|i\s+mean(?:\s+that)?)\b[,\s]+/gi;
const SCRATCH_MARKER = /\b(?:scratch\s+that|delete\s+that)\b[.,!?]?/i;
const PRESS_ENTER_END = /\bpress\s+enter(?:\s+key)?\b[.!?]?\s*$/i;
const PRESS_ENTER_ANY = /\bpress\s+enter(?:\s+key)?\b/gi;

const PUNCT_WORDS = [
  [/\bnew\s+paragraph\b/gi, '\n\n'],
  [/\bnew\s+line\b/gi, '\n'],
  [/\bexclamation\s+(?:mark|point)\b/gi, '!'],
  [/\bquestion\s+mark\b/gi, '?'],
  [/\bfull\s+stop\b/gi, '.'],
  [/\bopen\s+parenthesis\b/gi, ' ('],
  [/\bopen\s+paren\b/gi, ' ('],
  [/\bclose\s+parenthesis\b/gi, ') '],
  [/\bclose\s+paren\b/gi, ') '],
  [/\bopen\s+square\s+bracket\b/gi, ' ['],
  [/\bclose\s+square\s+bracket\b/gi, '] '],
  [/\bopen\s+bracket\b/gi, ' ['],
  [/\bclose\s+bracket\b/gi, '] '],
  [/\bopen\s+brace\b/gi, ' {'],
  [/\bclose\s+brace\b/gi, '} '],
  [/\bopen\s+quote\b/gi, ' "'],
  [/\bclose\s+quote\b/gi, '" '],
  [/\bellipsis\b/gi, '...'],
  [/\bsemicolon\b/gi, ';'],
  [/\bcolon\b/gi, ':'],
  [/\bdash\b/gi, ' - '],
  [/\bcomma\b/gi, ','],
  [/\bperiod\b/gi, '.']
];

function applyCommands(text) {
  let s = String(text);
  let enter = false;
  if (PRESS_ENTER_END.test(s.trim())) {
    enter = true;
    s = s.trim().replace(PRESS_ENTER_END, '');
  }
  s = s.replace(PRESS_ENTER_ANY, '\n');
  s = s.replace(/\bpress\s+tab\b/gi, '\t');
  for (const [re, rep] of PUNCT_WORDS) s = s.replace(re, rep);
  return { text: s, enter };
}

function removeLastWords(str, count) {
  let s = String(str).replace(/[\s,]+$/, '').trimEnd();
  for (let i = 0; i < count; i++) s = s.replace(/\s*\S+$/, '');
  return s.trimEnd();
}

function stripWordEdges(word) {
  return String(word || '').replace(/^[^\w]+|[^\w]+$/g, '').toLowerCase();
}

function lastSentenceBoundary(text) {
  for (let i = text.length - 1; i >= 0; i--) {
    const ch = text[i];
    if (ch === '\n') return i;
    if ((ch === '.' || ch === '!' || ch === '?') && (i === text.length - 1 || /\s/.test(text[i + 1]))) return i;
  }
  return -1;
}

// "scratch that" / "delete that" removes the sentence being spoken, or the
// previous full sentence when the marker follows a sentence end.
function applyScratch(text) {
  let s = String(text);
  let guard = 0;
  while (guard++ < 40) {
    SCRATCH_MARKER.lastIndex = 0;
    const m = SCRATCH_MARKER.exec(s);
    if (!m) break;

    const before = s.slice(0, m.index);
    const after = s.slice(m.index + m[0].length).replace(/^\s*[,.]?\s*/, '');
    const boundary = lastSentenceBoundary(before);
    const head = boundary >= 0 ? before.slice(0, boundary + 1) : '';
    const tail = boundary >= 0 ? before.slice(boundary + 1) : before;

    let kept;
    if (/[^\s,]/.test(tail)) {
      kept = head;
    } else {
      const core = head.replace(/[\s.!?]+$/, '');
      const prev = lastSentenceBoundary(core);
      kept = prev >= 0 ? head.slice(0, prev + 1) : '';
    }
    s = [kept.trim(), after].filter(Boolean).join(' ');
  }
  return s;
}

function applyBacktracks(text) {
  let s = applyScratch(text);
  let guard = 0;
  while (guard++ < 40) {
    BACKTRACK_MARKER.lastIndex = 0;
    const m = BACKTRACK_MARKER.exec(s);
    if (!m) break;

    const before = s.slice(0, m.index);
    const afterTrim = s.slice(m.index + m[0].length).replace(/^\s+/, '');

    let sentStart = 0;
    const boundary = /[.!?\n]/g;
    let bm;
    while ((bm = boundary.exec(before)) !== null) sentStart = bm.index + 1;

    const head = before.slice(0, sentStart);
    const sent = before.slice(sentStart).replace(/^[\s,]+/, '');
    const beforeWords = sent.split(/\s+/).filter(Boolean);
    const afterWords = afterTrim.split(/\s+/).filter(Boolean);

    if (beforeWords.length === 0) {
      s = [head.trim(), afterTrim].filter(Boolean).join(' ');
      continue;
    }
    if (afterWords.length === 0) {
      s = before.replace(/[\s,]+$/, '');
      continue;
    }

    const firstAfter = stripWordEdges(afterWords[0]);
    let removeCount = 1;
    if (beforeWords.length >= 2) {
      const secondLast = stripWordEdges(beforeWords[beforeWords.length - 2]);
      if (firstAfter && secondLast === firstAfter) removeCount = 2;
    }

    const kept = removeLastWords(sent, removeCount);
    const left = [head.trim(), kept].filter(Boolean).join(' ');
    s = [left, afterTrim].filter(Boolean).join(' ');
  }
  return s;
}

function removeFillers(text) {
  return String(text).replace(FILLERS, ' ').replace(/,\s*,+/g, ',').replace(/^\s*,\s*/, '');
}

function dropRepeatedWords(text) {
  return String(text).replace(REPEAT, '$1');
}

function tidy(text) {
  let s = String(text).replace(/\r/g, '');
  s = s
    .split('\n')
    .map((line) =>
      line
        .replace(/[ \t]+/g, ' ')
        .replace(/[ \t]+([,.?!;:])/g, '$1')
        .replace(/([,;:!?])(?=[A-Za-z0-9])/g, '$1 ')
        .trim()
    )
    .join('\n');
  s = s.replace(/\n{3,}/g, '\n\n');
  s = s.replace(/\s+([)\]}"])/g, '$1');
  s = s.replace(/([(\[{"])\s+/g, '$1');
  s = s.replace(/[ \t]+([,.?!;:])/g, '$1');
  s = s.replace(/,\s*$/g, '');
  s = s.replace(/^[ \t]+/gm, '');
  return s.trim();
}

function capitalizeSentences(text, english) {
  let s = String(text).replace(/(^|[.!?]\s+|\n+)([a-z])/g, (m, pre, ch) => pre + ch.toUpperCase());
  if (english) s = s.replace(/\bi\b/g, 'I');
  return s;
}

function escapeRe(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function phraseRegex(phrase) {
  const parts = String(phrase).trim().split(/\s+/).filter(Boolean).map(escapeRe);
  return new RegExp('(?<![\\w])' + parts.join('\\s+') + '(?![\\w])', 'gi');
}

function applyDictionary(text, dictionary) {
  let s = String(text);
  for (const item of dictionary || []) {
    const from = String(item && item.from != null ? item.from : '').trim();
    if (!from) continue;
    const to = item.to == null ? '' : String(item.to);
    s = s.replace(phraseRegex(from), () => to);
  }
  return s;
}

function applySnippets(text, snippets) {
  let s = String(text);
  const list = (snippets || []).slice().sort((a, b) => String((b && b.trigger) || '').length - String((a && a.trigger) || '').length);
  for (const item of list) {
    const trigger = String(item && item.trigger != null ? item.trigger : '').trim();
    if (!trigger) continue;
    const to = item.text == null ? '' : String(item.text);
    s = s.replace(phraseRegex(trigger), () => to);
  }
  return s;
}

function finalTrim(text) {
  return String(text)
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function cleanText(raw, options) {
  const o = Object.assign(
    {
      mode: 'clean',
      dictionary: [],
      snippets: [],
      commands: true,
      fillers: true,
      capitalize: true,
      english: true
    },
    options || {}
  );

  const original = String(raw == null ? '' : raw).replace(/\r/g, '').trim();
  if (!original) return { text: '', enter: false };
  if (o.mode === 'raw') return { text: original.replace(/\s+/g, ' '), enter: false };

  let s = original;
  let enter = false;

  if (o.commands) {
    const c = applyCommands(s);
    s = c.text;
    enter = c.enter;
  }
  s = applyBacktracks(s);
  if (o.fillers) s = removeFillers(s);
  s = dropRepeatedWords(s);
  s = tidy(s);
  if (o.capitalize) s = capitalizeSentences(s, o.english);
  s = applyDictionary(s, o.dictionary);
  s = applySnippets(s, o.snippets);
  s = finalTrim(s);

  return { text: s, enter };
}

module.exports = {
  cleanText,
  applyCommands,
  applyScratch,
  applyBacktracks,
  removeFillers,
  dropRepeatedWords,
  tidy,
  capitalizeSentences,
  applyDictionary,
  applySnippets
};
