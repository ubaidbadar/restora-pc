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
      const { renderReceiptPng, prepareReceiptDocument } = await import('/src/utils/receipt_raster.ts');
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#444'; ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = 'white'; ctx.fillRect(30, 30, 68, 68);
      const logo = canvas.toDataURL('image/png');
      const header = { restaurant: 'Tandoor House', branch: 'Main branch · Kot Khan Muhammad, Faisalabad', logo, showVerificationQr: true, layout: 'light' };
      const png = await renderReceiptPng(order, width, header);
      // Exercise the actual production remote-logo path, with encoded downloaded
      // bytes, rather than only the data-URL fixture.
      const bytes = Array.from(Uint8Array.from(atob(logo.split(',')[1]), c => c.charCodeAt(0)));
      const remote = await renderReceiptPng(order, width, { ...header, logo: 'https://pub-test.r2.dev/r_qa/logos/logo.png' }, bytes);
      const missing = await renderReceiptPng(order, width, { ...header, logo: undefined });
      if (remote.length < 1000 || missing.length < 1000) throw Error('Logo receipt rendering failed');
      const offlineLogo = await renderReceiptPng(order, width, { ...header, logo: 'https://unavailable.invalid/logo.png' });
      const corruptLogo = await renderReceiptPng(order, width, header, [1, 2, 3]);
      if (offlineLogo.length < 1000 || corruptLogo.length < 1000) throw Error('An unavailable logo blocked the receipt');
      const shortOrder = { ...order, items: [{ itemId: '1', name: 'Doodh Patti', qty: 1, price: 100 }, { itemId: '2', name: 'Chicken Tikka', qty: 1, price: 420 }], subtotal: 520, taxRate: 5, tax: 26, total: 546, paymentMethod: 'bank' };
      const shortReceipt = await renderReceiptPng(shortOrder, width, { ...header, showVerificationQr: false });
      if (shortReceipt.length < 1000) throw Error('Short bank-paid receipt did not render');
      const html = buildPrintHtml(order, 'receipt', width, header);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      if (!doc.body.classList.contains('light') || doc.querySelectorAll('th').length !== 4 || !doc.querySelector('.stamp') || !doc.querySelector('.logo') ||
          !doc.querySelector('.verification svg') || !doc.querySelector('.verification-copy') || !doc.querySelector('.grand').textContent.includes('2,071') || !doc.body.textContent.includes('Restora')) {
        throw new Error('Light receipt template lost required invoice content');
      }
      const professionalHeader = { ...header, layout: 'professional' };
      const documents = [];
      for (const candidate of [header, professionalHeader]) {
        for (const showVerificationQr of [false, true]) {
          const prepared = await prepareReceiptDocument(order, width, { ...candidate, showVerificationQr });
          const parsed = new DOMParser().parseFromString(prepared.html, 'text/html');
          if (!parsed.body.classList.contains(candidate.layout) || parsed.querySelectorAll('tbody tr').length !== order.items.length ||
              Boolean(parsed.querySelector('.verification svg')) !== showVerificationQr ||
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
      const professionalPng = await renderReceiptPng(order, width, professionalHeader);
      if (professionalPng.length < 1000 || !professionalDoc.body.classList.contains('professional') ||
          Array.from(professionalDoc.querySelectorAll('.meta-label'), label => label.textContent).join('|') !== 'INVOICE|DATE|ORDER|TIME' ||
          !professionalDoc.querySelector('.verification-copy') || !professionalDoc.body.textContent.includes('Powered by Restora')) {
        throw new Error('Professional receipt template lost required invoice content');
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
        await Promise.all(Array.from(d.images, image => image.decode()));
        const style = el => d.defaultView.getComputedStyle(el);
        const near = (actual, expected) => Math.abs(actual - expected) < .2;
        const unit = bounds.width / (width === 32 ? 440 : 580);
        // Body text under 2.4mm cannot be read off thermal paper.
        if (parseFloat(d.defaultView.getComputedStyle(d.body).fontSize) < 2.4 * 96 / 25.4) throw Error('Receipt text is too small to read');
        for (const text of d.querySelectorAll('.order-details .line span:first-child, .totals .line span:last-child, th')) {
          const range = d.createRange();
          range.selectNodeContents(text);
          if (new Set(Array.from(range.getClientRects(), r => Math.round(r.top))).size > 1) throw Error('Label or amount broke apart: ' + text.textContent);
        }
        const padding = 16 * unit;
        const bodyStyle = style(d.body);
        for (const side of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']) {
          if (!near(parseFloat(bodyStyle[side]), padding)) throw Error('Receipt outer padding is not equal');
        }
        const slot = d.querySelector('.logo-slot').getBoundingClientRect();
        if (!near(slot.height, nameBounds.height) || !near(logoBounds.height, nameBounds.height) || !near(slot.top, nameBounds.top) ||
            !near(nameBounds.left - slot.right, 8 * unit) || !near(slot.left - bounds.left, padding)) throw Error('Logo and details are not top-aligned with the approved 8px gap');
        const stampStyle = style(stamp);
        if (stampStyle.position !== 'absolute' || stampStyle.display !== 'flex' || stampStyle.flexDirection !== 'column' ||
            !near(parseFloat(stampStyle.gap), 6 * unit) || !near(parseFloat(stampStyle.paddingTop), 36 * unit) ||
            !near(parseFloat(stampStyle.paddingBottom), 36 * unit) || !near(parseFloat(stampStyle.paddingLeft), 24 * unit) ||
            !near(parseFloat(stampStyle.paddingRight), 24 * unit) || stampStyle.opacity !== '0.45' || stampStyle.borderRadius !== '0px' ||
            style(stamp.querySelector('b')).fontWeight !== '500' || style(stamp.querySelector('span')).fontWeight !== '500' ||
            !d.defaultView.getComputedStyle(stamp, '::before').backgroundImage.includes('repeating-linear-gradient')) throw Error('Stamp differs from approved design');
        const spacing = 12 * unit;
        for (const rule of d.querySelectorAll('.rule')) {
          if (!near(parseFloat(style(rule).marginTop), spacing) || !near(parseFloat(style(rule).marginBottom), spacing)) throw Error('Dashed divider spacing differs');
        }
        if (!near(parseFloat(style(d.querySelector('th')).paddingBottom), spacing) || !near(parseFloat(style(d.querySelector('tbody td')).paddingTop), spacing) ||
            !near(parseFloat(style(d.querySelector('.grand')).marginTop), spacing) || !near(parseFloat(style(d.querySelector('.grand')).paddingTop), spacing)) throw Error('Solid divider spacing differs');
        const breakdown = d.querySelector('.totals-breakdown');
        const grand = d.querySelector('.grand');
        if (parseFloat(style(breakdown).minHeight) > 0) throw Error('Totals reserve height for stamp');
        const stampBounds = stamp.getBoundingClientRect();
        if (stampBounds.left < bounds.left || stampBounds.right > bounds.right) throw Error('Stamp exceeds receipt width');
        // Overlap with dividers is deliberate. Labels and values remain above the stamp.
        for (const label of d.querySelectorAll('.totals-breakdown .line > span, .grand > span')) {
          if (style(label).zIndex !== '1' || style(label).backgroundColor !== 'rgb(255, 255, 255)') throw Error('Stamp can obscure totals');
        }
        const totalHeight = bounds.height;
        const totalTop = grand.top;
        const breakdownHeight = breakdown.getBoundingClientRect().height;
        stamp.remove();
        if (Math.abs(d.body.getBoundingClientRect().height - totalHeight) > .1 || Math.abs(d.querySelector('.grand').getBoundingClientRect().top - totalTop) > .1) throw Error('Paid stamp increased receipt height');
        // Compare separately generated paid/unpaid markup with identical totals.
        const comparison = document.createElement('iframe');
        comparison.style.cssText = frame.style.cssText;
        comparison.srcdoc = buildPrintHtml({ ...order, paymentStatus: 'unpaid' }, 'receipt', width, { ...header, showVerificationQr: false });
        await new Promise(resolve => { comparison.onload = resolve; document.body.appendChild(comparison); });
        try {
          const other = comparison.contentDocument;
          await other.fonts.ready;
          await Promise.all(Array.from(other.images, image => image.decode()));
          if (Math.abs(other.body.getBoundingClientRect().height - totalHeight) > .1 ||
              Math.abs(other.querySelector('.totals-breakdown').getBoundingClientRect().height - breakdownHeight) > .1 ||
              Math.abs(other.querySelector('.grand').getBoundingClientRect().top - totalTop) > .1) throw Error('Paid and unpaid invoices have different layout heights');
        } finally { comparison.remove(); }
      } finally { frame.remove(); }
      const professionalFrame = document.createElement('iframe');
      professionalFrame.style.cssText = 'position:absolute;left:-10000px;width:80mm;height:1400px';
      professionalFrame.srcdoc = professionalHtml;
      await new Promise(resolve => { professionalFrame.onload = resolve; document.body.appendChild(professionalFrame); });
      try {
        const d = professionalFrame.contentDocument;
        await d.fonts.ready;
        await Promise.all(Array.from(d.images, image => image.decode()));
        const style = element => d.defaultView.getComputedStyle(element);
        const head = d.querySelector('.head');
        const logo = d.querySelector('.logo-slot').getBoundingClientRect();
        const details = d.querySelector('.head-details').getBoundingClientRect();
        const verification = d.querySelector('.verification');
        if (style(head).flexDirection !== 'column' || Math.abs((logo.left + logo.width / 2) - (details.left + details.width / 2)) > 0.2 ||
            style(verification).flexDirection !== 'column' || style(verification).textAlign !== 'center' ||
            style(d.querySelector('.stamp')).position !== 'absolute' || style(d.querySelector('.grand')).borderTopStyle !== 'double') {
          throw Error('Professional receipt alignment, QR, stamp or total styling changed');
        }
      } finally { professionalFrame.remove(); }
      const noQr = await renderReceiptPng(order, width, { ...header, showVerificationQr: false });
      return { png, html, remote, missing, noQr, professionalPng, professionalHtml, documents };
    }, { order, width });
    await writeFile(join(out, 'receipt-' + width + '.png'), Buffer.from(result.png));
    await writeFile(join(out, 'remote-logo-' + width + '.png'), Buffer.from(result.remote));
    await writeFile(join(out, 'no-logo-' + width + '.png'), Buffer.from(result.missing));
    await writeFile(join(out, 'qr-disabled-' + width + '.png'), Buffer.from(result.noQr));
    await writeFile(join(out, 'professional-' + width + '.png'), Buffer.from(result.professionalPng));
    for (const document of result.documents) {
      const printPage = await browser.newPage();
      await printPage.setContent(document.html);
      const pdf = await printPage.pdf({ preferCSSPageSize: true, printBackground: true, displayHeaderFooter: false });
      await writeFile(join(out, 'embedded-' + document.layout + '-' + width + '-' + (document.qr ? 'qr' : 'no-qr') + '.pdf'), pdf);
      await printPage.close();
    }
    const reference = await browser.newPage({ viewport: { width: 303, height: 1200 }, deviceScaleFactor: 2 });
    await reference.setContent(result.html);
    await reference.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images, image => image.decode())); });
    await reference.locator('body').screenshot({ path: join(out, 'web-' + width + '.png') });
    const lightQr = await reference.locator('.verification svg').boundingBox();
    await reference.close();
    const professionalReference = await browser.newPage({ viewport: { width: 303, height: 1400 }, deviceScaleFactor: 2 });
    await professionalReference.setContent(result.professionalHtml);
    await professionalReference.evaluate(async () => { await document.fonts.ready; await Promise.all(Array.from(document.images, image => image.decode())); });
    await professionalReference.locator('body').screenshot({ path: join(out, 'web-professional-' + width + '.png') });
    const professionalQr = await professionalReference.locator('.verification svg').boundingBox();
    if (!lightQr || !professionalQr || lightQr.width >= professionalQr.width * 0.7 || Math.abs(lightQr.width - lightQr.height) > 0.1) throw Error('Light QR must be square and substantially smaller than Professional');
    await professionalReference.close();
  }
  console.log('PASS: rendered paid four-column logo receipts at both widths.');
} finally {
  if (browser) await browser.close();
  await server.close();
}
