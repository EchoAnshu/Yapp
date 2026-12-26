'use strict';

// Copy and phases for the floating quick-dictation popup. Pure functions so
// the wording and state mapping can be unit tested without Electron.

function phaseOverlay(phase, options) {
  const o = options || {};
  const command = !!o.command;
  if (phase === 'starting') {
    return {
      kind: 'starting',
      title: command ? 'Starting command…' : 'Starting…',
      detail: command ? 'Get ready to say what to do with the text.' : 'Getting your microphone ready.',
      canCancel: true
    };
  }
  if (phase === 'recording' || phase === 'locked') {
    let detail;
    if (command) detail = 'Say what to do with the text.';
    else if (o.autoStop) detail = 'Speak now — stops after a short pause.';
    else if (o.hold) detail = 'Release the key when done, or press Stop.';
    else detail = 'Press ' + (o.stopHint || 'the key again or Stop') + ' to finish.';
    return {
      kind: 'listening',
      title: command ? 'Command' : 'Listening',
      detail,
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
    title: 'Transcribing…',
    detail: cloud ? 'Sending to Groq.' : 'Using this computer.'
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

function doneOverlay(outcome, options) {
  const o = options || {};
  let info;
  if (outcome === 'pasted') info = { kind: 'done', title: 'Pasted', detail: 'Inserted at your cursor.' };
  else if (outcome === 'copied') info = { kind: 'done', title: 'Copied', detail: 'Ready to paste anywhere.' };
  else if (outcome === 'target-changed') {
    info = { kind: 'done', title: 'Copied', detail: 'Target changed — paste it yourself when ready.' };
  } else if (outcome === 'no-target') {
    info = { kind: 'done', title: 'Copied', detail: 'No target app found — paste it yourself when ready.' };
  } else if (outcome === 'failed') {
    info = { kind: 'done', title: 'Cleaned up', detail: 'Paste did not run. The text is in Yapp history.' };
  } else if (outcome === 'preview') {
    info = { kind: 'done', title: 'Rewrite ready', detail: 'Review it in Yapp.' };
  } else if (outcome === 'undone') {
    info = { kind: 'done', title: 'Undone', detail: 'Removed the last rewrite.' };
  } else {
    info = { kind: 'done', title: 'Enter pressed', detail: 'Sent to your active app.' };
  }
  if (o.canUndo && outcome === 'pasted') info.canUndo = true;
  return info;
}

module.exports = {
  phaseOverlay,
  processingOverlay,
  canceledOverlay,
  errorOverlay,
  doneOverlay
};
