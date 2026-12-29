'use strict';

const MAX_SPOKEN_INSTRUCTION = 1000;
const VOICE_PREFIX_RE = /^\s*(?:(?:hey|hi|hello|ok|okay|so|please|pls|um+|uh+)\b[,\s]+){0,2}(?:yap+|ya+p+|yep|yup)(?=$|[\s,.;:!?\-–—])/i;
const LEADING_ADDRESS_RE = /^(?:please|pls|bhai|yaar|bro|dude|hey|hello|hi|ok|okay|so|um+|uh+)\b[,\s]*/i;
const REQUEST_WRAPPER_RE = /^(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?|please\s+)/i;
const EDIT_START_RE = /^(?:convert|rewrite|rephrase|reword|shorten|summari[sz]e|fix|correct|proofread|edit|revise|translate|improve|polish|format|reformat|restructure|expand|simplify|clarify|condense|trim|remove|delete|replace|redo|paraphrase|restyle|organi[sz]e|professionali[sz]e|forma?lize|casualize|tighten|soften|sharpen|clean\s+up)\b/i;
const EDIT_CONTEXT_RE = /^(?:turn|change|make|write|draft|use|add|clean)\b/i;
const EDIT_CUE_RE = /\b(?:this|it|that|these|them|text|message|email|mail|notes?|prompt|tone|grammar|spelling|sentence|paragraph|line|word|phrase|title|heading|date|number|list|bullets?|points?|reply|response|formal|professional|casual|friendly|concise|short|shorter|longer|english|hindi|hinglish|translate|translation|summary|clearer|better)\b/i;
const MAKE_STYLE_RE = /^make\s+(?:it\s+|this\s+|that\s+)?(?:formal|professional|casual|friendly|short|shorter|concise|simple|clearer|better|english|hindi|hinglish)\b/i;
const HINGLISH_TARGET_RE = /^(?:(?:isko|ise|in\s+ko|is\s+ko)|(?:is|isake|iske|iski|iska|ye|yeh|in)\s+(?:text|line|message|paragraph|sentence|note|baat|tone|transcript|prompt)|(?:text|line|message|paragraph|sentence|tone|transcript|prompt)\s+ko)\b/i;
const HINGLISH_ACTION_RE = /\b(?:bana\s+do|bana\s+de|bana\s+dena|banao|banado|ban\s+do|kar\s+do|kar\s+de|kar\s+dena|kardo|karo|karde|badal\s+do|badal\s+de|badal\s+dena|badlo|badal|likho|likh\s+do|likh\s+de|translate|anuvad|summari[sz]e|sudhaar|sudhar)\b/i;
const SCHEDULE_RE = /^(?:schedule|reschedule|remind\s+me(?:\s+to)?|set\s+(?:up\s+)?(?:a\s+|an\s+)?(?:meeting|event|appointment|reminder|alarm|timer)|create\s+(?:a\s+|an\s+)?(?:meeting|event|appointment|reminder)|book\s+(?:a\s+|an\s+)?(?:meeting|event|appointment|table|flight|hotel))\b/i;
const SEND_RE = /^(?:send|email|e-mail|mail|message|text|whatsapp|telegram|dm|tweet|post|reply|respond|forward|share)\b/i;
const CALL_RE = /^(?:call|dial|phone|facetime)\b/i;
const PAYMENT_RE = /^(?:pay|transfer|buy|purchase|order|send\s+money)\b/i;
const APP_RE = /^(?:open|launch|start|close|quit|play|pause|resume)\b/i;
const SEARCH_RE = /^(?:search|google|look\s+up|browse)\b/i;
const HINGLISH_EXTERNAL_RE = /\b(?:(?:bhej(?:o|\s+(?:do|de|dena))?)|(?:(?:send|email|message|whatsapp|schedule|remind|call)\s+kar(?:o|do|de|dena))|calendar\s+mein\s+(?:daal|add)|meeting\s+(?:fix|rakh))\b/i;
const TIME_RE = /\b(?:at\s+)?((?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:a\.?m\.?|p\.?m\.?)|(?:[01]?\d|2[0-3]):[0-5]\d|noon|midnight)\b/i;
const DATE_RE = /\b((?:on\s+)?(?:today|tonight|tomorrow|day\s+after\s+tomorrow|(?:next|this|coming)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{4})?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?))\b/i;
const EXTERNAL_MESSAGES = {
  send: 'Sending messages or email is not available in Yapp; nothing was sent or pasted.',
  call: 'Calling is not available in Yapp; nothing was called or pasted.',
  payment: 'Payments and purchases are not available in Yapp; nothing was ordered or pasted.',
  app: 'Opening or controlling apps is not available in Yapp; nothing was opened or pasted.',
  search: 'Web search is not available in Yapp; nothing was searched or pasted.'
};

