'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HelperClient, parseTarget } = require('../src/helper');

function withFakeProc(client) {
  const writes = [];
  client.proc = { stdin: { destroyed: false, write: (line) => { writes.push(line); return true; } } };
  return writes;
}

test('reads events split across chunks', () => {
  const client = new HelperClient('');
  const seen = [];
  for (const ev of ['ready', 'down', 'up', 'cancel', 'recstarted', 'recstopped', 'pasted', 'copied', 'level']) {
    client.on(ev, (value) => seen.push([ev, value]));
  }
  client.onData('REA');
  client.onData('DY 1\nDO');
  client.onData('WN\nLEVEL 420\nUP\nCANCEL\nRECSTARTED\nRECSTOPPED\nPASTED\nCOPIED\n');
  assert.equal(client.ready, true);
  assert.equal(client.hookOk, true);
  assert.deepEqual(seen, [
    ['ready', true],
    ['down', undefined],
    ['level', 420],
    ['up', undefined],
    ['cancel', undefined],
    ['recstarted', undefined],
    ['recstopped', undefined],
    ['pasted', undefined],
    ['copied', undefined]
  ]);
});

test('READY 0 reports the hook as unavailable', () => {
  const client = new HelperClient('');
  let hookOk = null;
  client.on('ready', (ok) => { hookOk = ok; });
  client.onData('READY 0\n');
  assert.equal(client.ready, true);
  assert.equal(hookOk, false);
  assert.equal(client.hookOk, false);
});

test('error kinds are separated', () => {
  const client = new HelperClient('');
  const got = [];
  client.on('recerror', (m) => got.push(['recerror', m]));
  client.on('pasteerr', (m) => got.push(['pasteerr', m]));
  client.on('copyerr', (m) => got.push(['copyerr', m]));
  client.on('error', (m) => got.push(['error', m]));
  client.on('log', (m) => got.push(['log', m]));
  client.onData('RECERROR no mic\nPASTEERR clipboard busy\nCOPYERR clipboard busy\nERROR hook 5\n');
  assert.deepEqual(got, [
    ['recerror', 'no mic'],
    ['pasteerr', 'clipboard busy'],
    ['log', 'PASTEERR clipboard busy'],
    ['copyerr', 'clipboard busy'],
    ['log', 'COPYERR clipboard busy'],
    ['error', 'hook 5'],
    ['log', 'ERROR hook 5']
  ]);
});

test('microphone list is decoded from base64', () => {
  const client = new HelperClient('');
  const lists = [];
  client.on('mics', (list) => lists.push(list));
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  client.onData('MICS_BEGIN\nMIC 0 ' + b64('Microphone Array (Intel® Smart)') + '\nMIC 1 ' + b64('USB Mic') + '\nMICS_END\n');
  assert.equal(lists.length, 1);
  assert.deepEqual(lists[0], [
    { index: 0, name: 'Microphone Array (Intel® Smart)' },
    { index: 1, name: 'USB Mic' }
  ]);
});

test('foreground app info is decoded from base64', () => {
  const client = new HelperClient('');
  const seen = [];
  client.on('foreground', (info) => seen.push(info));
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  client.onData('FOREGROUND ' + b64('whatsapp.exe\tWhatsApp\tWhatsApp — Ravi') + '\n');
  assert.deepEqual(client.foreground, { exe: 'whatsapp.exe', name: 'WhatsApp', title: 'WhatsApp — Ravi' });
  assert.deepEqual(seen, [client.foreground]);
  client.onData('FOREGROUND ' + b64('\t\t') + '\n');
  assert.deepEqual(seen.length, 1);
});

test('selection events are decoded and empty selections are reported', () => {
  const client = new HelperClient('');
  const seen = [];
  client.on('selection', (text) => seen.push(text));
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  client.onData('SELECTION ' + b64('hello\r\nworld') + '\nSELECTION_EMPTY\n');
  assert.deepEqual(seen, ['hello\r\nworld', '']);
  const writes = withFakeProc(client);
  assert.equal(client.copySelection(), true);
  assert.deepEqual(writes, ['GETSELECTION\n']);
});

test('oversized garbage buffer is dropped', () => {
  const client = new HelperClient('');
  const errors = [];
  client.on('error', (message) => errors.push(message));
  client.onData('x'.repeat(1024 * 1024 + 10));
  assert.equal(errors.length, 1);
  assert.equal(client.buffer, '');
});

