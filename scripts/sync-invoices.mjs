// From restora-pc, run node scripts/sync-invoices.mjs ../restora-web
// after committing template changes in restora-web. This copies the exact web
// snapshot and refreshes invoice-source.json with its commit and file hashes.
// CI checks that pinned snapshot without fetching a private repo at runtime.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const patch = new URL('windows-top-trim.patch', import.meta.url);
const lock = new URL('invoice-source.json', import.meta.url);
const files = [
  'hooks/useReceiptShortcut.ts',
  'pages/settings_page/index.tsx',
  'pages/settings_page/invoice_fields.tsx',
  'pages/settings_page/invoice_settings_form.tsx',
  'pages/settings_page/invoice_settings_form.test.tsx',
  'pages/settings_page/kitchen_preview.tsx',
  'pages/settings_page/receipt_preview.tsx',
  'pages/settings_page/kitchen_sample.ts',
  'pages/settings_page/print_preview_frame.tsx',
  'pages/settings_page/printers/receipt_layout.tsx',
  'pages/settings_page/printers/receipt_margins.tsx',
  'pages/settings_page/restaurant_fields.tsx',
  'pages/settings_page/restaurant_tab.tsx',
  'pages/settings_page/save_bar.tsx',
  'pages/settings_page/settings_section.tsx',
  'pages/settings_page/settings_form.tsx',
  'pages/settings_page/settings_form.test.tsx',
  'pages/settings_page/settings_nav.test.tsx',
  'pages/settings_page/settings_sections.tsx',
  'ui/tabs.tsx',
  'utils/browser_paper_width.ts',
  'utils/print_order.ts',
  'utils/receipt_calibration.ts',
  'utils/kitchen_print.ts',
  'utils/payment_breakdown.ts',
  'utils/invoice_verification.ts',
  'utils/invoice/invoice.ts',
  ...['jetbrains-mono', 'plus-jakarta-sans'].flatMap(name => [
    'utils/invoice/' + name + '.woff2', 'utils/invoice/' + name + '-LICENSE.txt',
  ]),
];
function digest(file, data) {
  const bytes = file.endsWith('.woff2') ? data : data.toString().replaceAll('\r\n', '\n');
  return createHash('sha256').update(bytes).digest('hex');
}
export function verifyInvoices() {
  const { hashes, desktopPatch } = JSON.parse(readFileSync(lock, 'utf8'));
  if (desktopPatch !== digest('patch', readFileSync(patch))) throw Error('Refresh the Windows top trim patch pin');
  for (const file of files) {
    if (digest(file, readFileSync(new URL('src/' + file, root))) !== hashes[file]) {
      throw Error(file + ' differs from the pinned Restora Web invoice. Update the web source and run scripts/sync-invoices.mjs.');
    }
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cwd = process.argv[2];
  if (cwd) {
    const git = (...args) => execFileSync('git', args, { cwd });
    const commit = git('rev-parse', 'HEAD').toString().trim();
    const entries = files.map(file => [file, git('show', commit + ':src/' + file)]);
    const hashes = {};
    for (const [file, data] of entries) {
      writeFileSync(new URL('src/' + file, root), data);
    }
    // Replay the local-only Windows adjustment on each web refresh. Fail on source drift.
    execFileSync('git', ['apply', fileURLToPath(patch)], { cwd: root });
    const desktopPatch = digest('patch', readFileSync(patch));
    for (const file of files) {
      hashes[file] = digest(file, readFileSync(new URL('src/' + file, root)));
    }
    writeFileSync(lock, JSON.stringify({ repository: 'ubaidbadar/restora-web', commit, desktopPatch, hashes }, null, 2) + '\n');
  }
  verifyInvoices();
}
