// Keep the two entry points usable on static hosts, including GitHub Pages subpaths.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { posix } from 'node:path';

const root = new URL('../', import.meta.url);
const version = 'review/v0.8';
const home = new URL('index.html', root);
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const source = read(new URL(version + '/index.html', root));
const html = source
  .replace('<!doctype html>', '<!doctype html>\n<!-- Generated from ' + version + '/index.html by node tools/sync-home.mjs -->')
  .replace(/"(\.\.?\/[^"]+)"/g, (_, path) => '"./' + posix.join(version, path) + '"');

// The inline import map also changes paths. Its CSP hash covers whitespace, too.
const mapHash = (page) => {
  const [, map] = page.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  return "'sha256-" + createHash('sha256').update(map).digest('base64') + "'";
};
if (!source.includes(mapHash(source))) throw Error('Check the versioned import map and its CSP hash.');
const output = html.replace(mapHash(source), mapHash(html));
if (process.argv.includes('--check')) {
  if (read(home) !== output) throw Error('Run node tools/sync-home.mjs to update index.html.');
} else {
  writeFileSync(home, output);
}
