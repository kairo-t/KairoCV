import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const jsDir = path.resolve(__dirname, '../../KanadraCV/wwwroot/js');

/**
 * Loads one of the window-IIFE Playground modules into the current (jsdom) global
 * scope and returns the public API object it assigns to `window`.
 *
 * These files are plain browser scripts (`window.X = (() => {...})()`), not ES/CJS
 * modules, so we read the source and run it via indirect eval in global scope. The
 * top level only defines functions — no DOM/canvas access happens until init()/render()
 * is called — so this is safe to load headless.
 *
 * @param {string} fileName e.g. 'GraphViz.js'
 * @param {string} globalName e.g. 'GraphViz'
 */
export function loadGlobalModule(fileName, globalName) {
  const src = fs.readFileSync(path.join(jsDir, fileName), 'utf8');
  // Indirect eval → runs in global scope, so `window.X = ...` assignments stick.
  (0, eval)(src);
  return globalThis.window[globalName];
}
