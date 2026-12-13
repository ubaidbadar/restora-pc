import { verifyInvoices } from './sync-invoices.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertEmbedded } from './desktop-assets.mjs';
import { readFileSync } from 'node:fs';

test('desktop build keeps literal replacement tokens in generated assets', () => {
  const build = readFileSync(new URL('./build-desktop.mjs', import.meta.url), 'utf8');
  assert.match(build, /html\.replace\(tag, \(\) => '<script/);
  assert.match(build, /html\.replace\(tag, \(\) => '<style/);
  const input = 'const value = "$& $$ $1";';
  assert.equal('TAG'.replace('TAG', () => input), input);
});
test('markup within JS is not an external asset', () => {
  assertEmbedded('<script type="module">const x = \'<script src="/assets/example.js">\';</script><style>body{}</style>');
});
test('real external script, style and preload tags fail', () => {
  for (const tag of ['<script src="/assets/a.js"></script>', '<link href="/assets/a.css">', '<link rel="modulepreload" href="/assets/a.js">']) {
    assert.throws(() => assertEmbedded('<script type="module">void 0</script>' + tag), /separate JS/);
  }
});
test('desktop commands have no development server', () => {
  const config = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'));
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(config.build.devUrl, undefined);
  assert.equal(config.build.beforeDevCommand, undefined);
  assert.match(pkg.scripts['desktop:dev'], /build --debug/);
  assert.match(pkg.scripts['desktop:build'], / build$/);
});
test('desktop uses the pinned web invoice renderer and preview', verifyInvoices);
