'use strict';

// Helpers for comparing foreground-window records returned by yapp-helper.
// A target with no hwnd/pid (the legacy FOREGROUND poll record) is not strong
// enough to decide where text should be pasted.

function normalizeExe(value) {
  return String(value || '').trim().replace(/^.*[\\/]/, '').toLowerCase().replace(/\.exe$/, '');
}

function hasWindowIdentity(target) {
  if (!target || typeof target !== 'object') return false;
  const hwnd = Number(target.hwnd) || 0;
  const pid = Number(target.pid) || 0;
  return hwnd > 0 || (pid > 0 && !!(normalizeExe(target.exe) || normalizeExe(target.name)));
}

function sameTarget(expected, current) {
  if (!expected || !current) return false;
  const eh = Number(expected.hwnd) || 0;
  const ch = Number(current.hwnd) || 0;
  const ep = Number(expected.pid) || 0;
  const cp = Number(current.pid) || 0;
  const ee = normalizeExe(expected.exe) || normalizeExe(expected.name);
  const ce = normalizeExe(current.exe) || normalizeExe(current.name);
  const exeOk = !ee || !ce || ee === ce;
  if (eh && ch) return eh === ch && (!ep || !cp || ep === cp) && exeOk;
  if (ep && cp) return ep === cp && exeOk;
  // Legacy helper records only have process and title. They are not strong
  // enough to justify blind pasting, so require an exact record.
  return false;
}

// helper.foreground is updated on keyboard DOWN events and can still hold the
// previous external window when the hotkey is pressed inside Yapp. A strong
// record from that cache must never be treated as the current target; weak
// legacy records are safe only because resolvePasteTarget re-resolves them.
function legacyForegroundTarget(helper) {
  const value = helper && helper.foreground;
  return value && typeof value === 'object' && !hasWindowIdentity(value) ? value : null;
}

async function captureForegroundTarget(helper, timeoutMs) {
  if (!helper || !helper.alive) return null;
  const deadline = Date.now() + (timeoutMs == null ? 900 : timeoutMs);
  for (;;) {
    let current = null;
    try { current = await helper.target(350); } catch { current = null; }
    if (hasWindowIdentity(current)) return current;
    if (Date.now() >= deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
}

// If the capture started while Yapp itself was in front (the Start button,
// or the talk key while Yapp had focus), there is no trustworthy target to
// re-check. Yapp has just stepped aside, so use the app that is now in front.
// A strong target gets one focus-restore attempt when Yapp's hidden window
// still holds the foreground (for example after command-preview Insert).
async function resolvePasteTarget(helper, expected, waitForTarget, timeoutMs) {
  if (hasWindowIdentity(expected)) {
    const canRestore = !!(helper && helper.alive && typeof helper.focusTarget === 'function');
    const firstWait = typeof timeoutMs === 'number'
      ? (canRestore ? Math.min(timeoutMs, 350) : timeoutMs)
      : (canRestore ? 350 : 900);
    if (await waitForTarget(expected, firstWait)) {
      return { target: expected, ok: true, changed: false };
    }
    // Yapp hiding itself can leave focus on its hidden window instead of the
    // target. Restore the original target only when no other external app is
    // in front; a deliberate app switch must stay a changed-target copy.
    if (canRestore) {
      let current = null;
      try { current = await helper.current(300); } catch { current = null; }
      if (sameTarget(expected, current)) {
        return { target: expected, ok: true, changed: false };
      }
      if (!current) {
        let focused = false;
        try { focused = await helper.focusTarget(expected, 1200); } catch { focused = false; }
        if (focused && await waitForTarget(expected, 500)) {
          return { target: expected, ok: true, changed: false };
        }
      }
    }
    return { target: expected, ok: false, changed: true };
  }
  const current = await captureForegroundTarget(helper, timeoutMs);
  return current
    ? { target: current, ok: true, changed: false }
    : { target: null, ok: false, changed: false };
}

module.exports = { normalizeExe, hasWindowIdentity, sameTarget, legacyForegroundTarget, captureForegroundTarget, resolvePasteTarget };
