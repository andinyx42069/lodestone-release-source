// Tests read the built application, never a second editable copy of its code.
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '..');
const relative = process.env.FALLS_TEST_HTML || 'dist/Lodestone_Falls_RELEASE.html';
const file = path.resolve(root, relative);
const html = fs.readFileSync(file, 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (scripts.length !== 4) throw Error('Expected four embedded application scripts');
const app = scripts[3];
function section(start, end) {
  const first = app.indexOf(start), last = app.indexOf(end, first + start.length);
  if (first < 0 || last < 0) throw Error('Missing application section: ' + start);
  return app.slice(first, last);
}
function fn(name) {
  const match = new RegExp('^(  )?function ' + name + '\\(', 'm').exec(app);
  if (!match) throw Error('Missing application function: ' + name);
  const indent = match[1] || '', rest = app.slice(match.index);
  const end = new RegExp('\\n' + indent + '(?:function |var |/\\*)').exec(rest.slice(1));
  return end ? rest.slice(0, end.index + 1) : rest;
}
module.exports = {root, relative, file, html, scripts, app, fn, section};
