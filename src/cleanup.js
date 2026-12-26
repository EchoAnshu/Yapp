'use strict';

// Offline, rule-based transcript clean-up. Pure functions only so they can be
// unit tested with plain Node. No network, no model, no hidden state.

const FILLERS = /(?:,\s*)?\b(?:um+|uh+|erm+|uhm+|hmm+|mmm+)\b\s*,?\s*/gi;
const REPEAT = /\b([\w'-]+)(\s+\1\b)+/gi;
const BACKTRACK_MARKER = /\s*,?\s*\b(?:(?:no|nahi|na)\s*,?\s+(?:make\s+(?:it|that|them)|change\s+(?:it|that|this)\s+to|i\s+meant?)|actually|no\s+wait|i\s+mean(?:\s+that)?|sorry[, ]+make\s+(?:it|that)|change\s+that\s+to|change\s+(?:it|this)\s+to|make\s+(?:it|that|them)|no[, ]+i\s+meant|mera\s+matlab\b|uski\s+jagah\b|iski\s+jagah\b|aisa\s+nahi\b|arre\s+nahi\b|arey\s+nahi\b|nahi\s+nahi\b)\b[,\s:–-]*/gi;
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
  let searchFrom = 0;
  let guard = 0;
  while (guard++ < 40) {
    BACKTRACK_MARKER.lastIndex = searchFrom;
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

    const onlyIntroWord = beforeWords.length === 1 && /^(?:actually|no|sorry)$/i.test(stripWordEdges(beforeWords[0]));
    if (beforeWords.length === 0 || onlyIntroWord) {
      // Preserve list-item backtracking (e.g. "3. Milk. Actually, make it strawberry")
      // so the state-aware list parser can replace the item itself.
      if (/\n/.test(before) || /(?:^|\s)(?:\d+[.)]|[A-Za-z][.)]|[-*•])\s+/.test(before)) {
        searchFrom = m.index + m[0].length;
        continue;
      }
      if (beforeWords.length === 0) {
        s = [head.trim(), afterTrim].filter(Boolean).join(' ');
        searchFrom = 0;
        continue;
      }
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
  // Normalize ASR missing space between a word-final period and the next sentence
  // (e.g. "Honey.Make") and between "No." and a digit ("No.1"), without touching
  // decimals, versions, or file extensions.
  s = s.replace(/\b(no)\.(\d+)\b/gi, '$1. $2');
  s = s.replace(/([a-z0-9])\.([A-Z][a-z]+)/g, '$1. $2');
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
  s = s.replace(/(^|\n)(\s*(?:[-*•]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+))([a-z])/g, (m, pre, mark, ch) => pre + mark + ch.toUpperCase());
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

function sortedSnippets(snippets) {
  return (snippets || []).slice().sort((a, b) => String((b && b.trigger) || '').length - String((a && a.trigger) || '').length);
}

function applySnippets(text, snippets) {
  let s = String(text);
  for (const item of sortedSnippets(snippets)) {
    const trigger = String(item && item.trigger != null ? item.trigger : '').trim();
    if (!trigger) continue;
    const to = item.text == null ? '' : String(item.text);
    s = s.replace(phraseRegex(trigger), () => to);
  }
  return s;
}

function protectSnippets(text, snippets) {
  let s = String(text);
  const slots = [];
  for (const item of sortedSnippets(snippets)) {
    const trigger = String(item && item.trigger != null ? item.trigger : '').trim();
    if (!trigger) continue;
    const to = item.text == null ? '' : String(item.text);
    s = s.replace(phraseRegex(trigger), () => {
      const token = '[[YAPP_SNIPPET_' + (slots.length + 1) + ']]';
      slots.push({ token, text: to });
      return token;
    });
  }
  return { text: s, slots };
}

function restoreSnippets(text, slots) {
  let s = String(text);
  let ok = true;
  for (const slot of slots || []) {
    if (!s.includes(slot.token)) {
      ok = false;
      continue;
    }
    s = s.replace(new RegExp(escapeRe(slot.token), 'g'), () => slot.text);
  }
  return { text: s, ok };
}

function extractTrailingEnter(text) {
  const s = String(text == null ? '' : text).replace(/\r/g, '').trim();
  if (PRESS_ENTER_END.test(s)) return { text: s.replace(PRESS_ENTER_END, '').trim(), enter: true };
  return { text: s, enter: false };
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
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  thirty: 30,
  first: 1, firstly: 1, second: 2, secondly: 2, third: 3, thirdly: 3, fourth: 4, fourthly: 4,
  fifth: 5, fifthly: 5, sixth: 6, sixthly: 6, seventh: 7, seventhly: 7, eighth: 8, eighthly: 8,
  ninth: 9, ninthly: 9, tenth: 10, tenthly: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15,
  sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, paach: 5,
  chhe: 6, che: 6, chah: 6, chheh: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, das: 10,
  gyarah: 11, barah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnees: 19, bees: 20,
  pehla: 1, pehli: 1, pehle: 1, pahla: 1, pahli: 1, pahle: 1, pehala: 1, pehali: 1,
  dusra: 2, dusri: 2, dusre: 2, dusara: 2, dusari: 2,
  doosra: 2, doosri: 2, doosre: 2, doosara: 2, doosari: 2,
  teesra: 3, teesri: 3, teesre: 3, teesara: 3, teesari: 3,
  tisra: 3, tisri: 3, tisre: 3, tisara: 3, tisari: 3,
  chautha: 4, chauthi: 4, chauthe: 4, chaute: 4, chautay: 4, chawtha: 4, chawthi: 4, chawthe: 4, chawte: 4,
  chotha: 4, chothi: 4, chothe: 4, chote: 4, chotay: 4, chavtha: 4, chavthi: 4, chavthe: 4,
  paanchva: 5, paanchvi: 5, paanchve: 5, paanchwa: 5, paanchwi: 5, paanchwe: 5, paanchava: 5, paanchavi: 5, paanchav: 5,
  panchva: 5, panchvi: 5, panchve: 5, panchwa: 5, panchwi: 5, panchwe: 5, panchava: 5, panchavi: 5, panchav: 5,
  pachva: 5, pachvi: 5, pachwa: 5, pachwi: 5,
  chhatha: 6, chhathi: 6, chhathe: 6, chhate: 6, chhata: 6, chhati: 6, chhatta: 6, chhatti: 6, chhatte: 6,
  chhathva: 6, chhathvi: 6, chhathwa: 6, chhathwi: 6, chhatva: 6, chhatvi: 6,
  saatva: 7, saatvi: 7, saatve: 7, saatwa: 7, saatwi: 7, saatwe: 7, saatava: 7, saatavi: 7,
  satva: 7, satvi: 7, satve: 7, satwa: 7, satwi: 7, satwe: 7,
  aathva: 8, aathvi: 8, aathve: 8, aathwa: 8, aathwi: 8, aathwe: 8, aathava: 8, aathavi: 8,
  athva: 8, athvi: 8, athve: 8, athwa: 8, athwi: 8, athwe: 8,
  nauva: 9, nauvi: 9, nauve: 9, nauwa: 9, nauwi: 9, nauwe: 9,
  nava: 9, navi: 9, nave: 9, nawa: 9, nawi: 9, nawe: 9, nauava: 9, nauavi: 9,
  dasva: 10, dasvi: 10, dasve: 10, daswa: 10, daswi: 10, daswe: 10, dasava: 10, dasavi: 10
};

const ORDINAL_NUM_WORDS = new Set([
  'first', 'firstly', 'second', 'secondly', 'third', 'thirdly', 'fourth', 'fourthly',
  'fifth', 'fifthly', 'sixth', 'sixthly', 'seventh', 'seventhly', 'eighth', 'eighthly',
  'ninth', 'ninthly', 'tenth', 'tenthly',
  'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth',
  'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth', 'thirtieth',
  'pehla', 'pehli', 'pahla', 'pahli', 'pehala', 'pehali',
  'dusra', 'dusri', 'dusre', 'dusara', 'dusari', 'doosra', 'doosri', 'doosre', 'doosara', 'doosari',
  'teesra', 'teesri', 'teesre', 'teesara', 'teesari', 'tisra', 'tisri', 'tisre', 'tisara', 'tisari',
  'chautha', 'chauthi', 'chauthe', 'chaute', 'chautay', 'chawtha', 'chawthi', 'chawthe', 'chawte',
  'chotha', 'chothi', 'chothe', 'chote', 'chotay', 'chavtha', 'chavthi', 'chavthe',
  'paanchva', 'paanchvi', 'paanchve', 'paanchwa', 'paanchwi', 'paanchwe', 'paanchava', 'paanchavi', 'paanchav',
  'panchva', 'panchvi', 'panchve', 'panchwa', 'panchwi', 'panchwe', 'panchava', 'panchavi', 'panchav',
  'pachva', 'pachvi', 'pachwa', 'pachwi',
  'chhatha', 'chhathi', 'chhathe', 'chhate', 'chhata', 'chhati', 'chhatta', 'chhatti', 'chhatte',
  'chhathva', 'chhathvi', 'chhathwa', 'chhathwi', 'chhatva', 'chhatvi',
  'saatva', 'saatvi', 'saatve', 'saatwa', 'saatwi', 'saatwe', 'saatava', 'saatavi',
  'satva', 'satvi', 'satve', 'satwa', 'satwi', 'satwe',
  'aathva', 'aathvi', 'aathve', 'aathwa', 'aathwi', 'aathwe', 'aathava', 'aathavi',
  'athva', 'athvi', 'athve', 'athwa', 'athwi', 'athwe',
  'nauva', 'nauvi', 'nauve', 'nauwa', 'nauwi', 'nauwe', 'nava', 'navi', 'nave', 'nawa', 'nawi', 'nawe', 'nauava', 'nauavi',
  'dasva', 'dasvi', 'dasve', 'daswa', 'daswi', 'daswe', 'dasava', 'dasavi'
]);

const NUM_WORD_PATTERN = Object.keys(NUM_WORDS).sort((a, b) => b.length - a.length).join('|');
const NUMERIC_ORDINAL = '\\d+(?:st|nd|rd|th)';
const COMPOUND_NUM_WORD = '(?:twenty|thirty)[-\\s]+(?:' + Object.keys(NUM_WORDS).filter((k) => NUM_WORDS[k] >= 1 && NUM_WORDS[k] <= 9).join('|') + ')';
const PREFIXED_MARKER = '(?:number|step|point|item)\\s+(?:' + NUMERIC_ORDINAL + '|\\d+|' + COMPOUND_NUM_WORD + '|' + NUM_WORD_PATTERN + ')';
const BULLET_MARKER = '(?:next\\s+)?bullet(?:\\s+point)?';
const CONNECTOR_MARKER = 'next\\s+(?:point|item|step)|first\\s+of\\s+all|after\\s+that|sabse\\s+(?:peh|pah)le|(?:us|is)ke\\s+baad|aakhir\\s+(?:mein|me)|last\\s+(?:mein|me)|(?:peh|pah)le|next|then|lastly|finally|phir|fir|agla|agli|agle|aakhri';
const ALPHA_MARKER = '[A-Za-z][.)]';

const LIST_LEAD_ACTION =
  '(?:please\\s+)?(?:make|create|write|give(?:\\s+me)?|prepare|start|add|take)\\s+' +
    '(?:(?:a|an|and|the|my)\\s+)?' +
    '(?:(?:numbered|number|bullet(?:ed)?|alphabet(?:ical)?|shopping|grocery|daily|quick|task|to[\\s-]?do|todo|check)\\s+)?' +
    '(?:list|checklist|check\\s+list|bullets?|bullet\\s+points?|points?|tasks?|steps?|to[\\s-]?do|todo)' +
    '(?:\\s+(?:of|for)\\s+(?:[A-Za-z]+\\s+){0,2}[A-Za-z]+)?';

const LIST_LEAD_HINGLISH =
  '(?:(?:ek|please|mujhe|ye|yeh|ab)\\s+)*' +
    '(?:(?:numbered|number|bullet(?:ed)?|shopping|grocery|daily|task|to[\\s-]?do|todo)\\s+)?' +
    '(?:list|checklist|bullets?|bullet\\s+points?|points?)\\s+' +
    '(?:banao|bana\\s*do|bana|likho|likh\\s*do|likh|de\\s*do|dedo|mein\\s+likho|me\\s+likho|mein\\s+banao|me\\s+banao)';

const LIST_LEAD_PHRASE =
  '(?:' +
    LIST_LEAD_ACTION +
    '|' + LIST_LEAD_HINGLISH +
    '|' +
    '(?:(?:here(?:\'s|\\s+is)|this\\s+is)\\s+)(?:(?:my|the|a|an)\\s+)?' +
      '(?:(?:numbered|number|bullet(?:ed)?|shopping|grocery|daily|quick|task|to[\\s-]?do|todo)\\s+)?' +
      '(?:list|checklist|check\\s+list|bullets?|bullet\\s+points?|to[\\s-]?do|todo)' +
    '|' +
    '(?:(?:my|the|a|an)\\s+)?' +
      '(?:(?:numbered|number|bullet(?:ed)?|shopping|grocery|daily|quick|task|to[\\s-]?do|todo)\\s+)?' +
      '(?:list|checklist|check\\s+list|bullets?|bullet\\s+points?|points?|to[\\s-]?do|todo)(?=\\s*:)' +
    '|' +
    '(?:numbered|bullet(?:ed)?)\\s+list|bullet\\s+points?|point[\\s-]?wise(?:\\s+(?:likho|banao))?|points\\s+(?:mein|me)\\s+likho' +
  ')';

const LIST_LEAD_SCAN_RE = new RegExp(
  '(?:(?:^|[.!?,;:\\n]\\s*)(' + LIST_LEAD_PHRASE + ')|\\s+(' + LIST_LEAD_ACTION + '|' + LIST_LEAD_HINGLISH + '))[\\s,:.;-]*',
  'gi'
);
const LIST_MARKER_RE = new RegExp(
  '(?:^|[\\s,;.]\\s*)(' +
    '\\d+[.):]' +
    '|' + NUMERIC_ORDINAL + '\\b' +
    '|' + PREFIXED_MARKER + '\\b' +
    '|' + BULLET_MARKER + '\\b' +
    '|' + ALPHA_MARKER +
    '|(?:' + COMPOUND_NUM_WORD + ')\\b' +
    '|(?:' + NUM_WORD_PATTERN + ')\\b' +
    '|(?:' + CONNECTOR_MARKER + ')\\b' +
  ')[\\s,:.)-]*',
  'gi'
);
const CONTINUATION_CLAUSE_START = /^(?:preferably|especially|including|such\s+as|which|who|that|because|since|while|when|if|or|but|though|actually|usually|mostly|probably|maybe|approx(?:imately)?|about|around|like|for|with|without|not|no|and|then)\b/i;

function stripListMarker(segment) {
  const s = String(segment || '').trim();
  const bullet = /^[-*•]\s+(?:\[[ xX]\]\s+)?/.exec(s);
  if (bullet) return s.slice(bullet[0].length).trim();
  const numbered = /^\d+[.):]\s+/.exec(s);
  if (numbered) return s.slice(numbered[0].length).trim();
  const alpha = /^[A-Za-z][.)]\s+/.exec(s);
  if (alpha) return s.slice(alpha[0].length).trim();
  let rest = s.replace(new RegExp('^(?:number|step|point|item)\\s+(?:' + NUMERIC_ORDINAL + '|\\d+|' + COMPOUND_NUM_WORD + '|' + NUM_WORD_PATTERN + ')\\b[\\s,:.)-]*', 'i'), '');
  rest = rest.replace(/^(?:next\s+)?bullet(?:\s+point)?\b[\s,:.)-]*/i, '');
  rest = rest.replace(new RegExp('^(?:' + NUMERIC_ORDINAL + ')\\b[\\s,:.)-]*', 'i'), '');
  rest = rest.replace(new RegExp('^(?:' + COMPOUND_NUM_WORD + '|' + NUM_WORD_PATTERN + ')\\b[\\s,:.)-]*', 'i'), '');
  rest = rest.replace(new RegExp('^(?:' + CONNECTOR_MARKER + ')\\b[\\s,:.)-]*', 'i'), '');
  return rest.trim();
}

