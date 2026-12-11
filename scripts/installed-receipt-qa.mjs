import { createRequire } from 'node:module';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('../.github/order-page-e2e/node_modules/playwright');
const { expect } = require('../.github/order-page-e2e/node_modules/@playwright/test');
const out = process.env.RESTORA_RECEIPT_QA_DIR;
const printer = process.env.RESTORA_E2E_PRINTER;
const api = 'http://127.0.0.1:18764';
const desktopEntry = 'https://app.restora.live/index.html';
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
  const quick = page.getByRole('button', { name: 'Add Chicken Karahi', exact: true });
  if (await quick.count()) await quick.click();
  else await page.getByRole('button', { name: /^Chicken Karahi(?:\s|$)/ }).first().click();
  let checkout = page.getByRole('complementary', { name: 'Checkout' });
  if (!await checkout.isVisible()) {
    await page.getByRole('button', { name: 'View order' }).click();
    checkout = page.getByRole('dialog', { name: 'Order' });
  }
  await checkout.getByText('Takeaway', { exact: true }).click();
  await checkout.getByRole('button', { name: 'Place order' }).click();
  await expect(page).toHaveURL(/\/orders$/);
  if (!created?.verificationCode) throw Error('No real server-created invoice reference');
  await page.getByRole('button', { name: 'Filter' }).click();
  const filter = page.getByRole('dialog', { name: 'Filter orders' });
  await filter.getByText('List', { exact: true }).click();
  await filter.getByRole('button', { name: 'Show orders' }).click();
  const token = created.dailyToken;
  const row = page.getByRole('listitem').filter({ hasText: '#' + token });
  const more = row.getByRole('button', { name: 'More for order ' + token });
  await more.click();
  await page.getByRole('menuitem', { name: 'Details' }).click();
  const details = page.getByRole('dialog', { name: 'Order #' + token });
  await details.getByRole('button', { name: 'Record payment for order ' + token }).click();
  const payment = page.getByRole('dialog', { name: 'Order #' + token }).last();
  await payment.getByLabel('Mark order as complete').check();
  await payment.getByRole('button', { name: /^Bank transfer\b/ }).click();
  await expect(row.getByText('Paid', { exact: true })).toBeVisible();
  await expect(row.getByText('Done', { exact: true })).toBeVisible();
  if (!paid || paid.paymentStatus !== 'paid' || paid.paymentMethod !== 'bank' || paid.total !== 1160 || paid.verificationCode !== created.verificationCode) throw Error('Server payment/order mismatch');
  await page.screenshot({ path: join(out, 'installed-order-paid.png') });
  await more.click();
  await page.getByRole('menuitem', { name: 'Print receipt' }).click();
  await expect(page.getByText('Receipt submitted to Windows. Check printer output.')).toBeVisible({ timeout: 30000 });
  const verified = await fetch(api + '/v/' + paid.verificationCode);
  const html = await verified.text();
  if (!verified.ok || !html.includes('Rs 1,160') || !html.includes('Chicken Karahi') || !html.includes('Paid')) throw Error('Real public invoice verification failed');
  await writeFile(join(out, 'verification-page.html'), html);
  await writeFile(join(out, 'order-evidence.json'), JSON.stringify({ orderId: paid._id, verificationCode: paid.verificationCode, total: paid.total, paymentStatus: paid.paymentStatus, paymentMethod: paid.paymentMethod, writes }, null, 2));
  await page.screenshot({ path: join(out, 'installed-print-submitted.png') });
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
