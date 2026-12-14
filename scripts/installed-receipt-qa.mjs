import { createRequire } from 'node:module';
import { access, rename, writeFile, readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('../.github/order-page-e2e/node_modules/playwright');
const { expect } = require('../.github/order-page-e2e/node_modules/@playwright/test');
const out = process.env.RESTORA_RECEIPT_QA_DIR;
const printer = process.env.RESTORA_E2E_PRINTER;
const api = 'http://127.0.0.1:18764';
const desktopEntry = 'https://app.restora.live/index.html';
const pdf = join(out, 'installed-app-receipt.pdf');
execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/qa-pdf-receipt-media.ps1',
  '-Printer', printer, '-Report', join(out, 'queue-media.json')], { stdio: 'inherit', timeout: 45000 });
const browser = await chromium.connectOverCDP('http://127.0.0.1:18765', { timeout: 30000 });
try {
  const context = browser.contexts()[0];
  const page = context.pages().find(candidate => candidate.url().startsWith(desktopEntry)) ?? context.pages()[0];
  if (!page) throw Error('Installed WebView2 window missing');
  const writes = [];
  let bootstrappedWithQa = false;
  let created;
  let paid;
  // Never send QA writes to the live service. The real API is isolated in MongoDB memory server.
  await context.route('**/api/v1/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/stream')) return route.fulfill({ status: 204 });
    const body = request.postData();
    const method = request.method();
    if (method !== 'GET' && method !== 'OPTIONS') writes.push({ method, path: url.pathname });
    const response = await fetch(api + url.pathname + url.search, {
      method, headers: { 'Content-Type': 'application/json', Origin: 'https://app.restora.live' },
      ...(body ? { body } : {}),
    });
    const data = await response.text();
    if (response.ok && method === 'GET' && url.pathname === '/api/v1/me') bootstrappedWithQa = true;
    if (response.ok && method === 'POST' && url.pathname === '/api/v1/orders') created = JSON.parse(data);
    if (response.ok && method === 'POST' && url.pathname.endsWith('/payment')) paid = JSON.parse(data);
    await route.fulfill({ status: response.status, body: data, headers: {
      'content-type': response.headers.get('content-type') || 'application/json',
      'access-control-allow-origin': 'https://app.restora.live',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'content-type',
      'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
    } });
  });
  // Load the bundled entry after installing the isolated API route, then exercise the native hash router.
  await page.waitForURL(url => url.origin + url.pathname === desktopEntry, { timeout: 30000 });
  await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === '/api/v1/me' && response.ok(), { timeout: 30000 }),
    page.reload({ waitUntil: 'domcontentloaded' }),
  ]);
  await page.evaluate(() => { location.hash = '/settings/appearance'; });
  await page.getByText('Espresso & Cream', { exact: true }).click();
  await page.getByText('Paper', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'paper');
  await page.reload();
  await expect(page.getByRole('radio', { name: /Espresso & Cream/ })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'paper');
  if (writes.some(write => write.path === '/api/v1/settings')) throw Error('Appearance changed restaurant settings');
  if (!await page.evaluate(() => window.__RESTORA_DESKTOP__ === true)) throw Error('Not running the native desktop bundle');
  const newOrder = page.getByRole('link', { name: 'New order', exact: true }).first()
    .or(page.getByRole('button', { name: 'New order', exact: true }).first()).first();
  await expect(newOrder).toBeVisible({ timeout: 30000 });
  if (!bootstrappedWithQa) throw Error('Installed app did not load the isolated QA session');
  await newOrder.click();
  await expect(page).toHaveURL(/\/index\.html#\/orders\/new(?:\?.*)?$/);
  await expect(page.getByRole('heading', { name: 'New order', exact: true })).toBeVisible();
  // The disposable Windows runner selects the PDF printer as its default.
  // Confirm actual native inventory, not obsolete localStorage printer preferences.
  const installed = await page.evaluate(async () => {
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (!invoke) throw Error('Native IPC unavailable');
    return await invoke('native_printers');
  });
  if (!installed.some(p => p.name === printer && p.isDefault)) throw Error('Windows QA PDF printer is not the native default');
  async function waitForPrintedPdf() {
    await expect.poll(async () => {
      try { await access(pdf); return true; } catch { return false; }
    }, { timeout: 30000 }).toBe(true);
    // Wait for actual spooler completion before moving the first PDF; the two
    // jobs use the same file-backed queue on this isolated Windows runner.
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '$ErrorActionPreference = "Stop"; for ($i=0; $i -lt 30; $i++) { if (@(Get-PrintJob -PrinterName $env:RESTORA_E2E_PRINTER).Count -eq 0) { exit 0 }; Start-Sleep -Seconds 1 }; exit 1'],
      { stdio: 'inherit', timeout: 40000 });
  }

  // Exercise the production native_print command in the installed WebView2
  // app, not Chrome's PDF exporter or the legacy GDI/RAW print path.
  // The asymmetric black bar makes 90-degree rotation detectable even
  // when the stock PDF driver outlines text or substitutes a fixed form.
  for (const [paper, height] of [[58, 40], [80, 40], [80, 79.4], [80, 80], [80, 81], [80, 120]]) {
    const label = 'orientation-' + paper + '-' + height;
    const result = await page.evaluate(async ({ printer, paper, height, label }) => {
      const html = '<!doctype html><html><head><title>Orientation QA</title><style>' +
        '@page { size: ' + paper + 'mm ' + height + 'mm; margin: 0; }' +
        'html,body{margin:0;padding:0;width:' + paper + 'mm;background:white}' +
        '.marker{margin:5mm;width:36mm;height:3mm;background:black;print-color-adjust:exact;-webkit-print-color-adjust:exact}' +
        '</style></head><body><div class="marker"></div></body></html>';
      return window.__TAURI_INTERNALS__.invoke('native_print', { request: {
        branchId: 'orientation-qa', orderKey: label + '-' + crypto.randomUUID(),
        kind: 'kitchen', printer, width: paper === 58 ? 32 : 48, copies: 1,
        order: { dailyToken: label, type: 'takeaway', items: [{ name: 'Orientation QA', qty: 1 }] },
        receiptDocument: { html, heightMm: height }
      } });
    }, { printer, paper, height, label });
    if (!result.printed || result.duplicate) throw Error('Native orientation job not submitted: ' + label);
    await waitForPrintedPdf();
    await rename(pdf, join(out, label + '.pdf'));
  }

  async function printOrder(label, names, total) {
    created = undefined;
    paid = undefined;
    const newOrder = page.getByRole('link', { name: 'New order', exact: true }).first();
    await expect(newOrder).toBeVisible({ timeout: 30000 });
    await newOrder.click();
    await expect(page.getByRole('heading', { name: 'New order', exact: true })).toBeVisible();
    for (const name of names) {
      const quick = page.getByRole('button', { name: 'Add ' + name, exact: true });
      const item = page.getByRole('button', { name: new RegExp('^' + name + '(?:\\s|$)') });
      await quick.or(item).first().click();
    }
    let checkout = page.getByRole('complementary', { name: 'Checkout' });
    if (!await checkout.isVisible()) {
      await page.getByRole('button', { name: 'View order' }).click();
      checkout = page.getByRole('dialog', { name: 'Order' });
    }
    await checkout.getByText('Takeaway', { exact: true }).click();
    await checkout.getByRole('button', { name: 'Place order' }).click();
    await expect(page).toHaveURL(/\/orders(?:\?.*)?$/);
    if (!created?.verificationCode) throw Error('No real server-created invoice reference');
    await page.getByRole('button', { name: 'Filter' }).click();
    const filter = page.getByRole('dialog', { name: 'Filter orders' });
    await filter.getByText('List', { exact: true }).click();
    await filter.getByRole('button', { name: 'Show orders' }).click();
    const token = created.dailyToken;
    const more = page.getByRole('button', { name: 'More for order ' + token, exact: true });
    const row = page.getByRole('listitem').filter({ has: more });
    await more.click();
    await page.getByRole('menuitem', { name: 'Details' }).click();
    const details = page.getByRole('dialog', { name: 'Order #' + token });
    await details.getByRole('button', { name: 'Record payment for order ' + token }).click();
    const payment = page.getByRole('dialog', { name: 'Order #' + token }).last();
    await payment.getByLabel('Mark order as complete').check();
    await payment.getByRole('button', { name: /^Bank transfer/ }).click();
    await expect(row.getByText('Paid', { exact: true })).toBeVisible();
    await expect(row.getByText('Done', { exact: true })).toBeVisible();
    if (!paid || paid.paymentStatus !== 'paid' || paid.paymentMethod !== 'bank' || paid.total !== total
      || paid.verificationCode !== created.verificationCode) throw Error('Server payment/order mismatch: ' + label);
    await more.click();
    // Observe the installed app's measured receipt before its temporary
    // iframe is removed. Never replace the native IPC or printer call.
    await page.evaluate(() => {
      window.measuredReceipt = null;
      const frames = new MutationObserver(records => {
        for (const record of records) for (const frame of record.addedNodes) {
          if (!(frame instanceof HTMLIFrameElement) || !frame.srcdoc.includes('<article class="receipt"')) continue;
          frames.disconnect();
          frame.addEventListener('load', () => {
            const doc = frame.contentDocument;
            const observer = new MutationObserver(() => {
              if (!doc.head.textContent.includes('@page { size:')) return;
              window.measuredReceipt = '<!doctype html>' + doc.documentElement.outerHTML;
              observer.disconnect();
            });
            observer.observe(doc.head, { childList: true });
          }, { once: true });
        }
      });
      frames.observe(document.body, { childList: true });
    });
    await page.getByRole('menuitem', { name: 'Print receipt' }).click();
    const sent = page.getByText('Receipt submitted to Windows. Check printer output.');
    const failed = page.getByText(/^(Printing failed:|Could not submit the print job)/);
    // Surface the actual error before the toast disappears. Native confirmation can take 90s.
    await expect(sent.or(failed).first()).toBeVisible({ timeout: 100000 });
    if (await failed.count()) throw Error(await failed.first().innerText());
    await expect(sent).toBeVisible();
    const receipt = await page.evaluate(() => window.measuredReceipt);
    if (!receipt?.includes(paid.verificationCode)) throw Error('Missing measured receipt for ' + label);
    await writeFile(join(out, label + '-roll.html'), receipt);
    const response = await fetch(api + '/v/' + paid.verificationCode);
    const html = await response.text();
    if (!response.ok || !names.every(name => html.includes(name)) || !html.includes('Paid')) {
      throw Error('Saved invoice does not match ' + label + ' order');
    }
    await writeFile(join(out, label + '-order.json'), JSON.stringify({
      orderId: paid._id, verificationCode: paid.verificationCode, total: paid.total,
      paymentStatus: paid.paymentStatus, paymentMethod: paid.paymentMethod, lineCount: names.length,
    }, null, 2));
    await waitForPrintedPdf();
    if (label === 'short') await rename(pdf, join(out, 'short-receipt.pdf'));
  }

  await page.evaluate(() => { location.hash = '/orders'; });
  await printOrder('short', ['Chicken Karahi'], 1160);
  await printOrder('long', ['Chicken Karahi', ...Array.from({ length: 8 }, (_, i) =>
    'Receipt QA side ' + String(i + 1).padStart(2, '0'))], 2088);
  const media = JSON.parse((await readFile(join(out, 'queue-media.json'), 'utf8')).replace(/^\uFEFF/, ''));
  if (!media.narrowFormAccepted) {
    const engine = await chromium.launch({ channel: 'msedge', headless: true });
    try {
      const roll = await engine.newPage({ javaScriptEnabled: false });
      await roll.route('**/*', route => route.abort());
      for (const label of ['short', 'long']) {
        await roll.setContent(await readFile(join(out, label + '-roll.html'), 'utf8'));
        await roll.pdf({ path: join(out, label + '-roll.pdf'), preferCSSPageSize: true, printBackground: true });
      }
    } finally {
      await engine.close();
    }
  }
} catch (error) {
  const page = browser.contexts()[0]?.pages()[0];
  if (page) {
    console.error('Installed app stopped at:', page.url());
    await page.screenshot({ path: join(out, 'installed-app-failure.png') }).catch(() => {});
  }
  throw error;
} finally {
  await browser.close();
}