function normalizeCommandSpeech(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// A spoken command that matches a saved label expands to the full saved
// instruction. Anything else is sent as spoken, after whitespace cleanup.
function resolveCommandInstruction(spoken, saved) {
  const raw = String(spoken == null ? '' : spoken).replace(/\s+/g, ' ').trim().slice(0, MAX_SPOKEN_INSTRUCTION);
  if (!raw) return { instruction: '', label: '' };
  const wanted = normalizeCommandSpeech(raw);
  if (wanted) {
    for (const item of Array.isArray(saved) ? saved : []) {
      if (!item || typeof item !== 'object') continue;
      const label = String(item.label == null ? '' : item.label).trim();
      const text = String(item.text == null ? '' : item.text).replace(/\s+/g, ' ').trim();
      if (!label || !text) continue;
      if (normalizeCommandSpeech(label) === wanted) return { instruction: text, label };
    }
  }
  return { instruction: raw, label: '' };
}

function stripLeadingAddress(value) {
  let s = String(value == null ? '' : value).replace(/^[\s,.;:!?\-–—]+/, '').trim();
  for (let i = 0; i < 3; i++) {
    const next = s.replace(LEADING_ADDRESS_RE, '').trim();
    if (next === s) break;
    s = next;
  }
  return s;
}

function stripRequestWrapper(value) {
  let s = stripLeadingAddress(value);
  for (let i = 0; i < 3 && s; i++) {
    const next = s.replace(REQUEST_WRAPPER_RE, '').trim();
    if (next === s) break;
    s = stripLeadingAddress(next);
  }
  return s;
}

function looksLikeEditingInstruction(value) {
  const s = stripLeadingAddress(value);
  if (!s) return false;
  if (EDIT_START_RE.test(s) || MAKE_STYLE_RE.test(s)) return true;
  if (EDIT_CONTEXT_RE.test(s) && EDIT_CUE_RE.test(s)) return true;
  return HINGLISH_TARGET_RE.test(s) && HINGLISH_ACTION_RE.test(s);
}

function hinglishExternalAction(value) {
  const s = String(value || '');
  if (!HINGLISH_EXTERNAL_RE.test(s)) return '';
  if (/\b(?:bhej|send\s+kar|email\s+kar|message\s+kar|whatsapp\s+kar)/i.test(s)) return 'send';
  if (/\b(?:schedule\s+kar|remind\s+kar|calendar\s+mein|meeting\s+(?:fix|rakh))/i.test(s)) return 'schedule';
  if (/\bcall\s+kar/i.test(s)) return 'call';
  return '';
}

function externalActionKind(value) {
  const s = String(value || '');
  if (!s) return '';
  const hinglish = hinglishExternalAction(s);
  if (hinglish) return hinglish;
  if (SCHEDULE_RE.test(s)) return 'schedule';
  if (PAYMENT_RE.test(s)) return 'payment';
  if (SEND_RE.test(s)) return 'send';
  if (CALL_RE.test(s)) return 'call';
  if (APP_RE.test(s)) return 'app';
  if (SEARCH_RE.test(s)) return 'search';
  return '';
}

function cleanParam(value) {
  return String(value || '').replace(/^on\s+/i, '').replace(/\s+/g, ' ').trim();
}

function scheduleTitle(value) {
  let rest = String(value || '')
    .replace(/^(?:schedule|reschedule|remind\s+me(?:\s+to)?|set\s+(?:up\s+)?(?:a\s+|an\s+)?(?:meeting|event|appointment|reminder|alarm|timer)|create\s+(?:a\s+|an\s+)?(?:meeting|event|appointment|reminder)|book\s+(?:a\s+|an\s+)?(?:meeting|event|appointment|table|flight|hotel))\b/i, '')
    .replace(/^to\s+/i, '')
    .trim();
  const stop = rest.search(/\b(?:for|at|on|by|tomorrow|today|tonight|next|this|coming)\b/i);
  if (stop >= 0) rest = rest.slice(0, stop);
  rest = rest.replace(/^(?:a|an|the|my|our)\s+/i, '').trim();
  if (!rest || /^(?:it|this|that|something|anything|things?)$/i.test(rest)) return '';
  return rest.replace(/\s+/g, ' ');
}

function parseScheduleParams(value) {
  const s = String(value || '');
  const timeMatch = TIME_RE.exec(s);
  const dateMatch = DATE_RE.exec(s);
  return {
    title: scheduleTitle(s),
    date: dateMatch ? cleanParam(dateMatch[1]) : '',
    time: timeMatch ? cleanParam(timeMatch[1]) : ''
  };
}

function parseExternalAction(value) {
  const s = stripRequestWrapper(value);
  if (!s) return null;
  const action = externalActionKind(s);
  if (!action) return null;
  const info = { action, spoken: s, params: {}, missing: [] };
  if (action === 'schedule') {
    const params = parseScheduleParams(s);
    info.params = params;
    info.missing = ['title', 'date', 'time'].filter((key) => !params[key]);
    const heard = ['title', 'date', 'time']
      .filter((key) => params[key])
      .map((key) => key + ' ' + params[key])
      .join('; ');
    info.message = 'Scheduling is not available in Yapp; nothing was scheduled or pasted.'
      + (heard ? ' Heard ' + heard + '.' : '')
      + (info.missing.length ? ' Missing ' + info.missing.join(', ') + '.' : '');
    return info;
  }
  info.message = EXTERNAL_MESSAGES[action] || 'That external action is not available in Yapp; nothing was run or pasted.';
  return info;
}

// During normal dictation a leading "Yapp" switches the utterance into a
// command, but only when an actual edit or external action follows. Ordinary
// sentences that merely start with the wake word stay part of the dictation.
function parseVoiceCommand(transcript, saved) {
  const raw = String(transcript == null ? '' : transcript).trim();
  if (!raw) return null;
  const prefix = VOICE_PREFIX_RE.exec(raw);
  if (!prefix) return null;
  const rest = raw
    .slice(prefix[0].length)
    .replace(/^[\s,.;:!?\-–—]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SPOKEN_INSTRUCTION);
  if (!rest) return null;
  const resolved = resolveCommandInstruction(rest, saved);
  if (!resolved.instruction) return null;
  if (resolved.label) {
    return {
      matched: true,
      command: rest,
      instruction: resolved.instruction,
      label: resolved.label
    };
  }
  const stripped = stripRequestWrapper(resolved.instruction);
  const external = parseExternalAction(stripped);
  if (external) {
    return {
      matched: true,
      command: rest,
      instruction: resolved.instruction,
      label: '',
      external
    };
  }
  if (!looksLikeEditingInstruction(stripped)) return null;
  return {
    matched: true,
    command: rest,
    instruction: resolved.instruction,
    label: ''
  };
}

module.exports = {
  MAX_SPOKEN_INSTRUCTION,
  VOICE_PREFIX_RE,
  normalizeCommandSpeech,
  resolveCommandInstruction,
  looksLikeEditingInstruction,
  parseExternalAction,
  parseVoiceCommand
};
