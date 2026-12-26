'use strict';

const MAX_SPOKEN_INSTRUCTION = 1000;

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

module.exports = { MAX_SPOKEN_INSTRUCTION, normalizeCommandSpeech, resolveCommandInstruction };
