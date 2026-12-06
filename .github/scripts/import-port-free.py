"""Apply port-free desktop fixes to the pinned Restora Web snapshot."""
from pathlib import Path
import json

def edit(path, old, new):
    p = Path(path)
    s = p.read_text(encoding="utf-8")
    if s.count(old) != 1:
        raise RuntimeError(f"Unexpected source in {path}: {old[:80]!r} (found {s.count(old)})")
    p.write_text(s.replace(old, new, 1), encoding="utf-8")

def write(path, content):
    p = Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content, encoding="utf-8")

p = Path("src-tauri/tauri.conf.json")
c = json.loads(p.read_text())
del c["build"]["beforeDevCommand"]
del c["build"]["devUrl"]
write(str(p), json.dumps(c, indent=2) + "\n")

p = Path("package.json")
c = json.loads(p.read_text())
# A debug installer, not Tauri dev (which otherwise may launch an internal server).
c["scripts"]["desktop:dev"] = "npx --yes @tauri-apps/cli@2.12.0 build --debug"
c["scripts"]["desktop:test"] = "node --test scripts/desktop-assets.test.mjs"
write(str(p), json.dumps(c, indent=2) + "\n")

edit("src-tauri/src/main.rs", '''    if cfg!(debug_assertions)
        && url.scheme() == "http"
        && url.port() == Some(3000)
        && matches!(url.host_str(), Some("localhost") | Some("127.0.0.1"))
    {
        return true;
    }
''', "")
edit("src-tauri/src/main.rs", '''            // Development uses Vite. The production window starts blank so it
            // cannot make a network request before local assets are mapped.
            let url = if cfg!(debug_assertions) {
                WebviewUrl::App("index.html".into())
            } else {
                WebviewUrl::External("about:blank".parse()?)
            };''', '''            // Both debug and release installers load packaged files, not a server.
            let url = WebviewUrl::External("about:blank".parse()?);''')
edit("src-tauri/src/main.rs", " || (location.origin === 'http://localhost:3000' || location.origin === 'http://127.0.0.1:3000')", "")
edit("src-tauri/src/main.rs", "            if !cfg!(debug_assertions) {", "            {")
edit("src-tauri/src/main.rs", '''                        .expect("Could not mount bundled React assets");
                })?;
                // Virtual-host mappings are propagated into WebView2 resource
                // loader processes asynchronously. Opening index.html in the
                // same dispatch cycle can load HTML before CSS/JS resolve,
                // leaving only the loading logo. Defer the first navigation.
                let opening_window = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_millis(600));
                    if let Ok(url) = APP_URL.parse()
                        && let Err(error) = opening_window.navigate(url)
                    {
                        eprintln!("Restora POS: bundled page navigation failed: {error}");
                    }
                });''', '''                        .expect("Could not mount bundled React assets");
                    core.Navigate(&HSTRING::from(APP_URL))
                        .expect("Could not navigate to bundled React assets");
                })?;''')
edit("src-tauri/src/main.rs", '''        if cfg!(debug_assertions) {
            assert!(trusted_navigation(
                &"http://localhost:3000/orders/new".parse().unwrap()
            ));
            assert!(trusted_navigation(
                &"http://127.0.0.1:3000/".parse().unwrap()
            ));
        }
''', "")
edit("src-tauri/src/main.rs", '            "http://app.restora.live",', '''            "http://localhost:3000/orders/new",
            "http://127.0.0.1:3000/",
            "http://[::1]:3000/",
            "http://app.restora.live",''')
edit("src-tauri/src/native_printers.rs", '''    let local_dev = cfg!(debug_assertions)
        && url.scheme() == "http"
        && matches!(url.host_str(), Some("localhost") | Some("127.0.0.1"))
        && url.port() == Some(3000);
    if webview.label() != "main" || !(production || local_dev) {''', '''    if webview.label() != "main" || !production {''')
edit("src/utils/agent_fetch.ts", "  const timeout =", '''  // Fail closed even if a new desktop feature accidentally calls this helper.
  if (typeof window !== 'undefined' && (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__ === true) {
    return Promise.reject(new Error('Desktop printing uses native IPC, not the PC agent'));
  }
  const timeout =''')
edit("src/main.tsx", "const initialAgentRoute = routeFromAgentLaunch(", "const initialAgentRoute = isDesktop ? undefined : routeFromAgentLaunch(")
edit("src/main.tsx", "launchQueue?.setConsumer(", "if (!isDesktop) launchQueue?.setConsumer(")
# Fix the known build regression without disabling its validation. Callback replacement
# preserves literal replacement sequences in compiled JS and CSS.
edit("scripts/build-desktop.mjs", "html.replace(tag, '<script", "html.replace(tag, () => '<script")
edit("scripts/build-desktop.mjs", "html.replace(tag, '<style", "html.replace(tag, () => '<style")
edit("scripts/build-desktop.mjs", '''if (/<(?:script|link)\\b[^>]*(?:src|href)="\\/assets\\/[^"]+\\.(?:js|css)"/.test(html)) {
  throw new Error('Desktop build still references separate JS/CSS assets');
}''', '''assertEmbedded(html);'''.replace("\\\\", "\\"))
edit("scripts/build-desktop.mjs", "import { resolve } from 'node:path';", "import { resolve } from 'node:path';\nimport { assertEmbedded } from './desktop-assets.mjs';")

write("scripts/desktop-assets.mjs", r"""// Ignore raw JS/CSS bodies when examining HTML markup, but keep opening tags.
export function assertEmbedded(html) {
  const markup = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, (element) => element.slice(0, element.indexOf('>') + 1));
  if (/<(?:script|link)\b[^>]*(?:src|href)="\/assets\/[^"]+\.(?:js|css)"/i.test(markup)) {
    throw new Error('Desktop build still references separate JS/CSS assets');
  }
  if (!/<script\b[^>]*\btype="module"[^>]*>/i.test(markup)) throw new Error('Desktop module missing');
}
""")

write("scripts/desktop-assets.test.mjs", r"""import { test } from 'node:test';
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
""")

write("src/utils/agent_fetch.test.ts", """// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import agentFetch from './agent_fetch';

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as Window & { __RESTORA_DESKTOP__?: boolean }).__RESTORA_DESKTOP__;
});

it('rejects all legacy agent routes without touching fetch on desktop', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  Object.defineProperty(window, '__RESTORA_DESKTOP__', { value: true, configurable: true });
  for (const path of ['/status', '/config', '/print', '/setup/pair', '/printers', '/anything']) {
    await expect(agentFetch(path)).rejects.toThrow('native IPC');
  }
  expect(fetch).not.toHaveBeenCalled();
});

it('keeps browser compatibility', async () => {
  const fetch = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal('fetch', fetch);
  await agentFetch('/status');
  expect(fetch).toHaveBeenCalledWith('http://127.0.0.1:17777/status', expect.objectContaining({ targetAddressSpace: 'loopback' }));
});
""")