function listFormatFromLead(lead) {
  const l = String(lead || '').toLowerCase();
  if (/\b(?:check\s*list|checklist|to[\s-]?do|task\s+list)\b/.test(l)) return 'checklist';
  if (/\b(?:bullet(?:ed|s)?|bullet\s+points?|dot\s+points?|point[\s-]?wise)\b/.test(l) || /^(?:start\s+)?bullets?\b/.test(l) || /\bpoints\s+(?:mein|me)\b/.test(l)) return 'bullets';
  if (/\bpoints\b/.test(l) && !/\b(?:numbered|number)\b/.test(l)) return 'bullets';
  return 'numbered';
}

function isListLead(lead) {
  const l = String(lead || '').trim().replace(/[.!?:,\-]+$/g, '').trim().toLowerCase();
  if (!l) return true;
  const full = new RegExp('^' + LIST_LEAD_PHRASE + '$', 'i');
  if (full.test(l)) return true;
  if (/^(?:(?:ek|please|mujhe|ye|yeh)\s+)*(?:list|checklist|bullets?|bullet\s+points?|points?)$/.test(l)) return true;
  return false;
}

function detectListFormat(text) {
  const s = String(text || '').trim();
  const lines = s.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2) {
    if (lines.every((line) => /^[-*•]\s+\[[ xX]\]\s+/.test(line))) return 'checklist';
    if (lines.every((line) => /^[-*•]\s+/.test(line))) return 'bullets';
    if (lines.every((line) => /^\d+[.)]\s+/.test(line))) return 'numbered';
  }
  return listFormatFromLead(s.slice(0, 120));
}

