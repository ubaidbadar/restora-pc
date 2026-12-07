"""Compare the actual renderer's output to the HTML screenshot and Windows PDF artwork."""
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter, ImageStat
import sys

def normalized(image):
    image = image.convert("L")
    ink = image.point(lambda x: 255 if x < 210 else 0)
    bounds = ink.getbbox()
    assert bounds, "Empty receipt"
    return image.crop(bounds)

def compare(a, b, label):
    a, b = normalized(a), normalized(b)
    assert abs(a.width / a.height - b.width / b.height) < 0.055, f"{label}: receipt aspect ratio changed"
    size = (250, 450)
    a = a.resize(size).filter(ImageFilter.GaussianBlur(1.4))
    b = b.resize(size).filter(ImageFilter.GaussianBlur(1.4))
    error = ImageStat.Stat(ImageChops.difference(a, b)).mean[0] / 255
    assert error < 0.10, f"{label}: normalized visual error {error:.3f}"
    print(f"{label}: normalized visual error {error:.3f}")

root = Path(sys.argv[1])
for width in (32, 48):
    native = Image.open(root / f"receipt-{width}.png").convert("L")
    web = Image.open(root / f"web-{width}.png")
    # A real, visibly dark logo occupies the top centre of the receipt.
    logo = native.crop((native.width // 4, 25, native.width * 3 // 4, 170))
    assert ImageStat.Stat(logo).mean[0] < 235, f"{width}: missing receipt logo"
    compare(native, web, f"{width}-column native/browser")
if len(sys.argv) > 2:
    import fitz
    pdf = fitz.open(sys.argv[2])
    assert len(pdf) == 1, "Windows split a single receipt"
    pix = pdf[0].get_pixmap(matrix=fitz.Matrix(3, 3), alpha=False)
    printed = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    printed.save(root / "windows-pdf.png")
    compare(Image.open(root / "receipt-48.png"), printed, "Actual Windows PDF/browser artwork")
