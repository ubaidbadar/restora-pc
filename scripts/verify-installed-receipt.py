from pathlib import Path
import sys, json, fitz, cv2, numpy as np

root = Path(sys.argv[1])
queue = json.loads((root / 'queue-media.json').read_text(encoding='utf-8-sig'))
receipts = {}
for label, filename in [('short', 'short-receipt.pdf'), ('long', 'installed-app-receipt.pdf')]:
    evidence = json.loads((root / f'{label}-order.json').read_text())
    assert evidence['paymentMethod'] == 'bank' and evidence['paymentStatus'] == 'paid'
    with fitz.open(root / filename) as doc:
        assert len(doc) == 1, f'{label}: receipt split across pages'
        page = doc[0]
        pix = page.get_pixmap(matrix=fitz.Matrix(4, 4), alpha=False)
        img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
        gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
        coords = cv2.findNonZero((gray < 210).astype(np.uint8))
        assert coords is not None, f'{label}: blank driver output'
        x, y, w, h = cv2.boundingRect(coords)
        crop = img[max(0, y-24):y+h+24, max(0, x-24):x+w+24]
        cv2.imwrite(str(root / f'{label}-receipt.png'), cv2.cvtColor(crop, cv2.COLOR_RGB2BGR))
        width_mm, height_mm = (page.rect.width * 25.4 / 72, page.rect.height * 25.4 / 72)
        gap_mm = height_mm * (pix.height - y - h) / pix.height
        expected = 'https://restora.live/v/' + evidence['verificationCode']
        decoded, _, _ = cv2.QRCodeDetector().detectAndDecode(crop)
        receipts[label] = dict(widthMm=round(width_mm, 2), heightMm=round(height_mm, 2),
                               footerGapMm=round(gap_mm, 2), lines=evidence['lineCount'],
                               qrMatchesOrder=decoded == expected)
result = dict(queue=queue, receipts=receipts)
(root / 'uncropped-receipt-measurements.json').write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps(result))
assert all(r['qrMatchesOrder'] for r in receipts.values()), 'Printed QR does not match a saved order'
assert queue['narrowFormAccepted'], 'Virtual driver did not expose 80 mm in GDI; cannot verify dynamic paper'
for label, receipt in receipts.items():
    assert abs(receipt['widthMm'] - 80) <= 2 and receipt['footerGapMm'] <= 10, f'{label}: output paper sizing failed'
assert receipts['long']['heightMm'] > receipts['short']['heightMm'] + 5, 'Paper height did not grow with added lines'
print('PASS: actual short and long Bank receipts printed on 80 mm media with dynamic height')