test('commands are encoded on stdin', () => {
  const client = new HelperClient('');
  const writes = withFakeProc(client);
  assert.equal(client.setKeys([162, 164]), true);
  client.setKeys([]);
  client.listMics();
  client.warm(2);
  client.warm();
  client.recStart('C:\\Temp\\a b.wav', 3);
  client.recStart('C:\\Temp\\x.wav', -1);
  client.recStop();
  client.cancelArm(true);
  client.cancelArm(false);
  client.paste('héllo ✓');
  client.paste('terminal text', { ctrlShiftV: true });
  client.copy('clip');
  client.enter();
  client.tab();
  client.undo();
  client.cue('start');
  client.cue('stop');
  client.cue('bogus');
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  assert.deepEqual(writes, [
    'SETKEY 162,164\n',
    'SETKEY \n',
    'MICS\n',
    'WARM 2\n',
    'WARM -1\n',
    'RECSTART ' + b64('C:\\Temp\\a b.wav') + ' 3\n',
    'RECSTART ' + b64('C:\\Temp\\x.wav') + ' -1\n',
    'RECSTOP\n',
    'CANCELARM 1\n',
    'CANCELARM 0\n',
    'PASTE ' + b64('héllo ✓') + '\n',
    'PASTE -s ' + b64('terminal text') + '\n',
    'COPY ' + b64('clip') + '\n',
    'ENTER\n',
    'TAB\n',
    'UNDO\n',
    'CUE start\n',
    'CUE stop\n'
  ]);
});

test('send without a process is a safe no-op', () => {
  const client = new HelperClient('');
  assert.equal(client.send('MICS'), false);
  assert.equal(client.recStop(), false);
  client.start();
  assert.equal(client.alive, false);
});

test('unknown lines are logged, not thrown', () => {
  const client = new HelperClient('');
  const logs = [];
  client.on('log', (line) => logs.push(line));
  client.onData('WARMED -1\nWHAT IS THIS\n');
  assert.deepEqual(logs, ['WARMED -1', 'WHAT IS THIS']);
});

test('restart kills the old helper and schedules a fresh start', async () => {
  const client = new HelperClient('');
  let killed = 0;
  client.proc = { kill: () => { killed += 1; }, stdin: { destroyed: false, write: () => true } };
  client.onData('READY 1\nFOREGROUND ' + Buffer.from('code.exe\tCode\tmain.js').toString('base64') + '\n');
  assert.ok(client.foreground);
  client.restart(5);
  assert.equal(killed, 1);
  assert.equal(client.proc, null);
  assert.equal(client.ready, false);
  assert.equal(client.hookOk, false);
  assert.equal(client.alive, false);
  assert.equal(client.foreground, null);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(client.restartTimer, null);
});

test('parseTarget accepts the new unit-separator format and the legacy tab format', () => {
  const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
  const modern = b64(['C:\\Apps\\OUTLOOK.EXE', 'OUTLOOK', 'Inbox - Outlook', '4321', '98765'].join('\u001f'));
  assert.deepEqual(parseTarget(modern), {
    exe: 'C:\\Apps\\OUTLOOK.EXE',
    name: 'OUTLOOK',
    title: 'Inbox - Outlook',
    pid: 4321,
    hwnd: 98765
  });
  const legacy = b64(['whatsapp.exe', 'WhatsApp', 'Ravi'].join('\t'));
  assert.deepEqual(parseTarget(legacy), { exe: 'whatsapp.exe', name: 'WhatsApp', title: 'Ravi', pid: 0, hwnd: 0 });
  assert.equal(parseTarget(''), null);
  assert.equal(parseTarget('-'), null);
  assert.equal(parseTarget(b64('\t\t')), null);
  const longTitle = 'x'.repeat(400);
  assert.equal(parseTarget(b64('a.exe' + '\u001f' + 'A' + '\u001f' + longTitle)).title.length, 300);
});

test('DOWN carries a validated target with hwnd and pid', () => {
  const client = new HelperClient('');
  const seen = [];
  client.on('down', (info) => seen.push(info));
  const encoded = Buffer.from(['notepad.exe', 'Notepad', 'notes.txt', '222', '111'].join('\u001f')).toString('base64');
  client.onData('DOWN ' + encoded + '\n');
  assert.deepEqual(seen, [{ exe: 'notepad.exe', name: 'Notepad', title: 'notes.txt', pid: 222, hwnd: 111 }]);
  assert.deepEqual(client.foreground, { exe: 'notepad.exe', name: 'Notepad', title: 'notes.txt', pid: 222, hwnd: 111 });
  client.onData('DOWN\n');
  assert.equal(seen.length, 2);
  assert.equal(seen[1], undefined);
  assert.equal(client.foreground, null);
});

