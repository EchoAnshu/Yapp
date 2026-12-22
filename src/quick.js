'use strict';

// Copy and phases for the floating quick-dictation popup. Pure functions so
// the wording and state mapping can be unit tested without Electron.

function phaseOverlay(phase, options) {
  const o = options || {};
  const command = !!o.command;
  if (phase === 'starting') {
    return {
      kind: 'starting',
      title: command ? 'Starting command…' : 'Opening microphone…',
      detail: command ? 'Get ready to say what to do with the text.' : 'Getting ready to listen.',
      canCancel: true
    };
  }
  if (phase === 'recording' || phase === 'locked') {
    return {
      kind: 'listening',
      title: command ? 'Command' : 'Listening',
      detail: command
        ? 'Say what to do with the text, like “make it formal” or “fix grammar.”'
        : 'Speak now. I’ll stop after a short pause, clean it up, then paste it.',
      canStop: true,
      canCancel: true,
      elapsedMs: Math.max(0, Number(o.elapsedMs) || 0)
    };
  }
  if (phase === 'stopping') {
    if (o.canceling) return { kind: 'stopping', title: 'Canceling…', detail: 'Throwing this one away.' };
    return command
      ? { kind: 'stopping', title: 'Finishing…', detail: 'Saving your command.' }
      : { kind: 'stopping', title: 'Finishing…', detail: 'Saving your last words.' };
  }
  return null;
}

function processingOverlay(cloud, command) {
  if (command) {
    return {
      kind: 'processing',
      title: 'Rewriting…',
      detail: 'Groq is applying your command.'
    };
  }
  return {
    kind: 'processing',
    title: 'Transcribing & cleaning…',
    detail: cloud ? 'Sending to Groq, then tidying it up.' : 'Tidying it up on this computer.'
  };
}

function canceledOverlay() {
  return { kind: 'canceled', title: 'Canceled', detail: 'Nothing was pasted.' };
}

function errorOverlay(message) {
  const text = String(message == null ? '' : message).replace(/\s+/g, ' ').trim() || 'Something went wrong.';
  const split = /^(.+?[.!?])\s+(.+)$/.exec(text);
  if (split) return { kind: 'error', title: split[1], detail: split[2] };
  if (text.length <= 60) return { kind: 'error', title: text, detail: 'Nothing was pasted.' };
  return { kind: 'error', title: 'Something went wrong.', detail: text };
}

function doneOverlay(outcome) {
  if (outcome === 'pasted') return { kind: 'done', title: 'Pasted', detail: 'Inserted at your cursor.' };
  if (outcome === 'copied') return { kind: 'done', title: 'Copied', detail: 'Ready to paste anywhere.' };
  if (outcome === 'failed') {
    return { kind: 'done', title: 'Cleaned up', detail: 'Paste did not run. The text is in Yapp history.' };
  }
  return { kind: 'done', title: 'Enter pressed', detail: 'Sent to your active app.' };
}

module.exports = {
  phaseOverlay,
  processingOverlay,
  canceledOverlay,
  errorOverlay,
  doneOverlay
};
