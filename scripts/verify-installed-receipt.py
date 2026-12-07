from pathlib import Path
import sys, json, fitz, cv2, numpy as np
root = Path(sys.argv[1])
evidence = json.loads((root / 'order-evidence.json').read_text())
doc = fitz.open(root / 'installed-app-receipt.pdf')
assert len(doc) == 1, 'Receipt split across pages'
pix = doc[0].get_pixmap(matrix=fitz.Matrix(4,4), alpha=False)
img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height,pix.width,3)
gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
coords = cv2.findNonZero((gray < 210).astype(np.uint8))
assert coords is not None, 'Blank driver output'
x,y,w,h = cv2.boundingRect(coords)
crop = img[max(0,y-24):y+h+24,max(0,x-24):x+w+24]
cv2.imwrite(str(root / 'installed-app-receipt.png'), cv2.cvtColor(crop,cv2.COLOR_RGB2BGR))
qr = cv2.QRCodeDetector()
expected = 'https://restora.live/v/' + evidence['verificationCode']
decoded, _, _ = qr.detectAndDecode(crop)
assert decoded == expected, f'Printed QR does not match server-issued reference: {decoded!r}'
print('PASS: actual Windows printer PDF contains QR matching the order saved by the isolated backend')
