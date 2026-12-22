'use strict';

// Offline, rule-based transcript clean-up. Pure functions only so they can be
// unit tested with plain Node. No network, no model, no hidden state.

const FILLERS = /(?:,\s*)?\b(?:um+|uh+|erm+|uhm+|hmm+|mmm+)\b\s*,?\s*/gi;
const REPEAT = /\b([\w'-]+)(\s+\1\b)+/gi;
const BACKTRACK_MARKER = /\s*,?\s*\b(?:actually|no\s+wait|i\s+mean(?:\s+that)?|sorry[, ]+make\s+(?:it|that)|change\s+that\s+to|change\s+(?:it|this)\s+to|make\s+(?:it|that)|no[, ]+i\s+meant|mera\s+matlab\b|uski\s+jagah\b|iski\s+jagah\b|aisa\s+nahi\b|arre\s+nahi\b|arey\s+nahi\b|nahi\s+nahi\b)\b[,\s:–-]*/gi;
const SCRATCH_MARKER = /\b(?:scratch\s+that|delete\s+that|forget\s+that|never\s+mind|nevermind|rehne\s+do|chhodo|chodo|rehne\s+de|jaane\s+do)\b[.,!?]?/i;
const PRESS_ENTER_END = /\bpress\s+enter(?:\s+key)?\b[.!?]?\s*$/i;
const PRESS_ENTER_ANY = /\bpress\s+enter(?:\s+key)?\b/gi;

const PUNCT_WORDS = [
  [/\bnew\s+paragraph\b/gi, '\n\n'],
  [/\bnext\s+paragraph\b/gi, '\n\n'],
  [/\bnew\s+line\b/gi, '\n'],
  [/\bnext\s+line\b/gi, '\n'],
  [/\bline\s+break\b/gi, '\n'],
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
  [/\bhyphen\b/gi, '-'],
  [/\bcomma\b/gi, ','],
  [/\bperiod\b/gi, '.']
];

function applyCommands(text) {
  let s = String(text);
  let enter = false;
  let edits = [];
  if (PRESS_ENTER_END.test(s.trim())) {
    enter = true;
    s = s.trim().replace(PRESS_ENTER_END, '');
  }
  s = s.replace(PRESS_ENTER_ANY, '\n');
  s = s.replace(/\bpress\s+tab\b/gi, '\t');
  for (const [re, rep] of PUNCT_WORDS) s = s.replace(re, rep);
  const cmd = (re, kind) => {
    s = s.replace(re, () => {
      edits.push(kind);
      return ' ';
    });
  };
  cmd(/\b(?:delete|remove|clear)\s+(?:the\s+)?last\s+sentence\b/gi, 'delete_sentence');
  cmd(/\b(?:delete|remove|clear)\s+(?:the\s+)?last\s+word\b/gi, 'delete_word');
  cmd(/\b(?:undo\s+that|undo\s+it)\b/gi, 'undo');
  cmd(/\b(?:start\s+(?:a\s+)?bullet\s+list|start\s+bullets?)\b/gi, 'start_bullets');
  cmd(/\b(?:last\s+word\s+hata\s+do|aakhri\s+shabd\s+hata\s+do)\b/gi, 'delete_word');
  cmd(/\b(?:last\s+sentence\s+hata\s+do|aakhri\s+line\s+hata\s+do)\b/gi, 'delete_sentence');
  return { text: s, enter, edits };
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

function deleteLastWord(text) {
  return String(text).replace(/\s*\S+\s*$/, '').trim();
}

function deleteLastSentence(text) {
  const s = String(text).trim();
  const cut = lastSentenceBoundary(s);
  if (cut < 0) return '';
  const head = s.slice(0, cut + 1).trim();
  const core = head.replace(/[\s.!?]+$/, '');
  const prev = lastSentenceBoundary(core);
  return prev >= 0 ? head.slice(0, prev + 1).trim() : '';
}

function applyEdits(text, edits) {
  let s = String(text);
  for (const edit of edits || []) {
    if (edit === 'delete_word') s = deleteLastWord(s);
    else if (edit === 'delete_sentence') s = deleteLastSentence(s);
    else if (edit === 'undo') s = deleteLastWord(s);
  }
  return finalTrim(s);
}

const NUM_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 6, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
  pehla: 1, pehli: 1, dusra: 2, dusri: 2, teesra: 3, teesri: 3, chautha: 4, chauthi: 4, paanchva: 5, chhatha: 6, saatva: 7, aathva: 8, nauva: 9, dasva: 10
};

function stripListMarker(segment) {
  let s = String(segment || '').trim();
  s = s.replace(/^(?:[-*•]\s+|\d+[.)]\s+)/, '');
  s = s.replace(/^(?:number|step)\s+\d+\b[\s,:-]*/i, '');
  s = s.replace(/^(?:one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|ek|do|teen|char|paanch|panch|chhe|saat|aath|nau|das|pehla|pehli|dusra|dusri|teesra|teesri|chautha|chauthi|paanchva|chhatha|saatva|aathva|nauva|dasva)\b[\s,:.)-]*/i, '');
  s = s.replace(/^(?:next|then|after that|uske baad|phir|aakhir mein|finally|sabse pehle|pehle)\b[\s,:-]*/i, '');
  return s.trim();
}

