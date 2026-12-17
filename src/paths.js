'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const WHISPER_CLI = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli';
const HELPER_EXE = 'yapp-helper.exe';
const MODEL_NAMES = ['ggml-small.en.bin', 'ggml-base.en.bin'];

function firstFile(candidates) {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || !candidate) continue;
    try {
      if (fs.statSync(candidate).isFile()) return path.resolve(candidate);
    } catch {
      // keep looking
    }
  }
  return '';
}

function resolveEngine(options) {
  const o = options || {};
  const appRoot = o.appRoot;
  const env = o.env || process.env;
  const home = o.home || os.homedir();
  const cli = [
    env.YAPP_WHISPER_CLI,
    path.join(appRoot, 'bin', 'whisper', WHISPER_CLI),
    path.join(home, 'whisper', 'bin', WHISPER_CLI),
    path.join(appRoot, 'bin', WHISPER_CLI)
  ];
  const model = [
    env.YAPP_WHISPER_MODEL,
    ...MODEL_NAMES.map((name) => path.join(appRoot, 'bin', 'models', name)),
    ...MODEL_NAMES.map((name) => path.join(home, 'whisper', name)),
    ...MODEL_NAMES.map((name) => path.join(appRoot, 'bin', name))
  ];
  return { cliPath: firstFile(cli), modelPath: firstFile(model) };
}

function resolveHelper(options) {
  const o = options || {};
  const appRoot = o.appRoot;
  const env = o.env || process.env;
  const candidates = [env.YAPP_HELPER];
  if (o.resourcesPath) candidates.push(path.join(o.resourcesPath, 'bin', HELPER_EXE));
  candidates.push(path.join(appRoot, 'bin', HELPER_EXE));
  return firstFile(candidates);
}

module.exports = { resolveEngine, resolveHelper, WHISPER_CLI, HELPER_EXE, MODEL_NAMES };
