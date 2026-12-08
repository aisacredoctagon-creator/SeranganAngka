/*
 * Loads the game's own browser scripts (config, problem generators, scoring, sequence) into a Node vm sandbox, so the
 * server judges and generates problems with EXACTLY the code the browser runs. Nothing is copied or ported.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const JS_DIR = path.join(__dirname, '..', 'js');
const FILES = ['config.js', 'fractions.js', 'problems.js', 'score.js', 'sequence.js', 'room-shared.js'];

function load() {
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(JS_DIR, f), 'utf8'), sandbox, { filename: f });
  return sandbox.NA;
}

module.exports = load();
