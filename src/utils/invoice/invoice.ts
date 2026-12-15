// Embedded in the receipt document only. Never import this as an application stylesheet.
export default `
*, *::before, *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html, body {
  width: 100%;
  background: #ffffff;
  color: #111111;
  font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-weight: 500;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

.receipt {
  width: 100%;
  margin: 0 auto;
  background: #ffffff;
  color: #111111;
}

.light .receipt {
  padding: 3.5mm;
}

.professional .receipt {
  padding: 6mm 3.5mm;
}

.mono {
  font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  font-variant-numeric: tabular-nums;
}

.header {
  border-bottom: 1.5px solid #111111;
}

.light .header {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding-bottom: 10px;
}

.professional .header {
  text-align: center;
  padding-bottom: 16px;
}

.brand-mark {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.light .brand-mark {
  flex-shrink: 0;
  width: var(--logo-size, 32px);
  height: var(--logo-size, 32px);
}

.professional .brand-mark {
  width: 48px;
  height: 48px;
  margin-bottom: 10px;
}

.light .brand-info {
  min-width: 0;
}

.brand-name {
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.15;
  text-transform: uppercase;
  color: #111111;
}

.light .brand-name {
  font-size: 15px;
}

.professional .brand-name {
  font-size: 18px;
}

.brand-address {
  font-weight: 500;
  color: #333333;
}

.light .brand-address {
  margin-top: 2px;
  font-size: 9.5px;
  line-height: 1.3;
}

.professional .brand-address {
  margin-top: 4px;
  font-size: 10.5px;
  line-height: 1.4;
}

.brand-tax-ids {
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #444444;
}

.light .brand-tax-ids {
  margin-top: 2px;
  font-size: 8.5px;
  line-height: 1.3;
}

.professional .brand-tax-ids {
  margin-top: 4px;
  font-size: 9px;
  line-height: 1.35;
}

.meta-section {
  border-bottom: 1px dashed #999999;
}

.light .meta-section {
  padding: 10px 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.professional .meta-section {
  padding: 16px 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px 12px;
}

.light .meta-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
  font-size: 10px;
  line-height: 1.35;
}

.light .meta-primary {
  font-weight: 700;
  color: #111111;
}

.light .meta-secondary {
  font-weight: 500;
  color: #333333;
  text-align: right;
}

.light .items-section {
  padding-top: 10px;
}

.professional .items-section {
  padding-top: 12px;
}

.items-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
}

.items-table thead th {
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #333333;
  border-bottom: 1.5px solid #111111;
  text-align: right;
}

.light .items-table thead th {
  font-size: 8px;
  padding: 0 0 8px;
}

.professional .items-table thead th {
  font-size: 8.5px;
  padding: 0 0 12px;
}

.items-table thead th:first-child {
  text-align: left;
}

.light .items-table thead th:first-child {
  width: 48%;
}

.professional .items-table thead th:first-child {
  width: 46%;
}

.items-table thead th:nth-child(2) {
  text-align: center;
}

.light .items-table thead th:nth-child(2) {
  width: 11%;
}

.professional .items-table thead th:nth-child(2) {
  width: 12%;
}

.light .items-table thead th:nth-child(3) {
  width: 18%;
}

.professional .items-table thead th:nth-child(3) {
  width: 19%;
}

.items-table thead th:nth-child(4) {
  width: 23%;
}

.items-table tbody td {
  font-weight: 500;
  vertical-align: top;
  color: #111111;
}

.light .items-table tbody td {
  padding: 8px 0;
  font-size: 10.5px;
  line-height: 1.3;
  border-bottom: 1px solid #eaeaea;
}

.professional .items-table tbody td {
  padding: 12px 0;
  font-size: 11px;
  line-height: 1.35;
  border-bottom: 1px solid #e5e5e5;
}

.items-table tbody tr:last-child td {
  border-bottom: 1px dashed #999999;
}

.light .items-table tbody tr:last-child td {
  padding-bottom: 10px;
}

.professional .items-table tbody tr:last-child td {
  padding-bottom: 12px;
}

.item-name {
  font-weight: 600;
  padding-right: 6px;
  word-break: break-word;
}

.item-qty {
  text-align: center;
  font-weight: 600;
}

.item-rate, .item-amount {
  text-align: right;
}

.item-amount {
  font-weight: 700;
}

.totals-section {
  position: relative;
  border-bottom: 1px dashed #999999;
}

.light .totals-section {
  padding: 10px 0;
}

.professional .totals-section {
  padding: 16px 0;
}

.summary-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  color: #222222;
}

.light .summary-row {
  font-size: 10.5px;
  line-height: 1.55;
}

.professional .summary-row {
  font-size: 11px;
  line-height: 1.45;
  padding: 3px 0;
}

.summary-label {
  font-weight: 500;
}

.summary-value {
  font-weight: 600;
}

.total-row {
  border-top: 1.5px solid #111111;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
}

.light .total-row {
  margin-top: 8px;
  padding-top: 10px;
}

.professional .total-row {
  margin-top: 13px;
  padding-top: 16px;
}

.total-label {
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #111111;
}

.light .total-label {
  font-size: 11.5px;
}

.professional .total-label {
  font-size: 12px;
}

.total-value {
  font-weight: 700;
  color: #111111;
  letter-spacing: -0.02em;
}

.light .total-value {
  font-size: 15px;
}

.professional .total-value {
  font-size: 16px;
}

.paid-stamp-overlay {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) rotate(-12deg);
  border: 1.5px dashed rgba(17, 17, 17, 0.38);
  border-radius: 3px;
  text-align: center;
  pointer-events: none;
  user-select: none;
  z-index: 2;
}

.light .paid-stamp-overlay {
  padding: 10px 20px;
}

.professional .paid-stamp-overlay {
  padding: 12px 24px;
}

.paid-stamp-title {
  display: block;
  font-weight: 700;
  letter-spacing: 0.14em;
  line-height: 1.05;
  color: rgba(17, 17, 17, 0.34);
  text-transform: uppercase;
}

.light .paid-stamp-title {
  font-size: 18px;
}

.professional .paid-stamp-title {
  font-size: 20px;
}

.paid-stamp-method {
  display: block;
  font-weight: 700;
  letter-spacing: 0.18em;
  line-height: 1.1;
  color: rgba(17, 17, 17, 0.34);
  text-transform: uppercase;
}

.light .paid-stamp-method {
  margin-top: 3px;
  font-size: 9px;
}

.professional .paid-stamp-method {
  margin-top: 4px;
  font-size: 9.5px;
}

.verify-section {
  border-bottom: 1px dashed #999999;
}

.light .verify-section {
  padding: 10px 0;
  display: flex;
  align-items: center;
  gap: 4px;
}

.professional .verify-section {
  padding: 16px 0;
  text-align: center;
}

/* The SVG already includes its required white quiet zone. */
.light .verify-section:has(.qr-box) {
  padding-block: 6px;
}

.professional .verify-section:has(.qr-box) {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding-block: 9px;
}

.qr-box {
  display: flex;
  flex-shrink: 0;
}

.light .verify-info {
  min-width: 0;
}

.verify-title {
  font-weight: 700;
  color: #111111;
}

.light .verify-title {
  font-size: 9.5px;
  line-height: 1.3;
}

.professional .verify-title {
  font-size: 10px;
}

.professional p.verify-section {
  margin-top: 12px;
}

.verify-url {
  font-weight: 500;
  color: #444444;
  word-break: break-all;
}

.light .verify-url {
  margin-top: 2px;
  font-size: 8px;
  line-height: 1.3;
}

.professional .verify-url {
  margin-top: 4px;
  font-size: 8.5px;
}

.light .footer {
  padding-top: 10px;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.professional .footer {
  padding-top: 16px;
  text-align: center;
}

.thank-you {
  font-weight: 700;
  color: #111111;
}

.light .thank-you {
  font-size: 10px;
}

.professional .thank-you {
  font-size: 11.5px;
  padding-bottom: 16px;
}

.print-meta {
  font-weight: 500;
  color: #555555;
}

.light .print-meta {
  font-size: 8px;
}

.professional .print-meta {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 8.5px;
  padding-top: 16px;
  border-top: 1px solid #ececec;
}

.professional .meta-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.professional .meta-item--right {
  text-align: right;
}

.professional .meta-label {
  font-size: 8.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #555555;
}

.professional .meta-value {
  font-size: 11px;
  font-weight: 700;
  color: #111111;
  line-height: 1.25;
}

/* The physical sheet uses the same metrics on screen and on paper. */
html {
  text-size-adjust: 100%;
  -webkit-text-size-adjust: 100%;
  print-color-adjust: exact;
}

body {
  width: 80mm;
  margin: 0 auto;
  overflow-wrap: anywhere;
}

.brand-mark img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: grayscale(1);
}

.tax-number { display: inline-block; max-width: 100%; }
.meta-item, .meta-row > *, .footer > * { min-width: 0; }
.item-name small { display: block; font-weight: 500; }
.note { font-style: italic; }
.summary-row, .total-row { gap: 6px; }
.summary-value, .total-value { text-align: right; }
.status { margin-top: 8px; border: 2px solid; text-align: center; font: bold 12px sans-serif; }
.header, tr, .totals-section, .verify-section, .footer { break-inside: avoid; }

.qr-box svg { width: 72px; height: 72px; }
.light .qr-box svg { width: 48px; height: 48px; }
.professional .meta-item:last-child:nth-child(odd) { grid-column: 1 / -1; }
.print-meta { flex-shrink: 0; white-space: nowrap; }

/* Preserve readable amounts and a square QR on narrow rolls. */
body.narrow { width: 58mm; }
.narrow .receipt { padding-inline: 3mm; container-type: inline-size; }
.narrow .items-table thead th { font-size: 7px; letter-spacing: 0; }
.narrow .items-table thead th:first-child { width: 38%; }
.narrow .items-table thead th:nth-child(2) { width: 11%; }
.narrow .items-table thead th:nth-child(3) { width: 23%; }
.narrow .items-table thead th:nth-child(4) { width: 28%; }
.narrow .items-table tbody td { font-size: 10px; }
.narrow .paid-stamp-overlay { padding: 7px 9px; }
.narrow .paid-stamp-title { font-size: 15px; }
.narrow .paid-stamp-method { font-size: 8px; letter-spacing: .08em; }
.narrow .footer { flex-wrap: wrap; }
.professional.narrow .print-meta { flex-wrap: wrap; gap: 4px; }

/* On a 58 mm roll, large side margins can leave only 32 mm for the table.
   Reserve room for Qty and four-digit rates before wrapping dish names. */
@container (max-width: 150px) {
  .narrow .items-table thead th:first-child { width: auto; }
  .narrow .items-table thead th:nth-child(2) { width: 18px; }
  .narrow .items-table thead th:nth-child(3) { width: 33px; }
  .narrow .items-table thead th:nth-child(4) { width: 37px; }
  .narrow .total-row { flex-wrap: wrap; }
  .narrow .total-value { margin-left: auto; }
}
`;
