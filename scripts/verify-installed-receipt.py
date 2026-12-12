from pathlib import Path
import json
import sys

import fitz
import zxingcpp
from PIL import Image

root = Path(sys.argv[1])
queue = json.loads((root / 'queue-media.json').read_text(encoding='utf-8-sig'))


def measure(label, filename):
    evidence = json.loads((root / f'{label}-order.json').read_text())
    assert evidence['paymentMethod'] == 'bank' and evidence['paymentStatus'] == 'paid'
    with fitz.open(root / filename) as doc:
        assert len(doc) == 1, f'{filename}: receipt split across pages'
        page = doc[0]
        pix = page.get_pixmap(matrix=fitz.Matrix(4, 4), colorspace=fitz.csGRAY)
        image = Image.frombytes('L', (pix.width, pix.height), pix.samples)
        bounds = image.point(lambda v: 255 if v < 210 else 0).getbbox()
        assert bounds, f'{filename}: blank output'
        left, top, right, bottom = bounds
        image.crop((left-24, top-24, right+24, bottom+24)).save(root / f'{Path(filename).stem}.png')
        width = page.rect.width * 25.4 / 72
        height = page.rect.height * 25.4 / 72
        expected = 'https://restora.live/v/' + evidence['verificationCode']
        codes = zxingcpp.read_barcodes(image, formats=zxingcpp.BarcodeFormat.QRCode)
        assert [code.text for code in codes] == [expected], f'{filename}: QR does not match saved order'
        return dict(widthMm=round(width, 2), heightMm=round(height, 2),
                    inkHeightMm=round(height * (bottom-top) / pix.height, 2),
                    footerGapMm=round(height * (pix.height-bottom) / pix.height, 2),
                    lines=evidence['lineCount'], qrMatchesOrder=True)


def verify_roll(pages):
    for label, page in pages.items():
        assert abs(page['widthMm'] - 80) <= 2 and page['footerGapMm'] <= 10, f'{label}: roll sizing failed'
    assert pages['long']['heightMm'] > pages['short']['heightMm'] + 5, 'Roll did not grow with added lines'


receipts = {'short': measure('short', 'short-receipt.pdf'), 'long': measure('long', 'installed-app-receipt.pdf')}
assert receipts['long']['inkHeightMm'] > receipts['short']['inkHeightMm'] + 5, 'Printed content did not grow'
result = dict(queue=queue, receipts=receipts)
if queue['narrowFormAccepted'] or any(abs(page['widthMm'] - 80) <= 2 for page in receipts.values()):
    verify_roll(receipts)
else:
    # The stock Windows PDF driver can force Letter. Check that reported
    # media, then verify the actual @page rules in a custom-size PDF engine.
    print('::warning::Windows PDF driver rejected 80 mm. Physical thermal paper size remains unverified.')
    for page in receipts.values():
        assert abs(page['widthMm'] - queue['gdiAfterMm'][0]) <= 2, 'Unexpected Windows media width'
    result['roll'] = {label: measure(label, f'{label}-roll.pdf') for label in receipts}
    verify_roll(result['roll'])
(root / 'uncropped-receipt-measurements.json').write_text(json.dumps(result, indent=2) + '\n')
print(json.dumps(result))