function renderListItems(items, format) {
  if (format === 'checklist') return items.map((item) => '- [ ] ' + item).join('\n');
  if (format === 'bullets') return items.map((item) => '- ' + item).join('\n');
  return items.map((item, i) => (i + 1) + '. ' + item).join('\n');
}

function cleanItemText(raw) {
  return stripListMarker(raw).replace(/[;,.]+$/g, '').trim();
}

function expandImplicitContinuation(items) {
  if (!Array.isArray(items) || items.length < 2) return items;
  const lastRaw = items[items.length - 1];
  if (!lastRaw || !lastRaw.includes(',')) return items;
  const parts = lastRaw.split(/\s*,\s*/).map((p) => p.replace(/[;,.]+$/g, '').trim()).filter(Boolean);
  if (parts.length < 2) return items;
  const prior = items.slice(0, -1);
  const avgPriorWords = prior.reduce((sum, x) => sum + x.split(/\s+/).filter(Boolean).length, 0) / Math.max(1, prior.length);
  const allShort = parts.every((part, idx) => {
    const words = part.split(/\s+/).filter(Boolean);
    if (!words.length || words.length > 3) return false;
    if (idx > 0 && CONTINUATION_CLAUSE_START.test(part)) return false;
    return true;
  });
  if (!allShort) return items;
  if (avgPriorWords > 3.5 && parts.length < 3) return items;
  return prior.concat(parts);
}

