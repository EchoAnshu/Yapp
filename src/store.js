'use strict';

const fs = require('fs');
const path = require('path');
const { sanitizeData } = require('./config');

class Store {
  constructor(file, debounceMs) {
    this.file = file;
    this.debounceMs = debounceMs == null ? 200 : debounceMs;
    this.data = sanitizeData(null);
    this.timer = null;
  }

  load() {
    try {
      this.data = sanitizeData(JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn('Yapp: could not read data file:', err.message);
      this.data = sanitizeData(null);
    }
    return this.data;
  }

  scheduleSave() {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.save();
    }, this.debounceMs);
    if (this.timer.unref) this.timer.unref();
  }

  save() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
      return true;
    } catch (err) {
      console.error('Yapp: could not save data:', err.message);
      return false;
    }
  }

  flush() {
    return this.save();
  }
}

module.exports = { Store };