test('TARGET, CURRENT and paste/copy requests settle by request id', async () => {
  const client = new HelperClient('');
  const writes = withFakeProc(client);
  const encoded = Buffer.from(['code.exe', 'Code', 'main.js', '77', '88'].join('\u001f')).toString('base64');
  const targetPromise = client.target(1000);
  const currentPromise = client.current(1000);
  assert.deepEqual(writes, ['TARGET r1\n', 'CURRENT r2\n']);
  client.onData('TARGET r1 ' + encoded + '\nCURRENT r2\n');
  const target = await targetPromise;
  assert.deepEqual(target, { exe: 'code.exe', name: 'Code', title: 'main.js', pid: 77, hwnd: 88 });
  assert.equal(await currentPromise, null);

  const pastePromise = client.pasteAndWait('hello world', 1000);
  assert.equal(writes[2], 'PASTE r3 ' + Buffer.from('hello world', 'utf8').toString('base64') + '\n');
  client.onData('PASTEERR r3 clipboard busy\n');
  await assert.rejects(pastePromise, /clipboard busy/);

  const copyPromise = client.copyAndWait('clip', 1000);
  assert.equal(writes[3], 'COPY r4 ' + Buffer.from('clip', 'utf8').toString('base64') + '\n');
  client.onData('COPIED r4\n');
  assert.equal(await copyPromise, true);

  const latePaste = client.pasteAndWait('late', 1000);
  client.onData('PASTED r999\nPASTED r5\n');
  assert.equal(await latePaste, true);
  assert.equal(client.pending.size, 0);

  const terminalPaste = client.pasteAndWait('npm test', 1000, { ctrlShiftV: true });
  assert.equal(writes[5], 'PASTE -s r6 ' + Buffer.from('npm test', 'utf8').toString('base64') + '\n');
  client.onData('PASTED r6\n');
  assert.equal(await terminalPaste, true);
  assert.equal(client.pending.size, 0);
});

test('FOCUS requests send a strong target and settle true only when focused', async () => {
  const client = new HelperClient('');
  const writes = withFakeProc(client);
  const target = { exe: 'msedge.exe', name: 'Microsoft Edge', title: 'Inbox', pid: 77, hwnd: 88 };
  const encoded = Buffer.from(['msedge.exe', 'Microsoft Edge', 'Inbox', '77', '88'].join('\u001f')).toString('base64');

  const okPromise = client.focusTarget(target, 1000);
  assert.deepEqual(writes, ['FOCUS r1 ' + encoded + '\n']);
  client.onData('FOCUSED r1\n');
  assert.equal(await okPromise, true);

  const failPromise = client.focusTarget(target, 1000);
  assert.equal(writes[1], 'FOCUS r2 ' + encoded + '\n');
  client.onData('FOCUSERR r2 unavailable\n');
  assert.equal(await failPromise, false);
  assert.equal(client.pending.size, 0);

  assert.equal(await client.focusTarget({ ...target, hwnd: 0 }, 1000), false);
  assert.equal(await client.focusTarget(target, 5), null);
  assert.equal(client.pending.size, 0);
  assert.equal(await new HelperClient('').focusTarget(target, 5), false);
});

test('UNDO requests wait for the helper acknowledgement', async () => {
  const client = new HelperClient('');
  const writes = withFakeProc(client);
  const pending = client.undoAndWait(1000);
  assert.deepEqual(writes, ['UNDO r1\n']);
  client.onData('UNDONE r1\n');
  assert.equal(await pending, true);
  assert.equal(client.pending.size, 0);

  assert.equal(await client.undoAndWait(5), null);
  assert.equal(client.pending.size, 0);
  assert.equal(await new HelperClient('').undoAndWait(5), false);
});

test('legacy no-id paste results still emit events', () => {
  const client = new HelperClient('');
  const seen = [];
  for (const ev of ['pasted', 'copied', 'pasteerr', 'copyerr', 'log']) client.on(ev, (value) => seen.push([ev, value]));
  client.onData('PASTED\nCOPIED\nPASTEERR clipboard busy\nCOPYERR clipboard busy\n');
  assert.deepEqual(seen, [
    ['pasted', undefined],
    ['copied', undefined],
    ['pasteerr', 'clipboard busy'],
    ['log', 'PASTEERR clipboard busy'],
    ['copyerr', 'clipboard busy'],
    ['log', 'COPYERR clipboard busy']
  ]);
});

test('target, current and copy requests time out as null or helpful errors', async () => {
  const client = new HelperClient('');
  withFakeProc(client);
  assert.equal(await client.target(5), null);
  assert.equal(await client.current(5), null);
  assert.equal(client.pending.size, 0);
  await assert.rejects(() => client.copyAndWait('x', 5), /Copy timed out/);
  await assert.rejects(() => client.pasteAndWait('x', 5), /Paste timed out/);
  assert.equal(client.pending.size, 0);
  const dead = new HelperClient('');
  assert.equal(await dead.target(5), null);
  assert.equal(await dead.current(5), null);
  await assert.rejects(() => dead.pasteAndWait('x', 5), /Voice helper is not running/);
});

test('stopping the helper resolves lookups to null and rejects actions', async () => {
  const client = new HelperClient('');
  withFakeProc(client);
  const pendingTarget = client.target(5000);
  const pendingPaste = client.pasteAndWait('x', 5000);
  client.onData('READY 1\n');
  client.stop();
  assert.equal(await pendingTarget, null);
  await assert.rejects(pendingPaste, /Voice helper stopped/);
  assert.equal(client.pending.size, 0);
});