function parseLeadDelimitedItems(body) {
  const clean = String(body || '').trim().replace(/[.!?;]+$/g, '');
  if (!clean || !/[,;]/.test(clean)) return [];
  const rawParts = clean.split(/\s*[,;]\s*/).map((part) => part.trim()).filter(Boolean);
  if (rawParts.length < 2) return [];
  const items = [];
  for (let i = 0; i < rawParts.length; i++) {
    let part = rawParts[i];
    if (i === rawParts.length - 1) part = part.replace(/^(?:and|aur)\s+/i, '');
    const trailingConj = /^(.*?)\s+(?:and|aur)\s+(\S.*)$/i.exec(part);
    if (i === rawParts.length - 1 && trailingConj && rawParts.length >= 2) {
      const a = cleanItemText(trailingConj[1]);
      const b = cleanItemText(trailingConj[2]);
      if (a && b && a.split(/\s+/).length <= 8 && b.split(/\s+/).length <= 8) {
        items.push(a, b);
        continue;
      }
    }
    const cleaned = cleanItemText(part);
    if (cleaned) items.push(cleaned);
  }
  return items.length >= 2 ? items : [];
}

function classifyMarker(rawToken) {
  const t = String(rawToken || '').trim();
  const lower = t.toLowerCase().replace(/[.):]$/, '');
  if (/^\d+[.):]$/.test(t)) return { kind: 'digit-punct', token: lower, num: parseInt(lower, 10) };
  if (/^\d+(?:st|nd|rd|th)$/i.test(t)) return { kind: 'ordinal', token: lower, num: parseInt(lower, 10) };
  if (/^(?:number|step|point|item)\s+/i.test(t)) return { kind: 'prefixed', token: lower, num: 0 };
  if (/^(?:next\s+)?bullet(?:\s+point)?$/i.test(t)) return { kind: 'bullet', token: lower, num: 0 };
  if (/^[A-Za-z][.)]$/.test(t)) return { kind: 'alpha', token: lower, alphaCode: lower.charCodeAt(0) };
  if (ORDINAL_NUM_WORDS.has(lower)) return { kind: 'ordinal', token: lower, num: NUM_WORDS[lower] || 0 };
  if (Object.prototype.hasOwnProperty.call(NUM_WORDS, lower)) return { kind: 'cardinal', token: lower, num: NUM_WORDS[lower] };
  if (/^(?:twenty|thirty)[-\s]+/i.test(lower)) return { kind: 'cardinal', token: lower, num: 0 };
  return { kind: 'connector', token: lower, num: 0 };
}

