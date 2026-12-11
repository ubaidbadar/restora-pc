from pathlib import Path
import sys, json, fitz, cv2, numpy as np
root = Path(sys.argv[1])
evidence = json.loads((root / 'order-evidence.json').read_text())
doc = fitz.open(root / 'installed-app-receipt.pdf')
assert len(doc) == 1, 'Receipt split across pages'
page = doc[0]
pix = page.get_pixmap(matrix=fitz.Matrix(4,4), alpha=False)
img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height,pix.width,3)
gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
coords = cv2.findNonZero((gray < 210).astype(np.uint8))
assert coords is not None, 'Blank driver output'
x,y,w,h = cv2.boundingRect(coords)
crop = img[max(0,y-24):y+h+24,max(0,x-24):x+w+24]
cv2.imwrite(str(root / 'installed-app-receipt.png'), cv2.cvtColor(crop,cv2.COLOR_RGB2BGR))
# Measure the actual page box before cropping for QR recognition.
mm_per_point = 25.4 / 72
width_mm = page.rect.width * mm_per_point
height_mm = page.rect.height * mm_per_point
footer_gap_mm = height_mm * (pix.height - (y + h)) / pix.height
size = {
    'expectedWidthMm': 80,
    'pageWidthMm': round(width_mm, 2),
    'pageHeightMm': round(height_mm, 2),
    'lastInkToPageBottomMm': round(footer_gap_mm, 2),
    'maxFooterGapMm': 10,
    'receiptSizingPassed': abs(width_mm - 80) <= 2 and footer_gap_mm <= 10,
}
(root / 'uncropped-receipt-measurements.json').write_text(json.dumps(size, indent=2) + '\n')
qr = cv2.QRCodeDetector()
expected = 'https://restora.live/v/' + evidence['verificationCode']
decoded, _, _ = qr.detectAndDecode(crop)
assert decoded == expected, f'Printed QR does not match server-issued reference: {decoded!r}'
assert evidence['paymentMethod'] == 'bank', 'Fixture used a payment method other than Bank transfer'
print('PASS: actual Windows printer PDF contains QR matching the order saved by the isolated backend')
print('Uncropped receipt geometry:', json.dumps(size))
assert size['receiptSizingPassed'], 'Windows PDF page did not match receipt width or left excess paper below the footer'