function parseListItems(text) {
  const s = String(text || '').trim();
  if (!s) return [];
  const byLines = s.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (byLines.length >= 2 && byLines.every((line) => /^(?:[-*•]|\d+[.)])\s+/.test(line))) {
    return byLines.map(stripListMarker).filter(Boolean);
  }
  const marker = '(?:\\d+[.)]|(?:one|two|three|four|five|six|seven|eight|nine|ten|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|ek|do|teen|char|paanch|panch|chhe|saat|aath|nau|das|pehla|pehli|dusra|dusri|teesra|teesri|chautha|chauthi|paanchva|chhatha|saatva|aathva|nauva|dasva|next|then|after that|uske baad|phir|aakhir mein|finally|sabse pehle|pehle)\\b)';
  const re = new RegExp('(?:^|[\\s,;.]\\s*)(' + marker + ')[\\s,:.)-]+', 'gi');
  const matches = [];
  let m;
  while ((m = re.exec(s))) {
    const token = (m[1] || '').toLowerCase().replace(/[.)]$/, '');
    const rest = s.slice(m.index + m[0].length).trim().toLowerCase();
    if (/^(?:line|paragraph|page)\b/.test(rest)) continue;
    matches.push({ index: m.index, end: re.lastIndex, token });
  }
  if (matches.length < 2) return [];
  const lead = s.slice(0, matches[0].index).trim();
  if (lead && !/^(?:here(?:'s| is)?|my list|list|todo|to do|tasks?|steps?)\b/i.test(lead)) return [];
  const strong = matches.filter((x) => /^\d+$/.test(x.token) || Object.prototype.hasOwnProperty.call(NUM_WORDS, x.token)).length;
  if (strong < 2) return [];
  const items = [];
  for (let i = 0; i < matches.length; i++) {
    const body = s.slice(matches[i].end, i + 1 < matches.length ? matches[i + 1].index : s.length);
    const item = stripListMarker(body).replace(/[;,.]+$/g, '').trim();
    if (item) items.push(item);
  }
  return items.length >= 2 ? items : [];
}

function formatSmartList(text) {
  const items = parseListItems(text);
  if (!items.length) return String(text || '');
  return items.map((item, i) => (i + 1) + '. ' + item).join('\n');
}

function applyStyle(text, style) {
  const s = finalTrim(text);
  if (!s) return s;
  const mode = style || 'clean';
  if (mode === 'email') {
    const body = s.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    if (body.length > 1) return body.join('\n\n');
    const parts = s.split(/(?<=[.!?])\s+/).filter(Boolean);
    if (parts.length <= 2) return s;
    const mid = Math.ceil(parts.length / 2);
    return [parts.slice(0, mid).join(' '), parts.slice(mid).join(' ')].filter(Boolean).join('\n\n');
  }
  if (mode === 'chat') return s.replace(/\s*\n+\s*/g, ' ').trim();
  if (mode === 'notes') {
    if (/(^|\n)\s*(?:[-*]|\d+[.)])\s+/.test(s)) return s;
    const parts = s.split(/(?<=[.!?])\s+|\n+/).map((p) => p.trim().replace(/^[-*]\s+/, '')).filter(Boolean);
    if (parts.length <= 1) return '- ' + s;
    return parts.map((p) => '- ' + p).join('\n');
  }
  if (mode === 'prompt') {
    const parts = s.split(/(?<=[.!?])\s+|\n+/).map((p) => p.trim()).filter(Boolean);
    if (parts.length <= 1 || /(^|\n)\s*(?:[-*]|\d+[.)])\s+/.test(s)) return s;
    return ['Task:', ...parts.map((p) => '- ' + p)].join('\n');
  }
  if (mode === 'developer') return formatDeveloper(s);
  return s;
}

function formatDeveloper(text) {
  const s = finalTrim(text);
  if (!s) return s;
  if (/(^|\n)\s*`{3}/.test(s)) return s;
  const blocks = s.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return blocks
    .map((block) => {
      if (/^(?:[-*]|\d+[.)])\s+/m.test(block)) return block;
      const lines = block.split('\n');
      const codeLike = lines.filter((line) => /[{}();=<>[\]]|\b(?:const|let|var|function|def|class|import|from|SELECT|curl|npm|git)\b/.test(line));
      const proseLike = lines.filter((line) => /[.!?]$/.test(line.trim()) && !/[{};]$/.test(line.trim()));
      const strong = /[{};]|=>|\b(?:const|let|var|function|def|class|import|SELECT|curl|npm|git)\b/.test(block);
      const isCode = codeLike.length > 0 && strong && (lines.length >= 2 || !proseLike.length);
      return isCode ? '```\n' + block.trim() + '\n```' : block;
    })
    .join('\n\n');
}

function cleanText(raw, options) {
  const o = Object.assign(
    {
      mode: 'clean',
      style: 'clean',
      dictionary: [],
      snippets: [],
      commands: true,
      fillers: true,
      capitalize: true,
      english: true,
      smartList: true
    },
    options || {}
  );

  const original = String(raw == null ? '' : raw).replace(/\r/g, '').trim();
  if (!original) return { text: '', enter: false, edits: [] };
  if (o.mode === 'raw' || o.style === 'raw') {
    return { text: original.replace(/\s+/g, ' '), enter: false, edits: [] };
  }

  let s = original;
  let enter = false;
  let edits = [];

  if (o.commands) {
    const c = applyCommands(s);
    s = c.text;
    enter = c.enter;
    edits = c.edits || [];
  }
  s = applyBacktracks(s);
  if (o.fillers) s = removeFillers(s);
  s = dropRepeatedWords(s);
  s = tidy(s);
  if (o.smartList) s = formatSmartList(s);
  if (o.capitalize) s = capitalizeSentences(s, o.english);
  s = applyDictionary(s, o.dictionary);
  s = applySnippets(s, o.snippets);
  s = finalTrim(s);
  if (edits.length) s = applyEdits(s, edits);
  if (o.style && o.style !== 'clean') s = applyStyle(s, o.style);

  return { text: s, enter, edits };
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
  applySnippets,
  parseListItems,
  formatSmartList,
  applyEdits,
  applyStyle
};