function correctionMaskSpans(text) {
  const s = String(text || '');
  const spans = [];
  const patterns = [
    /(?:^|[.!?;\n])\s*(?:please\s+)?(?:replace|change|remove)\s+(?:the\s+)?(?:item|point|line|entry)\s+(?:number\s+)?(?:\d+(?:st|nd|rd|th)?|[a-z]+)\s+(?:with|to)\s+[^.\n!?]+/gi,
    /(?:^|[.!?;\n])\s*(?:please\s+)?(?:replace|change)\s+(?:the\s+)?[^.\n!?]+?\s+(?:with|to)\s+[^.\n!?]+/gi,
    /(?:^|[.!?;\n])\s*(?:please\s+)?(?:change|remove)\s+(?:the\s+)?[^.\n!?]+\s+and\s+replace\s+(?:it|that|this)\s+with\s+[^.\n!?]+/gi,
    /(?:^|[.!?;\n])\s*[^,.\n!?]+\s+ki\s+jagah\s+[^.\n!?]+/gi,
    /(?:^|[.!?;\n,])\s*[^,.\n!?]+\s+ki\s+jagah\s+[^.\n!?]+/gi,
    /(?:^|[.!?;\n])\s*[^,.\n!?]+\s+(?:hata\s*ke|hatakar|hata\s+kar|nikal\s*ke|nikalkar)\s+[^.\n!?]+/gi,
    /(?:^|[.!?;\n,])\s*[^,.\n!?]+\s+(?:hata\s*ke|hatakar|hata\s+kar|nikal\s*ke|nikalkar)\s+[^.\n!?]+/gi,
    /(?:^|[.!?;\n])\s*(?:actually|no|sorry|i\s+meant?|make\s+(?:it|that|them))\b[^.\n!?]*/gi
  ];
  for (const re of patterns) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s))) {
      const lead = /^[.!?;\n]\s*/.exec(m[0]);
      spans.push([m.index + (lead ? lead[0].length : 0), re.lastIndex]);
      if (!m[0].length) re.lastIndex += 1;
    }
  }
  return spans;
}

const HINGLISH_COMMAND_SUFFIX =
  /\s+(?:kar\s*do|kar\s*de|kardo|likh\s*do|likh\s*de|likhdo|likho|daal\s*do|dal\s*do|daal\s*de|dal\s*de|rakh\s*do|rakh\s*de|rakho|karo)\s*$/i;

function cleanCorrectionValue(raw) {
  return String(raw || '')
    .replace(HINGLISH_COMMAND_SUFFIX, '')
    .replace(/[.,;!?]+$/g, '')
    .trim();
}

function scanMarkers(text, hasExplicitLead) {
  // Mask correction clauses like "replace item number three with X" or
  // "Keyboard ki jagah headphones kar do" so words inside them (including
  // Hinglish command words like "do") are never mistaken for list markers.
  const maskedSpans = correctionMaskSpans(text);
  const inMasked = (idx) => maskedSpans.some(([a, b]) => idx >= a && idx < b);

  LIST_MARKER_RE.lastIndex = 0;
  const raw = [];
  let m;
  while ((m = LIST_MARKER_RE.exec(text))) {
    if (inMasked(m.index)) continue;
    const rawSep = m[0];
    const rawToken = (m[1] || '').trim();
    if (/^(?:do|de|dena|karo)$/i.test(rawToken) && /\b(?:kar|likh|daal|dal|rakh)\s*$/i.test(text.slice(0, m.index))) continue;
    const rest = text.slice(m.index + rawSep.length).trim().toLowerCase();
    // Require whitespace or punctuation after a marker token so words aren't clipped.
    if (rest && !/[\s,:.)-]$/.test(rawSep)) continue;
    if (/^(?:line|paragraph|page)\b/.test(rest)) continue;
    const info = classifyMarker(rawToken);
    raw.push({
      index: m.index,
      end: LIST_MARKER_RE.lastIndex,
      rawToken,
      token: info.token,
      kind: info.kind,
      num: info.num,
      alphaCode: info.alphaCode
    });
  }

  // Filter alphabetical markers so only genuine sequences (A -> B -> C...) match,
  // never stray initials like "I." or abbreviations.
  let lastAlpha = -1;
  const filtered = [];
  for (let i = 0; i < raw.length; i++) {
    const cur = raw[i];
    if (cur.kind === 'alpha') {
      const ch = cur.alphaCode;
      if (lastAlpha < 0) {
        const nextAlpha = raw.slice(i + 1).find((x) => x.kind === 'alpha');
        const startsSeq = ch === 97 && ((nextAlpha && nextAlpha.alphaCode === 98) || hasExplicitLead);
        if (!startsSeq) continue;
        lastAlpha = ch;
      } else if (ch === lastAlpha + 1) {
        lastAlpha = ch;
      } else {
        continue;
      }
    }
    filtered.push(cur);
  }
  // When a list already uses explicit structured markers (1., 2., A., B., bullet,
  // number 1, 1st/2nd/5th...), drop bare cardinal words and weak connectors inside
  // item bodies so phrases like "Buy two apples and three oranges" remain one item.
  const structuredCount = filtered.filter((x) =>
    x.kind === 'digit-punct' || x.kind === 'alpha' || x.kind === 'bullet' || x.kind === 'prefixed'
  ).length;
  if (structuredCount >= 2) {
    return filtered.filter((x) => x.kind !== 'cardinal' && x.kind !== 'connector');
  }
  const ordinalCount = filtered.filter((x) => x.kind === 'ordinal').length;
  if (ordinalCount >= 2) {
    return filtered.filter((x) => x.kind !== 'cardinal' && x.kind !== 'connector');
  }
  return filtered;
}

function parseCorrectionRefIndex(ref, total) {
  const token = String(ref || '').trim().toLowerCase().replace(/[.):]$/, '');
  if (!token) return -1;
  if (token === 'last' || token === 'aakhri' || token === 'akhir') return total - 1;
  if (/^\d+(?:st|nd|rd|th)?$/.test(token)) return parseInt(token, 10) - 1;
  if (Object.prototype.hasOwnProperty.call(NUM_WORDS, token)) return NUM_WORDS[token] - 1;
  return -1;
}

