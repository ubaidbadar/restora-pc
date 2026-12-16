"""Compare the actual renderer's output to the HTML screenshot and Windows PDF artwork."""
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter, ImageStat
import sys
import json
import fitz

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
    # Inspect the real, uncropped PDF, not just a screenshot of its ink.
    metrics = json.loads((root / f"roll-metrics-{width}.json").read_text())
    assert len(metrics) == 12, "Missing receipt size regression samples"
    for layout in ("light", "professional", "standard", "lite"):
        heights = []
        for sample in sorted((m for m in metrics if m["layout"] == layout), key=lambda m: m["count"]):
            with fitz.open(root / sample["filename"]) as pdf:
                assert len(pdf) == 1, f"{sample['filename']}: unexpected pagination"
                page = pdf[0]
                physical_width = page.rect.width * 25.4 / 72
                physical_height = page.rect.height * 25.4 / 72
                assert abs(physical_width - (58 if width == 32 else 80)) <= 0.5, f"{sample['filename']}: wrong roll width"
                assert abs(physical_height - sample["heightMm"]) <= 0.5, f"{sample['filename']}: incorrect PDF length"
                pix = page.get_pixmap(matrix=fitz.Matrix(3, 3), colorspace=fitz.csGRAY, alpha=False)
                ink = Image.frombytes("L", (pix.width, pix.height), pix.samples).point(lambda v: 255 if v < 210 else 0)
                bounds = ink.getbbox()
                assert bounds, "Blank PDF"
                trailing = (pix.height - bounds[3]) * physical_height / pix.height
                assert trailing <= 12, f"{sample['filename']}: excessive trailing paper ({trailing:.2f} mm)"
                assert "Restora" in page.get_text(), f"{sample['filename']}: missing footer"
                heights.append(physical_height)
        assert len(heights) == 3 and heights[0] < heights[1] < heights[2], f"{layout}: paper length must grow with receipt content"
if len(sys.argv) > 2:
    pdf = fitz.open(sys.argv[2])
    assert len(pdf) == 1, "Windows split a single receipt"
    pix = pdf[0].get_pixmap(matrix=fitz.Matrix(3, 3), alpha=False)
    printed = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    layout = sys.argv[3] if len(sys.argv) > 3 else "light"
    printed.save(root / ("windows-professional-pdf.png" if layout == "professional" else "windows-pdf.png"))
    expected = root / ("professional-48.png" if layout == "professional" else "receipt-48.png")
    compare(Image.open(expected), printed, "Actual Windows PDF/" + layout + " browser artwork")
