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
    assert native.width >= (700 if width == 32 else 1050), f"{width}: artwork is not high resolution"
    remote = Image.open(root / f"remote-logo-{width}.png").convert("L")
    no_logo = Image.open(root / f"no-logo-{width}.png").convert("L")
    assert native.size == remote.size, "Downloaded logo changed receipt layout"
    disabled = Image.open(root / f"qr-disabled-{width}.png")
    assert disabled.height < native.height - native.width * 0.20, "Disabled QR still consumes paper"
    assert no_logo.height <= native.height, "Missing logo reserved extra space"
    # The square QA logo is at the left of the compact header.
    logo = remote.crop((int(remote.width * 0.027), int(remote.width * 0.027), int(remote.width * 0.174), int(remote.width * 0.15)))
    assert logo.point(lambda p: 255 if p < 180 else 0).getbbox(), f"{width}: downloaded logo missing"
    compare(native, remote, f"{width}-column data/remote logo")
    compare(native, web, f"{width}-column native/browser")
    professional = Image.open(root / f"professional-{width}.png").convert("L")
    professional_web = Image.open(root / f"web-professional-{width}.png")
    assert professional.width >= (700 if width == 32 else 1050), f"{width}: professional artwork is not high resolution"
    compare(professional, professional_web, f"{width}-column professional native/browser")
if len(sys.argv) > 2:
    import fitz
    pdf = fitz.open(sys.argv[2])
    assert len(pdf) == 1, "Windows split a single receipt"
    pix = pdf[0].get_pixmap(matrix=fitz.Matrix(3, 3), alpha=False)
    printed = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    layout = sys.argv[3] if len(sys.argv) > 3 else "light"
    printed.save(root / ("windows-professional-pdf.png" if layout == "professional" else "windows-pdf.png"))
    expected = root / ("professional-48.png" if layout == "professional" else "receipt-48.png")
    compare(Image.open(expected), printed, "Actual Windows PDF/" + layout + " browser artwork")