function findItemByPhrase(items, phrase, maxIdx) {
  const needle = String(phrase || '')
    .trim()
    .replace(/^(?:the|a|an|my|that|this)\s+/i, '')
    .replace(/[.,;!?]+$/g, '')
    .trim()
    .toLowerCase();
  if (!needle) return -1;
  const limit = maxIdx == null ? items.length - 1 : Math.min(maxIdx, items.length - 1);
  // Exact match (ignoring leading articles and trailing punctuation) first.
  for (let i = limit; i >= 0; i--) {
    const cur = String(items[i] || '').replace(/^(?:the|a|an)\s+/i, '').replace(/[.,;!?]+$/g, '').trim().toLowerCase();
    if (cur === needle) return i;
  }
  // Then whole-word match.
  const re = new RegExp('(?<![\\w])' + escapeRe(needle) + '(?![\\w])', 'i');
  for (let i = limit; i >= 0; i--) {
    if (re.test(String(items[i] || ''))) return i;
  }
  return -1;
}

const LIST_CORRECTION_PATTERNS = [
  { kind: 'index', re: /^(?:please\s+)?(?:replace|change)\s+(?:the\s+)?(?:item|point|line|entry)(?:\s+number)?\s+(\d+(?:st|nd|rd|th)?|[a-z]+)\s+(?:with|to)\s+(.+)$/i },
  { kind: 'index', re: /^(?:item|point|line|entry)(?:\s+number)?\s+(\d+(?:st|nd|rd|th)?|[a-z]+)\s+ki\s+jagah\s+(.+)$/i },
  { kind: 'phrase', re: /^(?:please\s+)?(?:change|remove)\s+(?:the\s+)?(.+?)\s+and\s+replace\s+(?:it|that|this)\s+with\s+(.+)$/i },
  { kind: 'phrase', re: /^(?:please\s+)?replace\s+(?:the\s+)?(.+?)\s+with\s+(.+)$/i },
  { kind: 'phrase', re: /^(?:please\s+)?change\s+(?:the\s+)?(.+?)\s+to\s+(.+)$/i },
  { kind: 'phrase', re: /^(.+?)\s+ki\s+jagah\s+(.+)$/i },
  { kind: 'phrase', re: /^(.+?)\s+(?:hata\s*ke|hatakar|hata\s+kar|nikal\s*ke|nikalkar)\s+(.+)$/i },
  { kind: 'current', re: /^(?:actually|no|sorry)[,\s]+(?:please\s+)?make\s+(?:it|that|them)\s+(.+)$/i },
  { kind: 'current', re: /^(?:i\s+meant?|make\s+(?:it|that|them))\s+(.+)$/i }
];

function matchListCorrection(clause) {
  const c = String(clause || '').trim().replace(/^[.,;\s]+/, '').replace(/[.,;!?]+$/g, '').trim();
  if (!c) return null;
  for (const spec of LIST_CORRECTION_PATTERNS) {
    const m = spec.re.exec(c);
    if (!m) continue;
    if (spec.kind === 'current') {
      const value = cleanCorrectionValue(m[1]);
      if (value) return { kind: 'current', value };
    } else if (spec.kind === 'index') {
      const value = cleanCorrectionValue(m[2]);
      if (value) return { kind: 'index', ref: m[1], value };
    } else {
      const target = m[1].trim();
      const value = cleanCorrectionValue(m[2]);
      if (target && value) return { kind: 'phrase', target, value };
    }
  }
  return null;
}

function splitCorrectionClauses(text) {
  const s = String(text || '').trim();
  if (!s) return [];
  const boundary =
    /(?<=[.!?])\s+(?=(?:please\s+)?(?:replace|change|remove|actually|no|sorry|i\s+meant?|make\s+(?:it|that|them))\b|[^.!?]*\bki\s+jagah\b|[^.!?]*\b(?:hata\s*ke|hatakar|hata\s+kar|nikal\s*ke|nikalkar)\b)|\s*\n+\s*/i;
  return s
    .split(boundary)
    .map((part) => part.trim())
    .filter(Boolean);
}

function applyCorrection(out, correction) {
  if (!correction || !out.length) return false;
  if (correction.kind === 'current') {
    out[out.length - 1] = correction.value;
    return true;
  }
  if (correction.kind === 'index') {
    const idx = parseCorrectionRefIndex(correction.ref, out.length);
    if (idx < 0 || idx >= out.length) return false;
    out[idx] = correction.value;
    return true;
  }
  if (correction.kind === 'phrase') {
    const idx = findItemByPhrase(out, correction.target, out.length - 1);
    if (idx < 0) return false;
    out[idx] = correction.value;
    return true;
  }
  return false;
}

function splitInlineCorrection(item) {
  const boundary =
    /[.?!;]\s+|\n+|,\s+(?=(?:please\s+)?(?:replace|change|remove|actually|no|sorry|i\s+meant?|make\s+(?:it|that|them))\b|[^,]*\bki\s+jagah\b|[^,]*\b(?:hata\s*ke|hatakar|hata\s+kar|nikal\s*ke|nikalkar)\b)/gi;
  let m;
  while ((m = boundary.exec(item))) {
    const head = item.slice(0, m.index).trim().replace(/[.,;]+$/g, '').trim();
    const tail = item.slice(m.index + m[0].length).trim();
    if (!head || !tail) continue;
    const corrections = splitCorrectionClauses(tail).map(matchListCorrection);
    if (corrections.length && corrections.every(Boolean)) return { head, corrections };
  }
  return null;
}

