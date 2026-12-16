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
const server = await createServer({ configFile: false, resolve: { alias: { '@shared': join(process.cwd(), 'shared') } }, server: { host: '127.0.0.1', port: 0, strictPort: true }, optimizeDeps: { entries: ['src/utils/print_order.ts', 'src/utils/receipt_document.ts'], include: ['react', 'qrcode'] } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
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
      const { buildPrintHtml, mountPrintFrame } = await import('/src/utils/print_order.ts');
      const { prepareReceiptDocument, prepareKitchenDocument } = await import('/src/utils/receipt_document.ts');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#444'; ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = 'white'; ctx.fillRect(30, 30, 68, 68);
      const logo = canvas.toDataURL('image/png');
      const header = { restaurant: 'Tandoor House', branch: 'Main branch · Kot Khan Muhammad, Faisalabad', logo, ntn: '1234567-8', strn: '3277876543210', showVerificationQr: true, layout: 'light' };
      const bytes = Array.from(Uint8Array.from(atob(logo.split(',')[1]), c => c.charCodeAt(0)));
      const remote = await prepareReceiptDocument(order, width, { ...header, logo: 'https://pub-test.r2.dev/r_qa/logos/logo.png' }, bytes);
      const missing = await prepareReceiptDocument(order, width, { ...header, logo: undefined });
      for (const invalid of [undefined, [1, 2, 3]]) {
        const fallback = await prepareReceiptDocument(order, width, { ...header, logo: 'https://unavailable.invalid/logo.png' }, invalid);
        if (fallback.html.includes('<img') || !fallback.html.includes('2,071')) throw Error('Logo fallback failed');
      }
      const shortOrder = { ...order, items: [{ itemId: '1', name: 'Doodh Patti', qty: 1, price: 100 }, { itemId: '2', name: 'Chicken Tikka', qty: 1, price: 420 }], subtotal: 520, taxRate: 5, tax: 26, total: 546, paymentMethod: 'bank' };
      const shortReceipt = await prepareReceiptDocument(shortOrder, width, { ...header, showVerificationQr: false });
      if (!shortReceipt.html.includes('BANK')) throw Error('Short bank-paid receipt did not render');
      const html = buildPrintHtml(order, 'receipt', width, header);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      if (!doc.body.classList.contains('light') || doc.querySelectorAll('th').length !== 4 || !doc.querySelector('.paid-stamp-overlay') || !doc.querySelector('.logo') ||
          !doc.querySelector('.verify-section svg') || !doc.querySelector('.verify-info') || !doc.querySelector('.total-row').textContent.includes('2,071') || !doc.body.textContent.includes('Restora')) {
        throw new Error('Light receipt template lost required invoice content');
      }
      const professionalHeader = { ...header, layout: 'professional' };
      const documents = [];
      for (const candidate of [header, professionalHeader]) {
        for (const showVerificationQr of [false, true]) {
          const prepared = await prepareReceiptDocument(order, width, { ...candidate, showVerificationQr });
          const parsed = new DOMParser().parseFromString(prepared.html, 'text/html');
          if (!parsed.body.classList.contains(candidate.layout) || parsed.querySelectorAll('tbody tr').length !== order.items.length ||
              !parsed.querySelector('.meta-section')?.textContent.includes(order.takenBy) || parsed.querySelector('.footer')?.textContent.includes(order.takenBy) ||
              Boolean(parsed.querySelector('.verify-section svg')) !== showVerificationQr ||
              !parsed.querySelector('.logo')?.getAttribute('src')?.startsWith('data:image/') ||
              !parsed.head.textContent.includes('@page') || !parsed.querySelector('meta[http-equiv="Content-Security-Policy"]') ||
              !Number.isFinite(prepared.heightMm) || prepared.heightMm <= 0) {
            throw Error('Embedded HTML receipt lost content, assets or page settings');
          }
          documents.push({ ...prepared, layout: candidate.layout, qr: showVerificationQr });
        }
      }
      const professionalHtml = buildPrintHtml(order, 'receipt', width, professionalHeader);
      const professionalDoc = new DOMParser().parseFromString(professionalHtml, 'text/html');

      if (!professionalDoc.body.classList.contains('professional') ||
          Array.from(professionalDoc.querySelectorAll('.meta-label'), label => label.textContent).join('|') !== 'INVOICE|DATE|ORDER|TIME|Served by' ||
          !professionalDoc.querySelector('.verify-info') || !professionalDoc.body.textContent.includes('Powered by Restora')) {
        throw new Error('Professional receipt template lost required invoice content');
      }
      const disabled = buildPrintHtml(order, 'receipt', width, { ...header, showVerificationQr: false });
      const defaults = buildPrintHtml(order, 'receipt', width, { restaurant: header.restaurant, logo });
      const kitchen = buildPrintHtml(order, 'kitchen', width, header);
      const parse = value => new DOMParser().parseFromString(value, 'text/html');
      for (const candidate of [disabled, defaults, kitchen]) {
        if (parse(candidate).querySelector('.verify-section')) throw Error('Verification QR must be opt-in and receipt-only');
      }
      for (const change of [{ pendingSync: true }, { paymentPendingSync: true }, { status: 'cancelled' }]) {
        if (parse(buildPrintHtml({ ...order, ...change }, 'receipt', width, header)).querySelector('.paid-stamp-overlay')) throw Error('Invalid paid stamp');
      }
      const unpaid = parse(buildPrintHtml({ ...order, paymentStatus: 'unpaid', paymentMethod: undefined }, 'receipt', width, header));
      if (unpaid.querySelector('.paid-stamp-overlay') || /\bUNPAID\b/.test(unpaid.body.textContent)) throw Error('Unpaid invoice must have no payment stamp or label');
      const cancelled = parse(buildPrintHtml({ ...order, status: 'cancelled' }, 'receipt', width, header));
      if (!cancelled.body.textContent.includes('CANCELLED')) throw Error('Cancellation warning missing');
      async function measure(markup) {
        const { frame, ready } = mountPrintFrame(markup, width === 32 ? '58' : '80');
        try {
          const { doc } = await ready;
          return '<!doctype html>' + doc.documentElement.outerHTML;
        } finally {
          frame.remove();
        }
      }
      const automatic = { darkerText: true };
      // The photographed order lost the last digit of every amount.
      const example = {
        ...order, dailyToken: 2, subtotal: 3510, total: 3510, tax: 0, taxRate: 0,
        paymentStatus: 'unpaid', paymentMethod: undefined,
        items: [
          ['Beef Makhni', 1, 2400], ['Roti Per Head', 3, 80], ['Raita', 3, 50],
          ['Water Bottle', 1, 120], ['Salad', 2, 80], ['Teon Pack', 1, 140], ['Tea', 3, 100],
        ].map(([name, qty, price], index) => ({ name, qty, price, itemId: String(index) })),
      };
      const { calibratedReceiptHtml } = await import('/src/utils/receipt_calibration.ts');
      const paper = width === 32 ? '58' : '80';
      const heads = width === 32
        ? [32, 44, 47.3, 48, 52.5, ...[378, 384, 420].map(dots => dots * 25.4 / 203)]
        : [60, 64, 68.3, 71, 72, 576 * 25.4 / 203, 79.45];
      for (const layout of ['light', 'professional']) {
        const sampleHeader = { restaurant: 'QA restaurant', layout };
        const source = buildPrintHtml(example, 'receipt', width, sampleHeader);
        for (const printableMm of heads) {
          const profile = { ...automatic, printableMm };
          const { frame, ready } = mountPrintFrame(calibratedReceiptHtml(source, profile), paper);
          try {
            const { doc } = await ready;
            const body = doc.body.getBoundingClientRect();
            const amounts = Array.from(doc.querySelectorAll('.item-amount'), cell => cell.textContent);
            if (amounts.join('|') !== '2,400|240|150|120|160|140|300' ||
                !doc.querySelector('.total-value').textContent.includes('3,510')) throw Error('Incorrect order amounts');
            for (const cell of doc.querySelectorAll('.item-amount,.item-rate,.total-value,th')) {
              const range = doc.createRange();
              range.selectNodeContents(cell);
              const bounds = range.getBoundingClientRect();
              if (bounds.right > body.right + 0.35 ||
                  bounds.left < body.left - 0.35 ||
                  range.getClientRects().length > 1) throw Error('Clipped or split column: ' + cell.textContent + ' at ' + printableMm);
            }
          } finally { frame.remove(); }
        }
      }
      const ticket = { ...example, dailyToken: '2 REPRINT', items: example.items.slice(0, 1) };
      const single = await prepareKitchenDocument(ticket, width, 'lite', { ...automatic, printableMm: heads.at(-1) });
      const image = await createImageBitmap(new Blob([Uint8Array.from(single.png)]));
      if (image.width > 1200 || image.height >= image.width || single.heightMm >= Number(paper)) throw Error('Invalid short ticket dimensions');
      image.close();
      // Simulate a driver whose validated custom form differs from its default.
      // The second measurement must use the new width and never submit a job.
      const { printTarget } = await import('/src/utils/printer_calibration.ts');
      const calls = [];
      const margins = { top: 2.5, bottom: 4, left: 1, right: 3 };
      const custom = { ...automatic, margins };
      const defaultMm = width === 32 ? 52.5 : 72;
      const actualMm = width === 32 ? 47.3 : 68.3;
      window.__TAURI_INTERNALS__ = { invoke: async (command, args) => {
        if (command !== 'native_printer_geometry') throw Error('Unexpected job during measurement');
        calls.push(args.heightMm);
        return { paperWidthMm: Number(paper), printableWidthMm: args.heightMm ? actualMm : defaultMm, leftMm: 2 };
      } };
      try {
        const target = await printTarget('qa', 'test queue', width === 32 ? 48 : 32);
        const revised = await prepareKitchenDocument(ticket, target.width, 'lite', { ...target.calibration, margins });
        const reference = await prepareKitchenDocument(ticket, width, 'lite', { ...custom, printableMm: actualMm });
        if (revised.heightMm !== reference.heightMm || revised.png.length !== reference.png.length ||
            revised.png.some((byte, index) => reference.png[index] !== byte)) throw Error('Reflow changed manual margins');
        if (target.width !== width || revised.printableMm !== actualMm || calls.length !== 3 ||
            calls[2] !== revised.heightMm) throw Error('Custom form was not remeasured');
      } finally { delete window.__TAURI_INTERNALS__; }
      const calibrated = [];
      for (const layout of ['light', 'professional', 'standard', 'lite']) {
        const receipt = layout === 'light' || layout === 'professional';
        const prepare = calibration => receipt
          ? prepareReceiptDocument(order, width, { ...header, layout }, undefined, calibration)
          : prepareKitchenDocument(shortOrder, width, layout, calibration);
        const printableMm = width === 32 ? 48 : 72;
        const padded = await prepare(custom);
        const sidesOnly = await prepare({ ...automatic, margins: { ...margins, top: 0, bottom: 0 } });
        const nativePadded = await prepare({ ...custom, printableMm });
        if (Math.abs(padded.heightMm - sidesOnly.heightMm - 6.5) > 0.11 ||
            Math.abs(padded.heightMm - nativePadded.heightMm - 0.5) > 0.2) throw Error('Extra spacing changed measured length: ' + layout);
        const adjusted = mountPrintFrame(padded.html, paper);
        try {
          const { doc } = await adjusted.ready;
          const body = doc.body.getBoundingClientRect();
          const rect = doc.querySelector(receipt ? '.receipt' : '.kot').getBoundingClientRect();
          const spaces = [rect.top - body.top, body.right - rect.right, body.bottom - rect.bottom, rect.left - body.left];
          if (spaces.some((px, i) => Math.abs(px * 25.4 / 96 - [2.5, 3, 4, 1][i]) > 0.05)) throw Error('Incorrect manual margins');
        } finally { adjusted.frame.remove(); }
        const raster = await prepare({ ...automatic, printableMm });
        const builtIn = layout === 'professional' ? 6 : layout === 'lite' ? 3 : 3.5;
        for (const top of [-1.5, -6]) {
          const trimmed = await prepare({ ...automatic, printableMm, margins: { top, left: 0, right: 0, bottom: 0 } });
          if (Math.abs(raster.heightMm - trimmed.heightMm - Math.min(-top, builtIn)) > 0.11) {
            throw Error('Top correction did not stop at the content edge: ' + layout);
          }
        }
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(raster.png)]));
        if (Math.abs(bitmap.height / bitmap.width * printableMm - raster.heightMm) > 0.25) throw Error('Distorted thermal artwork');
        bitmap.close();
        const browserDocument = await prepare(automatic);
        if (Math.abs(browserDocument.heightMm - raster.heightMm - 0.5) > 0.2) throw Error('Thermal and browser layout differ: ' + layout);
        const { frame, ready } = mountPrintFrame(browserDocument.html, width === 32 ? '58' : '80');
        try {
          const { doc } = await ready;
          const article = doc.querySelector(receipt ? '.receipt' : '.kot');
          const rect = article.getBoundingClientRect();
          const body = doc.body.getBoundingClientRect();
          const near = (a, b) => Math.abs(a - b) < 0.3;
          if (!near(body.width, (width === 32 ? 58 : 80) * 96 / 25.4)
              || !near(rect.left, body.left)
              || !near(body.right, rect.right)) throw Error('Calibrated receipt exceeds roll: ' + layout);
          if (doc.defaultView.getComputedStyle(doc.querySelector('.items-table th')).color !== 'rgb(0, 0, 0)') throw Error('Thermal text is not black');
          calibrated.push({ png: raster.png, customPng: nativePadded.png, customHeightMm: nativePadded.heightMm, margins, layout, heightMm: raster.heightMm, widthMm: width === 32 ? 58 : 80, printableMm });
        } finally { frame.remove(); }
      }
      const rollDocuments = [];
      for (const layout of ['light', 'professional', 'standard', 'lite']) {
        const receipt = layout === 'light' || layout === 'professional';
        for (const count of [1, 5, 24]) {
          const items = Array.from({ length: count }, (_, index) => ({
            ...order.items[index % order.items.length], itemId: String(index),
            name: 'QA item ' + (index + 1) + ' ' + order.items[index % order.items.length].name,
          }));
          const sample = { ...order, items };
          const profile = { darkerText: true, margins: { top: 1, bottom: 2, left: 0, right: 0 } };
          const prepared = receipt
            ? await prepareReceiptDocument(sample, width, { ...header, layout }, undefined, profile)
            : await prepareKitchenDocument(sample, width, layout, profile);
          rollDocuments.push({ ...prepared, layout, count });
        }
      }
      return { html: await measure(html), remote, missing, professionalHtml: await measure(professionalHtml), documents, calibrated, rollDocuments };
    }, { order, width });

    for (const sample of result.calibrated) {
      await writeFile(join(out, 'thermal-' + width + '-' + sample.layout + '.png'), Buffer.from(sample.png));
      await writeFile(join(out, 'custom-' + width + '-' + sample.layout + '.png'), Buffer.from(sample.customPng));
      delete sample.customPng;
      delete sample.png;
    }
    await writeFile(join(out, 'calibrated-' + width + '.json'), JSON.stringify(result.calibrated, null, 2));
    // Keep 80 mm snapshots below the Windows artwork decoder’s 1200 px limit.
    const sheet = await browser.newPage({ viewport: { width: 400, height: 1200 }, deviceScaleFactor: 3.75 });
    async function snapshot(html, name) {
      await sheet.setContent(html);
      await sheet.evaluate(async width => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images, image => image.decode()));
        const style = selector => getComputedStyle(document.querySelector(selector));
        const bounds = selector => document.querySelector(selector).getBoundingClientRect();
        const near = (x, y) => Math.abs(x - y) < 0.2;
        const professional = document.body.classList.contains('professional');
        const paper = width === 32 ? 58 : 80;
        if (document.fonts.size !== 2 || [...document.fonts].some(face => face.status !== 'loaded')) throw Error('Missing offline fonts');
        if (!near(bounds('body').width, paper * 96 / 25.4) || document.body.scrollWidth > Math.ceil(bounds('body').width)) throw Error('Wrong paper width');
        if (!near(parseFloat(style('.receipt').paddingTop), (professional ? 6 : 3.5) * 96 / 25.4) ||
            !near(parseFloat(style('.receipt').paddingLeft), (paper === 58 ? 3 : 3.5) * 96 / 25.4)) throw Error('Wrong sheet padding');
        if (style('.paid-stamp-overlay').position !== 'absolute' || style('.paid-stamp-overlay').borderTopStyle !== 'dashed' ||
            style('.total-row').borderTopStyle !== 'solid' || style('.totals-section').borderBottomStyle !== 'dashed') throw Error('Wrong stamp or borders');
        if (document.querySelector('.logo')) {
          const logo = bounds('.brand-mark');
          const expectedLogoSize = professional ? 48 : Math.max(32, Math.min(56, Math.ceil(bounds('.brand-info').height)));
          if (!near(logo.width, expectedLogoSize) || !near(logo.width, logo.height)) throw Error('Wrong logo size');
          if (professional ? !near(logo.left + logo.width / 2, bounds('body').left + bounds('body').width / 2)
            : !near(bounds('.brand-info').left - logo.right, 10)) throw Error('Logo alignment');
        }
        if (document.querySelector('.qr-box')) {
          const qr = bounds('.qr-box svg');
          const box = bounds('.qr-box');
          if (!near(box.width, qr.width) || !near(box.height, qr.height)) throw Error('QR has an outer frame');
          if (!near(qr.width, professional ? 72 : 48) || !near(qr.height, qr.width)) throw Error('QR dimensions');
        }
        for (const cell of document.querySelectorAll('th, .item-rate, .item-amount, .summary-value')) {
          const range = document.createRange();
          range.selectNodeContents(cell);
          if (range.getClientRects().length > 1) throw Error('Unexpected wrap: ' + cell.textContent);
        }
      }, width);
      if (name) await sheet.locator('body').screenshot({ path: join(out, name + '-' + width + '.png') });
    }
    await snapshot(result.remote.html, 'remote-logo');
    await snapshot(result.missing.html, 'no-logo');
    await snapshot(result.html, 'web');
    await snapshot(result.professionalHtml, 'web-professional');
    for (const document of result.documents) {
      await snapshot(document.html, document.layout === 'professional' ? (document.qr ? 'professional' : null) : (document.qr ? 'receipt' : 'qr-disabled'));
      const pdf = await sheet.pdf({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false });
      await writeFile(join(out, 'embedded-' + document.layout + '-' + width + '-' + (document.qr ? 'qr' : 'no-qr') + '.pdf'), pdf);
    }
    const rollMetrics = [];
    for (const document of result.rollDocuments) {
      await sheet.setContent(document.html);
      await sheet.evaluate(async () => {
        await window.document.fonts.ready;
        await Promise.all(Array.from(window.document.images, image => image.decode()));
      });
      const filename = 'roll-' + document.layout + '-' + width + '-' + document.count + '.pdf';
      await sheet.pdf({ path: join(out, filename), preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false });
      rollMetrics.push({ filename, layout: document.layout, count: document.count, heightMm: document.heightMm });
    }
    await writeFile(join(out, 'roll-metrics-' + width + '.json'), JSON.stringify(rollMetrics));
    await sheet.close();
  }
  console.log('PASS: rendered paid four-column logo receipts at both widths.');
} finally {
  if (browser) await browser.close();
  await server.close();
}
