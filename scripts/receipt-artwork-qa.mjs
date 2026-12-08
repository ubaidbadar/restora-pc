// Real Chromium layout regression: receipt data from the reported example.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
const require = createRequire(import.meta.url);
const { chromium } = require('../.github/order-page-e2e/node_modules/playwright');
const out = process.env.RESTORA_RECEIPT_QA_DIR;
if (!out) throw new Error('RESTORA_RECEIPT_QA_DIR is required');
await mkdir(out, { recursive: true });
const server = await createServer({ configFile: false, server: { host: '127.0.0.1', port: 0, strictPort: true }, optimizeDeps: { include: ['react'] } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 800, height: 900 }, deviceScaleFactor: 1 });
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  await page.route(origin + '/receipt-qa', route => route.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' }));
  await page.goto(origin + '/receipt-qa');
  const order = {
    _id: 'qa-1', verificationCode: 'AbCdEf0123456789_-abcd', branchId: 'qa', dailyToken: 1, type: 'dine_in', status: 'completed',
    items: [
      { itemId: '1', name: 'Chicken Karahi', qty: 1, price: 1350, sizeName: 'Half', addons: [{ name: 'Raita', price: 0 }] },
      { itemId: '2', name: 'Daal Mash', qty: 1, price: 350 },
      { itemId: '3', name: 'Roghni Naan', qty: 1, price: 60 },
      { itemId: '4', name: 'Tandoori Roti', qty: 1, price: 25 },
    ],
    subtotal: 1785, discount: 0, taxRate: 16, tax: 286, deliveryFee: 0, total: 2071,
    paymentMethod: 'cash', paymentStatus: 'paid', tableName: 'T1',
    takenBy: 'QA Staff', createdAt: '2026-12-07T03:06:00Z',
  };
  for (const width of [48, 32]) {
    const result = await page.evaluate(async ({ order, width }) => {
      const { buildPrintHtml } = await import('/src/utils/print_order.ts');
      const { renderReceiptPng } = await import('/src/utils/receipt_raster.ts');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#444'; ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = 'white'; ctx.fillRect(30, 30, 68, 68);
      const logo = canvas.toDataURL('image/png');
      const header = { restaurant: 'Tandoor House', branch: 'Main branch', logo, showVerificationQr: true };
      const png = await renderReceiptPng(order, width, header);
      // Exercise the actual production remote-logo path, with encoded downloaded
      // bytes, rather than only the data-URL fixture.
      const bytes = Array.from(Uint8Array.from(atob(logo.split(',')[1]), c => c.charCodeAt(0)));
      const remote = await renderReceiptPng(order, width, { ...header, logo: 'https://pub-test.r2.dev/r_qa/logos/logo.png' }, bytes);
      const missing = await renderReceiptPng(order, width, { ...header, logo: undefined });
      if (remote.length < 1000 || missing.length < 1000) throw Error('Logo receipt rendering failed');
      const html = buildPrintHtml(order, 'receipt', width, header);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      if (doc.querySelectorAll('th').length !== 4 || !doc.querySelector('.stamp') || !doc.querySelector('.logo') ||
          !doc.querySelector('.verification svg') || !doc.querySelector('.grand').textContent.includes('2,071') || !doc.body.textContent.includes('Printed')) {
        throw new Error('Receipt template lost required invoice content');
      }
      const disabled = buildPrintHtml(order, 'receipt', width, { ...header, showVerificationQr: false });
      const defaults = buildPrintHtml(order, 'receipt', width, { restaurant: header.restaurant, logo });
      const kitchen = buildPrintHtml(order, 'kitchen', width, header);
      const parse = value => new DOMParser().parseFromString(value, 'text/html');
      for (const candidate of [disabled, defaults, kitchen]) {
        if (parse(candidate).querySelector('.verification')) throw Error('Verification QR must be opt-in and receipt-only');
      }
      for (const change of [{ pendingSync: true }, { paymentPendingSync: true }, { status: 'cancelled' }]) {
        if (parse(buildPrintHtml({ ...order, ...change }, 'receipt', width, header)).querySelector('.stamp')) throw Error('Invalid paid stamp');
      }
      const unpaid = parse(buildPrintHtml({ ...order, paymentStatus: 'unpaid', paymentMethod: undefined }, 'receipt', width, header));
      if (unpaid.querySelector('.stamp') || /\bUNPAID\b/.test(unpaid.body.textContent)) throw Error('Unpaid invoice must have no payment stamp or label');
      const cancelled = parse(buildPrintHtml({ ...order, status: 'cancelled' }, 'receipt', width, header));
      if (!cancelled.body.textContent.includes('CANCELLED')) throw Error('Cancellation warning missing');
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:absolute;left:-10000px;width:80mm;height:1000px';
      frame.srcdoc = disabled;
      await new Promise(resolve => { frame.onload = resolve; document.body.appendChild(frame); });
      try {
        const d = frame.contentDocument;
        await d.fonts.ready;
        const bounds = d.body.getBoundingClientRect();
        const logoBounds = d.querySelector('.logo').getBoundingClientRect();
        const nameBounds = d.querySelector('.head-details').getBoundingClientRect();
        const stamp = d.querySelector('.stamp');
        if (logoBounds.right > nameBounds.left || logoBounds.top - bounds.top > 12) throw Error('Logo header is not compact');
        if (d.defaultView.getComputedStyle(stamp).position !== 'absolute') throw Error('Paid stamp is not absolute');
        const stampStyle = d.defaultView.getComputedStyle(stamp);
        if (stampStyle.borderTopStyle !== 'solid' || stampStyle.borderTopWidth !== stampStyle.borderBottomWidth) throw Error('Stamp must use one balanced outline');
        if (stampStyle.paddingTop !== stampStyle.paddingBottom || stampStyle.paddingLeft !== stampStyle.paddingRight || parseFloat(stampStyle.paddingLeft) < 3) throw Error('Stamp padding is uneven or too narrow');
        if (parseFloat(stampStyle.opacity) >= .88) throw Error('Stamp opacity not reduced');
        if (Math.abs(logoBounds.left - bounds.left) > 1 || nameBounds.left - logoBounds.right > 6) throw Error('Logo not flush left or header gap too wide');
        const spacing = 1.5 * 96 / 25.4;
        const near = value => Math.abs(parseFloat(value) - spacing) < .1;
        const style = el => d.defaultView.getComputedStyle(el);
        for (const rule of d.querySelectorAll('.rule')) {
          if (!near(style(rule).marginTop) || !near(style(rule).marginBottom)) throw Error('Dashed divider spacing differs');
        }
        if (!near(style(d.querySelector('th')).paddingBottom) || !near(style(d.querySelector('tbody td')).paddingTop) ||
            !near(style(d.querySelector('.grand')).marginTop) || !near(style(d.querySelector('.grand')).paddingTop)) throw Error('Solid divider spacing differs');
        const mm = 96 / 25.4;
        const expectedVertical = width === 32 ? 1.9 : 2.2;
        const expectedHorizontal = width === 32 ? 1.2 : 1.65;
        if (Math.abs(parseFloat(stampStyle.paddingTop) - expectedVertical * mm) > .1 ||
            Math.abs(parseFloat(stampStyle.paddingLeft) - expectedHorizontal * mm) > .1) throw Error('Stamp padding must match the increased vertical and horizontal insets');
        const stampBounds = stamp.getBoundingClientRect();
        const grand = d.querySelector('.grand').getBoundingClientRect();
        const lastRule = Array.from(d.querySelectorAll('.rule')).at(-1).getBoundingClientRect();
        if (stampBounds.bottom >= grand.top || stampBounds.top <= lastRule.bottom) throw Error('Stamp touches divider');
        const rows = d.querySelectorAll('.totals-breakdown .line');
        for (const row of rows) {
          const label = row.firstElementChild.getBoundingClientRect();
          const value = row.lastElementChild.getBoundingClientRect();
          if (label.right > stampBounds.left + 1 || value.left < stampBounds.right - 1) throw Error('Stamp overlaps totals lane');
        }
        const totalHeight = bounds.height;
        stamp.remove();
        if (Math.abs(d.body.getBoundingClientRect().height - totalHeight) > .1) throw Error('Paid stamp increased receipt height');
      } finally { frame.remove(); }
      const noQr = await renderReceiptPng(order, width, { ...header, showVerificationQr: false });
      return { png, html, remote, missing, noQr };
    }, { order, width });
    await writeFile(join(out, 'receipt-' + width + '.png'), Buffer.from(result.png));
    await writeFile(join(out, 'remote-logo-' + width + '.png'), Buffer.from(result.remote));
    await writeFile(join(out, 'no-logo-' + width + '.png'), Buffer.from(result.missing));
    await writeFile(join(out, 'qr-disabled-' + width + '.png'), Buffer.from(result.noQr));
    const reference = await browser.newPage({ viewport: { width: 303, height: 1200 }, deviceScaleFactor: 2 });
    await reference.setContent(result.html);
    await reference.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images, image => image.decode())); });
    await reference.locator('body').screenshot({ path: join(out, 'web-' + width + '.png') });
    await reference.close();
  }
  console.log('PASS: rendered paid four-column logo receipts at both widths.');
} finally {
  if (browser) await browser.close();
  await server.close();
}