function applyListBacktracks(rawItems) {
  const out = [];
  for (let i = 0; i < rawItems.length; i++) {
    const item = String(rawItems[i] || '').trim();
    if (!item) continue;

    // 1) One or more standalone correction clauses (e.g. a trailing line
    //    "Replace item number three with strawberry" or independent
    //    "Replace Java with C++. Replace Python with Rust.").
    const wholeClauses = splitCorrectionClauses(item);
    const wholeCorrections = wholeClauses.map(matchListCorrection);
    if (wholeCorrections.length && wholeCorrections.every(Boolean)) {
      const snapshot = out.slice();
      let applied = true;
      for (const correction of wholeCorrections) {
        if (!applyCorrection(out, correction)) {
          applied = false;
          break;
        }
      }
      if (applied) continue;
      out.length = 0;
      for (const prev of snapshot) out.push(prev);
    }

    // 2) Inline corrections appended after punctuation or a clause break
    //    (e.g. "Milk. Change the milk and replace it with strawberry" or
    //    "Java. Replace Java with C++. Replace Python with Rust.").
    const inline = splitInlineCorrection(item);
    if (inline) {
      const snapshot = out.slice();
      out.push(inline.head);
      let applied = true;
      for (const correction of inline.corrections) {
        if (!applyCorrection(out, correction)) {
          applied = false;
          break;
        }
      }
      if (applied) continue;
      out.length = 0;
      for (const prev of snapshot) out.push(prev);
    }

    out.push(item);
  }
  return out;
}

function classifyListLine(line) {
  const s = String(line || '').trim();
  const num = /^(\d+)[.)]\s+/.exec(s);
  if (num) return { kind: 'numbered', num: parseInt(num[1], 10) };
  if (/^[-*•]\s+\[[ xX]\]\s+/.test(s)) return { kind: 'checklist', num: 0 };
  if (/^[-*•]\s+/.test(s)) return { kind: 'bullet', num: 0 };
  return { kind: 'other', num: 0 };
}

// Collapse accidental blank lines between consecutive items of the SAME list
// while keeping double newlines between independent lists and paragraphs.
function normalizeListSpacing(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() !== '') {
      out.push(line);
      continue;
    }
    // Find previous and next non-blank lines.
    const prevIdx = out.length - 1;
    let nextIdx = i + 1;
    while (nextIdx < lines.length && lines[nextIdx].trim() === '') nextIdx++;
    if (prevIdx >= 0 && nextIdx < lines.length) {
      const prev = classifyListLine(out[prevIdx]);
      const next = classifyListLine(lines[nextIdx]);
      const sameBullet = (prev.kind === 'bullet' && next.kind === 'bullet') || (prev.kind === 'checklist' && next.kind === 'checklist');
      const continuingNumber = prev.kind === 'numbered' && next.kind === 'numbered' && next.num === prev.num + 1;
      if (sameBullet || continuingNumber) {
        i = nextIdx - 1;
        continue;
      }
    }
    if (out.length > 0 && out[out.length - 1].trim() !== '') out.push('');
    i = nextIdx - 1;
  }
  while (out.length > 0 && out[out.length - 1].trim() === '') out.pop();
  return out.join('\n');
}

function extractItemsFromMarkers(text, matches, hasExplicitLead) {
  if (matches.length < 2) {
    // Allow 1 explicit marker after a valid list lead if there is a leading item before it
    // (e.g. ASR dropped the first ordinal "pehla": "Ek list banao chai dusra coffee...").
    if (!hasExplicitLead || matches.length < 1) return null;
    const before = cleanItemText(text.slice(0, matches[0].index));
    const after = cleanItemText(text.slice(matches[0].end));
    if (!before || !after || isListLead(before)) return null;
    return {
      items: applyListBacktracks(expandImplicitContinuation([before, after])),
      bulletHint: matches[0].kind === 'bullet',
      leadText: ''
    };
  }
  const leadText = text.slice(0, matches[0].index).trim();
  const strongTwoCount = matches.filter((x) =>
    x.kind === 'digit-punct' || x.kind === 'prefixed' || x.kind === 'bullet' || x.kind === 'alpha' || x.kind === 'ordinal'
  ).length;
  const numericOrBullet = matches.filter((x) =>
    x.kind === 'digit-punct' || x.kind === 'ordinal' || x.kind === 'cardinal' || x.kind === 'prefixed' || x.kind === 'bullet' || x.kind === 'alpha'
  ).length;
  if (numericOrBullet < 2) return null;
  // Two bare cardinal words with no explicit lead are usually quantities
  // ("two apples and three oranges"), not a list instruction.
  if (!hasExplicitLead && strongTwoCount < 2 && matches.length < 3) return null;
  // Do not consume unrelated sentence prose before a marker run when there is no explicit lead.
  if (!hasExplicitLead && leadText && !isListLead(leadText)) return null;

  const items = [];
  // Preserve a missing-marker first item right after an explicit list lead
  // (e.g. "Ek list banao chai dusra coffee..." when ASR drops "pehla").
  if (hasExplicitLead && leadText && !isListLead(leadText)) {
    const first = cleanItemText(leadText);
    if (first && !/^(?:\d+[.):]|[-*•])$/.test(first)) items.push(first);
  }
  for (let i = 0; i < matches.length; i++) {
    const body = text.slice(matches[i].end, i + 1 < matches.length ? matches[i + 1].index : text.length);
    const item = cleanItemText(body);
    if (item) items.push(item);
  }
  if (items.length < 2) return null;
  const bulletCount = matches.filter((x) => x.kind === 'bullet').length;
  return {
    items: applyListBacktracks(expandImplicitContinuation(items)),
    bulletHint: bulletCount >= 2,
    leadText
  };
}

function splitIntoListLeads(text) {
  const leads = [];
  LIST_LEAD_SCAN_RE.lastIndex = 0;
  let m;
  while ((m = LIST_LEAD_SCAN_RE.exec(text))) {
    const phrase = (m[1] || m[2] || '').trim();
    if (!phrase) continue;
    const leadStart = text.indexOf(phrase, m.index);
    const leadEnd = LIST_LEAD_SCAN_RE.lastIndex;
    const after = text.slice(leadEnd).trim();
    if (!after) continue;
    leads.push({
      start: m.index,
      phraseStart: leadStart >= 0 ? leadStart : m.index,
      end: leadEnd,
      phrase,
      format: listFormatFromLead(phrase)
    });
  }
  return leads;
}

function formatParagraphSmartList(paragraph) {
  const s = String(paragraph || '').trim();
  if (!s) return s;

  // Preserve paragraphs that are already formatted as multi-line lists,
  // while still applying inline or trailing list corrections.
  const lines = s.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const isListLine = (line) => /^(?:[-*•]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/.test(line);
  if (lines.length >= 2 && lines.filter(isListLine).length >= 2 && lines.every((line) => isListLine(line) || !!matchListCorrection(line))) {
    const listLines = lines.filter(isListLine);
    const format = detectListFormat(listLines.join('\n'));
    const rawItems = lines.map((line) => (isListLine(line) ? stripListMarker(line).trim() : line));
    const corrected = applyListBacktracks(rawItems);
    if (lines.every(isListLine) && corrected.length === rawItems.length && corrected.every((item, i) => item === rawItems[i])) {
      return lines.join('\n');
    }
    return renderListItems(corrected, format);
  }

  // State-aware segmentation: detect explicit list-lead phrases across the paragraph
  // so multiple independent lists and surrounding non-list prose stay cleanly separated.
  const leads = splitIntoListLeads(s);
  if (!leads.length) {
    const matches = scanMarkers(s, false);
    const parsed = extractItemsFromMarkers(s, matches, false);
    if (!parsed) return s;
    const format = parsed.bulletHint ? 'bullets' : detectListFormat(s);
    return renderListItems(parsed.items, format);
  }

  const blocks = [];
  let cursor = 0;
  for (let i = 0; i < leads.length; i++) {
    const lead = leads[i];
    if (lead.phraseStart < cursor) continue;
    let proseBefore = s.slice(cursor, lead.phraseStart).replace(/[\s,;:-]+$/, '').trim();
    if (/^(?:\d+[.):]|[-*•])$/.test(proseBefore)) proseBefore = '';
    const bodyEnd = i + 1 < leads.length ? leads[i + 1].phraseStart : s.length;
    const body = s.slice(lead.end, bodyEnd).trim();
    const matches = scanMarkers(body, true);
    let listItems = null;
    let format = lead.format;

    if (matches.length >= 2) {
      const parsed = extractItemsFromMarkers(body, matches, true);
      if (parsed) {
        listItems = parsed.items;
        if (parsed.bulletHint && format === 'numbered') format = 'bullets';
      }
    }
    if (!listItems) {
      const delimited = parseLeadDelimitedItems(body);
      if (delimited.length >= 2) listItems = delimited;
    }

    if (listItems && listItems.length >= 2) {
      if (proseBefore) blocks.push(proseBefore);
      blocks.push(renderListItems(listItems, format));
      cursor = bodyEnd;
    }
  }

  if (!blocks.length) {
    const matches = scanMarkers(s, false);
    const parsed = extractItemsFromMarkers(s, matches, false);
    if (!parsed) return s;
    const format = parsed.bulletHint ? 'bullets' : detectListFormat(s);
    return renderListItems(parsed.items, format);
  }

  const tail = s.slice(cursor).trim();
  if (tail) blocks.push(tail);
  return blocks.join('\n\n');
}

function parseListItems(text) {
  const s = String(text || '').trim();
  if (!s) return [];
  const byLines = s.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (byLines.length >= 2 && byLines.every((line) => /^(?:[-*•]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)/.test(line))) {
    return byLines.map(stripListMarker).filter(Boolean);
  }
  const leads = splitIntoListLeads(s);
  const body = leads.length ? s.slice(leads[0].end, leads.length > 1 ? leads[1].phraseStart : s.length).trim() : s;
  const matches = scanMarkers(body, leads.length > 0);
  const parsed = extractItemsFromMarkers(body, matches, leads.length > 0);
  if (parsed) return parsed.items;
  if (leads.length) return parseLeadDelimitedItems(body);
  return [];
}

function formatSmartList(text) {
  const s = normalizeListSpacing(String(text || '').trim());
  if (!s) return s;
  const paragraphs = s.split(/\n{2,}/);
  return normalizeListSpacing(paragraphs.map(formatParagraphSmartList).join('\n\n'));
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
    const preserved = normalizeListSpacing(
      original
        .split('\n')
        .map((line) => line.replace(/[ \t]+/g, ' ').trimEnd())
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    );
    return { text: preserved, enter: false, edits: [] };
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
  s = finalTrim(s);
  if (edits.length) s = applyEdits(s, edits);
  if (o.style && o.style !== 'clean') s = applyStyle(s, o.style);
  s = normalizeListSpacing(s);
  // Snippets are expanded last and never trimmed or re-written so their
  // configured whitespace and content stay exact.
  if (o.snippets && o.snippets.length) s = applySnippets(s, o.snippets);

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
  protectSnippets,
  restoreSnippets,
  extractTrailingEnter,
  parseListItems,
  formatSmartList,
  detectListFormat,
  applyEdits,
  applyStyle
};
