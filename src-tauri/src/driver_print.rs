//! Render the same receipt through Windows GDI, rather than sending device-specific bytes.
#[derive(Clone, Copy, Default, Debug, PartialEq)]
struct Style {
    centered: bool,
    bold: bool,
    inverted: bool,
    scale: u8,
}

#[derive(Debug, PartialEq)]
enum Block {
    Text(String, Style),
    PaidStamp(u8),
    Image { columns: usize, rows: usize, bits: Vec<u8> },
}

fn blocks(bytes: &[u8]) -> Result<Vec<Block>, String> {
    let mut style = Style { scale: 1, ..Style::default() };
    let mut line = String::new();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'\n' => {
                out.push(Block::Text(std::mem::take(&mut line), style));
                i += 1;
            }
            0x1b if bytes.get(i + 1) == Some(&b'@') => {
                style = Style { scale: 1, ..Style::default() };
                i += 2;
            }
            0x1b | 0x1d => {
                let command = bytes.get(i + 1..i + 3).ok_or("Truncated receipt command")?;
                match (bytes[i], command[0]) {
                    (0x1b, b'a') => style.centered = command[1] == 1,
                    (0x1b, b'E') => style.bold = command[1] != 0,
                    (0x1d, b'B') => style.inverted = command[1] != 0,
                    (0x1d, b'!') => style.scale = ((command[1] & 0x0f) + 1).clamp(1, 4),
                    (0x1d, b'~') => {
                        if crate::slips::stamp_method(command[1]).is_none() {
                            return Err("Invalid receipt payment stamp".into());
                        }
                        out.push(Block::PaidStamp(command[1]));
                    }
                    (0x1d, b'V') => break,
                    (0x1d, b'v') => {
                        let head = bytes.get(i..i + 8).ok_or("Truncated receipt image")?;
                        let columns = usize::from(u16::from_le_bytes([head[4], head[5]]));
                        let rows = usize::from(u16::from_le_bytes([head[6], head[7]]));
                        if columns == 0 || columns > 64 || rows == 0 || rows > 160 {
                            return Err("Invalid receipt logo size".into());
                        }
                        let end = i + 8 + columns * rows;
                        let bits = bytes.get(i + 8..end).ok_or("Truncated receipt logo")?;
                        out.push(Block::Image { columns, rows, bits: bits.to_vec() });
                        i = end;
                        continue;
                    }
                    _ => return Err("Unsupported receipt drawing command".into()),
                }
                i += 3;
            }
            b @ b' '..=b'~' => {
                line.push(char::from(b));
                i += 1;
            }
            _ => return Err("Unexpected receipt data".into()),
        }
    }
    if !line.is_empty() {
        out.push(Block::Text(line, style));
    }
    while matches!(out.last(), Some(Block::Text(text, _)) if text.is_empty()) {
        out.pop();
    }
    Ok(out)
}

fn required_paper_height(content: &[Block], columns: usize) -> i16 {
    let printable_mm = if columns == 32 { 48.0 } else { 72.0 };
    let cell = printable_mm / columns as f64;
    let mut height = 8.0;
    for block in content {
        match block {
            Block::PaidStamp(_) => {},
            Block::Text(text, style) => {
                let scale = usize::from(style.scale.max(1));
                let count = text.len().div_ceil((columns / scale).max(1)).max(1);
                height += count as f64 * (cell * 1.6 * scale as f64 * 1.3 + 0.2);
            }
            Block::Image { columns: row_bytes, rows, .. } => {
                height += (*rows as f64) * cell / 12.0 + 2.5;
                let _ = row_bytes;
            }
        }
    }
    (height * 10.0).ceil().clamp(300.0, 30000.0) as i16
}

#[cfg(windows)]
pub fn configured_columns(printer: &str) -> Result<usize, String> {
    use windows::Win32::Graphics::Gdi::*;
    use windows::core::{HSTRING, PCWSTR, w};
    let name = HSTRING::from(printer);
    let dc = unsafe { CreateDCW(w!("WINSPOOL"), &name, PCWSTR::null(), None) };
    if dc.is_invalid() { return Err("Cannot read Windows printer settings".into()); }
    let dpi = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSX) };
    let printable = unsafe { GetDeviceCaps(Some(dc), HORZRES) };
    let _ = unsafe { DeleteDC(dc) };
    if dpi <= 0 || printable <= 0 { return Err("Invalid Windows paper settings".into()); }
    Ok(if i64::from(printable) * 254 < i64::from(dpi) * 600 { 32 } else { 48 })
}

#[cfg(not(windows))]
pub fn configured_columns(_printer: &str) -> Result<usize, String> {
    Err("Windows printing requires Windows".into())
}

#[cfg(windows)]
fn configured_receipt_dc(printer: &windows::core::HSTRING, height: i16) -> windows::Win32::Graphics::Gdi::HDC {
    use windows::Win32::Graphics::Gdi::*;
    use windows::core::{PCWSTR, w};
    let dc = unsafe { CreateDCW(w!("WINSPOOL"), printer, PCWSTR::null(), None) };
    if dc.is_invalid() { return dc; }
    let dpi = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSX) };
    let physical = unsafe { GetDeviceCaps(Some(dc), PHYSICALWIDTH) };
    // Fixed-sheet printers keep their selected Windows form. Only narrow media
    // gets a job-specific length, and its width comes from the actual driver.
    if dpi > 0 && physical > 0 {
        let width = (i64::from(physical) * 254 / i64::from(dpi)) as i16;
        if (400..=1000).contains(&width)
            && let Some(custom) = receipt_dc(printer, width, height, false)
        {
            let _ = unsafe { DeleteDC(dc) };
            return custom;
        }
    }
    dc
}

#[cfg(windows)]
fn receipt_dc(printer: &windows::core::HSTRING, width: i16, height: i16, landscape: bool) -> Option<windows::Win32::Graphics::Gdi::HDC> {
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::Graphics::Printing::{ClosePrinter, DocumentPropertiesW, OpenPrinterW, PRINTER_HANDLE};
    use windows::core::{PCWSTR, w};
    let mut handle = PRINTER_HANDLE::default();
    unsafe { OpenPrinterW(printer, &mut handle, None) }.ok()?;
    let dc = (|| {
        let size = unsafe { DocumentPropertiesW(None, handle, printer, None, None, 0) };
        if size < std::mem::size_of::<DEVMODEW>() as i32 || size > 1024 * 1024 { return None; }
        let mut buffer = vec![0u64; (size as usize).div_ceil(8)];
        let ptr = buffer.as_mut_ptr().cast::<DEVMODEW>();
        // DM_OUT_BUFFER=2, DM_IN_BUFFER=8, IDOK=1. Private driver bytes remain intact.
        if unsafe { DocumentPropertiesW(None, handle, printer, Some(ptr), None, 2) } != 1 { return None; }
        unsafe {
            (*ptr).dmFields = ((*ptr).dmFields | DM_PAPERSIZE | DM_PAPERWIDTH | DM_PAPERLENGTH | DM_ORIENTATION | DM_COPIES) & !DM_FORMNAME;
            (*ptr).Anonymous1.Anonymous1.dmPaperSize = 0;
            (*ptr).Anonymous1.Anonymous1.dmPaperWidth = width;
            (*ptr).Anonymous1.Anonymous1.dmPaperLength = height;
            (*ptr).Anonymous1.Anonymous1.dmOrientation = if landscape { 2 } else { 1 };
            (*ptr).Anonymous1.Anonymous1.dmCopies = 1;
            (*ptr).dmFormName = [0; 32];
        }
        let mut validated = vec![0u64; buffer.len()];
        let out = validated.as_mut_ptr().cast::<DEVMODEW>();
        if unsafe { DocumentPropertiesW(None, handle, printer, Some(out), Some(ptr), 10) } != 1 { return None; }
        let dc = unsafe { CreateDCW(w!("WINSPOOL"), printer, PCWSTR::null(), Some(out)) };
        if dc.is_invalid() { None } else { Some(dc) }
    })();
    let _ = unsafe { ClosePrinter(handle) };
    dc
}

// Read-only probe: DocumentProperties validates a job-local DEVMODE. Never
// change the printer's defaults. The resulting DC reports oriented dimensions.
#[cfg(windows)]
pub fn accepts_receipt_media(printer: &str, width_mm: f64, height_mm: f64, landscape: bool) -> bool {
    use windows::Win32::Graphics::Gdi::*;
    use windows::core::HSTRING;
    let Some(dc) = receipt_dc(
        &HSTRING::from(printer),
        (width_mm * 10.0).round() as i16,
        (height_mm * 10.0).round() as i16,
        landscape,
    ) else { return false; };
    let dx = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSX) };
    let dy = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSY) };
    let width = unsafe { GetDeviceCaps(Some(dc), PHYSICALWIDTH) };
    let height = unsafe { GetDeviceCaps(Some(dc), PHYSICALHEIGHT) };
    let _ = unsafe { DeleteDC(dc) };
    if dx <= 0 || dy <= 0 || width <= 0 || height <= 0 { return false; }
    let (expected_w, expected_h) = if landscape { (height_mm, width_mm) } else { (width_mm, height_mm) };
    (f64::from(width) * 25.4 / f64::from(dx) - expected_w).abs() <= 1.0
        && (f64::from(height) * 25.4 / f64::from(dy) - expected_h).abs() <= 1.0
}

#[cfg(windows)]
pub fn submit(printer: &str, bytes: &[u8], columns: usize) -> Result<(), String> {
    print(printer, bytes, columns, None)
}

#[cfg(not(windows))]
pub fn submit(_printer: &str, _bytes: &[u8], _columns: usize) -> Result<(), String> {
    Err("Windows driver printing requires Windows".into())
}

/// Draw the double-bordered rubber stamp in the unused middle of the totals.
/// No new row, page height, background fill or change to the current text cursor.
#[cfg(windows)]
fn draw_paid_stamp(
    dc: windows::Win32::Graphics::Gdi::HDC,
    center: (i32, i32),
    available: (i32, i32),
    method: &str,
) -> Result<(), String> {
    use windows::Win32::Foundation::{COLORREF, POINT};
    use windows::Win32::Graphics::Gdi::*;
    use windows::core::w;
    let (cx, cy) = center;
    let (width, height) = available;
    // In physical units the 12-degree rotated rectangle fits the allotted area.
    let angle = 12.0_f64.to_radians();
    let (sin, cos) = angle.sin_cos();
    let half_w = (f64::from(width) * 0.43).min(f64::from(height) * 1.5);
    let half_h = ((f64::from(height) * 0.48 - half_w * sin) / cos)
        .min(f64::from(height) * 0.36).max(1.0);
    let point = |x: f64, y: f64| POINT {
        x: cx + (x * cos + y * sin).round() as i32,
        y: cy + (-x * sin + y * cos).round() as i32,
    };
    let saved = unsafe { SaveDC(dc) };
    if saved == 0 { return Err("Cannot save Windows stamp drawing state".into()); }
    let color = COLORREF(0xa0a0a0);
    let pen = unsafe { CreatePen(PS_SOLID, (height / 30).max(1), color) };
    if pen.is_invalid() {
        let _ = unsafe { RestoreDC(dc, saved) };
        return Err("Cannot create payment stamp border".into());
    }
    let result = (|| {
        let old = unsafe { SelectObject(dc, HGDIOBJ(pen.0)) };
        if old.is_invalid() { return Err("Cannot select payment stamp border".into()); }
        for inset in [0.0, half_h * 0.14] {
            let x = half_w - inset;
            let y = half_h - inset;
            let border = [point(-x,-y), point(x,-y), point(x,y), point(-x,y), point(-x,-y)];
            if !unsafe { Polyline(dc, &border) }.as_bool() { return Err("Cannot draw payment stamp border".into()); }
        }
        let _ = unsafe { SetBkMode(dc, TRANSPARENT) };
        let _ = unsafe { SetTextColor(dc, color) };
        let lines = if method.is_empty() { vec![("PAID", 0.0, 1.0)] } else { vec![("PAID", -0.32, 0.9), (method, 0.42, 0.52)] };
        for (text, offset, size) in lines {
            let font_height = (half_h * size).max(1.0) as i32;
            let cell_width = ((half_w * 1.4 / text.len() as f64).min(f64::from(font_height) * 0.85)).max(1.0) as i32;
            let font = unsafe {
                CreateFontW(-font_height, cell_width, 120, 120, 700, 0, 0, 0,
                    DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, DEFAULT_QUALITY, 0, w!("Courier New"))
            };
            if font.is_invalid() { return Err("Cannot create payment stamp text".into()); }
            let object = HGDIOBJ(font.0);
            let old = unsafe { SelectObject(dc, object) };
            if old.is_invalid() {
                let _ = unsafe { DeleteObject(object) };
                return Err("Cannot select payment stamp text".into());
            }
            let wide: Vec<u16> = text.encode_utf16().collect();
            let start = point(-f64::from(cell_width * text.len() as i32) / 2.0, half_h * offset - f64::from(font_height) / 2.0);
            let drawn = unsafe { TextOutW(dc, start.x, start.y, &wide) }.as_bool();
            let _ = unsafe { SelectObject(dc, old) };
            let _ = unsafe { DeleteObject(object) };
            if !drawn { return Err("Cannot draw payment stamp text".into()); }
        }
        Ok(())
    })();
    let _ = unsafe { RestoreDC(dc, saved) };
    let _ = unsafe { DeleteObject(HGDIOBJ(pen.0)) };
    result
}

#[cfg(windows)]
fn print(printer: &str, bytes: &[u8], columns: usize, output: Option<&str>) -> Result<(), String> {
    use windows::Win32::Foundation::{COLORREF, SIZE};
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::Storage::Xps::{AbortDoc, DOCINFOW, EndDoc, EndPage, StartDocW, StartPage};
    use windows::core::{HSTRING, PCWSTR, w};

    let content = blocks(bytes)?;
    if content.is_empty() || !matches!(columns, 32 | 48) {
        return Err("Empty or invalid receipt".into());
    }
    let name = HSTRING::from(printer);
    let output = output.map(HSTRING::from);
    let paper_height = required_paper_height(&content, columns);
    // The driver's validated job-specific DEVMODE avoids changing any global printer preferences.
    // Some fixed-sheet drivers reject custom media; preserve working printing on those devices.
    let dc = configured_receipt_dc(&name, paper_height);
    if dc.is_invalid() {
        return Err("Cannot open the Windows printer driver".into());
    }
    let document = DOCINFOW {
        cbSize: std::mem::size_of::<DOCINFOW>() as i32,
        lpszDocName: w!("Restora POS slip"),
        lpszOutput: output.as_ref().map_or(PCWSTR::null(), |value| PCWSTR(value.as_ptr())),
        ..Default::default()
    };
    let result = (|| {
        let dpi_x = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSX) };
        let dpi_y = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSY) };
        let page_w = unsafe { GetDeviceCaps(Some(dc), HORZRES) };
        let page_h = unsafe { GetDeviceCaps(Some(dc), VERTRES) };
        if dpi_x <= 0 || dpi_y <= 0 || page_w <= 0 || page_h <= 0 {
            return Err("Invalid printer paper settings".into());
        }
        let mm = if columns == 32 { 48 } else { 72 };
        let width = (dpi_x * mm * 10 / 254).min(page_w);
        let left = (page_w - width) / 2;
        let cell = (width / columns as i32).max(1);
        let font_height = (cell * dpi_y * 16 / (dpi_x * 10)).max(1);
        let margin = (dpi_y / 12).max(1);
        let mut y = margin;
        if unsafe { StartDocW(dc, &document) } <= 0 {
            return Err("Windows could not start driver printing".into());
        }
        let draw = (|| {
            if unsafe { StartPage(dc) } <= 0 {
                return Err("Windows could not start the receipt page".into());
            }
            let next_page = |y: &mut i32, height: i32| -> Result<(), String> {
                if height > page_h - 2 * margin {
                    return Err("Printer page is too short for the receipt".into());
                }
                if *y + height > page_h - margin {
                    if unsafe { EndPage(dc) } <= 0 || unsafe { StartPage(dc) } <= 0 {
                        return Err("Windows could not continue the receipt".into());
                    }
                    *y = margin;
                }
                Ok(())
            };
            let mut remaining = content.into_iter();
            while let Some(block) = remaining.next() {
                match block {
                    Block::PaidStamp(code) => {
                        let method = crate::slips::stamp_method(code).ok_or("Invalid receipt payment stamp")?;
                        let line_height = font_height * 13 / 10 + 1;
                        // Measure the actual totals through the grand total. The stamp
                        // is drawn first, then black amounts over it, without advancing y.
                        let mut totals_height = 0;
                        for next in remaining.as_slice() {
                            if let Block::Text(text, style) = next {
                                let scale = usize::from(style.scale.max(1));
                                let count = text.len().div_ceil((columns / scale).max(1)).max(1);
                                totals_height += count as i32 * (font_height * scale as i32 * 13 / 10 + 1);
                                if text.starts_with("Total ") { break; }
                            }
                        }
                        let available_h = totals_height.max(line_height * 2).min(page_h - 2 * margin);
                        next_page(&mut y, available_h)?;
                        draw_paid_stamp(dc, (left + width / 2, y + available_h / 2), (width / 2, available_h), method)?;
                    }
                    Block::Text(text, style) => {
                        let scale = i32::from(style.scale.max(1));
                        let height = font_height * scale * 13 / 10 + 1;
                        let chunk = (columns / scale as usize).max(1);
                        let letters = text.as_bytes();
                        for line in letters.chunks(chunk).chain(
                            letters.is_empty().then_some(&[][..]),
                        ) {
                            next_page(&mut y, height)?;
                            if !line.is_empty() {
                                let font = unsafe {
                                    CreateFontW(
                                        -font_height * scale, cell * scale, 0, 0,
                                        if style.bold { 700 } else { 400 },
                                        0, 0, 0, DEFAULT_CHARSET, OUT_DEFAULT_PRECIS,
                                        CLIP_DEFAULT_PRECIS, DEFAULT_QUALITY, 0, w!("Courier New"),
                                    )
                                };
                                if font.is_invalid() {
                                    return Err("Windows could not create a receipt font".into());
                                }
                                let object = HGDIOBJ(font.0);
                                let old = unsafe { SelectObject(dc, object) };
                                if old.is_invalid() {
                                    let _ = unsafe { DeleteObject(object) };
                                    return Err("Windows could not select a receipt font".into());
                                }
                                let wide: Vec<u16> = line.iter().copied().map(u16::from).collect();
                                let mut size = SIZE::default();
                                let measured = unsafe { GetTextExtentPoint32W(dc, &wide, &mut size) }.as_bool();
                                let x = if style.centered { left + (width - size.cx).max(0) / 2 } else { left };
                                unsafe {
                                    let _ = SetBkMode(dc, if style.inverted { OPAQUE } else { TRANSPARENT });
                                    let _ = SetTextColor(dc, COLORREF(if style.inverted { 0xffffff } else { 0 }));
                                    let _ = SetBkColor(dc, COLORREF(if style.inverted { 0 } else { 0xffffff }));
                                }
                                let drawn = measured && size.cx <= page_w - x && unsafe { TextOutW(dc, x, y, &wide) }.as_bool();
                                unsafe {
                                    let _ = SelectObject(dc, old);
                                    let _ = DeleteObject(object);
                                }
                                if !drawn {
                                    return Err("Windows could not render receipt text on the selected paper".into());
                                }
                            }
                            y += height;
                        }
                    }
                    Block::Image { columns: row_bytes, rows, bits } => {
                        let w = row_bytes * 8;
                        let dest_w = (w as i32 * cell / 12).min(width).max(1);
                        let dest_h = (dest_w * rows as i32 * dpi_y / (w as i32 * dpi_x)).max(1);
                        next_page(&mut y, dest_h)?;
                        let mut pixels = Vec::with_capacity(w * rows * 4);
                        for b in bits {
                            for shift in (0..8).rev() {
                                let value = if b & (1 << shift) != 0 { 0 } else { 255 };
                                pixels.extend([value, value, value, 0u8]);
                            }
                        }
                        let info = BITMAPINFO {
                            bmiHeader: BITMAPINFOHEADER {
                            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                            biWidth: w as i32,
                            biHeight: -(rows as i32),
                            biPlanes: 1,
                            biBitCount: 32,
                                biCompression: BI_RGB.0,
                                ..Default::default()
                            },
                            ..Default::default()
                        };
                        let copied = unsafe {
                            StretchDIBits(
                                dc, left + (width - dest_w) / 2, y, dest_w, dest_h,
                                0, 0, w as i32, rows as i32, Some(pixels.as_ptr().cast()),
                                &info, DIB_RGB_COLORS, SRCCOPY,
                            )
                        };
                        if copied <= 0 {
                            return Err("Windows could not render the receipt logo".into());
                        }
                        y += dest_h + margin;
                    }
                }
            }
            if unsafe { EndPage(dc) } <= 0 || unsafe { EndDoc(dc) } <= 0 {
                return Err("Windows could not finish the driver print job".into());
            }
            Ok(())
        })();
        if draw.is_err() {
            let _ = unsafe { AbortDoc(dc) };
        }
        draw
    })();
    let _ = unsafe { DeleteDC(dc) };
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_receipt_commands_without_leaking_binary_data() {
        let mut p = crate::escpos::Escpos::new(32);
        p.align(crate::escpos::Side::Center);
        p.bold(true);
        p.size(2);
        p.line("Restora");
        p.size(1);
        p.bold(false);
        p.align(crate::escpos::Side::Left);
        p.pair("Total", "Rs 500");
        p.cut();
        let layout = blocks(&p.bytes).unwrap();
        assert_eq!(layout.len(), 2);
        assert!(matches!(&layout[0], Block::Text(text, style) if text == "Restora" && style.centered && style.bold && style.scale == 2));
        assert!(matches!(&layout[1], Block::Text(text, style) if text.ends_with("Rs 500") && !style.centered && !style.bold));
    }

    #[test]
    fn stamp_is_a_zero_height_drawing_command() {
        let normal = blocks(b"Subtotal\nTax\nTotal\n").unwrap();
        let marked = blocks(b"\x1d~\x01Subtotal\nTax\nTotal\n").unwrap();
        assert!(matches!(marked[0], Block::PaidStamp(1)));
        assert_eq!(required_paper_height(&normal, 48), required_paper_height(&marked, 48));
        assert!(blocks(b"\x1d~\xff").is_err());
    }

    #[test]
    fn paper_height_grows_with_content_instead_of_defaulting_to_letter() {
        let mut p = crate::escpos::Escpos::new(48);
        p.line("Restora");
        let short = required_paper_height(&blocks(&p.bytes).unwrap(), 48);
        for _ in 0..30 { p.line("Receipt item"); }
        let long = required_paper_height(&blocks(&p.bytes).unwrap(), 48);
        assert!(short < long && long < 2794);
    }

    #[test]
    fn keeps_raster_logo_as_a_separate_block() {
        let bytes = [0x1d, b'v', b'0', 0, 1, 0, 1, 0, 0xff, b'A', b'\n'];
        assert!(matches!(&blocks(&bytes).unwrap()[0], Block::Image { columns: 1, rows: 1, bits } if bits == &[0xff]));
        assert!(blocks(&bytes[..8]).is_err());
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "requires Microsoft Print to PDF"]
    fn windows_driver_renders_receipt_pdf() {
        let printer = std::env::var("RESTORA_TEST_PDF_PRINTER").unwrap();
        let output = std::env::var("RESTORA_TEST_PDF_OUTPUT").unwrap();
        let mut p = crate::escpos::Escpos::new(48);
        p.align(crate::escpos::Side::Center);
        p.bold(true);
        p.line("Restora QA");
        p.bold(false);
        p.line("QA Karahi");
        p.bytes.extend([0x1d, b'~', 1]);
        p.pair("Subtotal", "Rs 500");
        p.pair("Tax", "Rs 0");
        p.pair("Total", "Rs 500");
        p.cut();
        print(&printer, &p.bytes, 48, Some(&output)).unwrap();
    }
}

pub fn decode_receipt(png: &[u8]) -> Result<image::RgbImage, String> {
    if png.is_empty() || png.len() > 2 * 1024 * 1024 {
        return Err("Invalid receipt image size".into());
    }
    let reader = image::ImageReader::with_format(std::io::Cursor::new(png), image::ImageFormat::Png);
    let (w, h) = reader.into_dimensions().map_err(|e| e.to_string())?;
    if !(180..=1200).contains(&w) || !(1..=20_000).contains(&h) || u64::from(w) * u64::from(h) > 12_000_000 {
        return Err("Invalid receipt artwork dimensions".into());
    }
    let rgba = image::load_from_memory_with_format(png, image::ImageFormat::Png)
        .map_err(|e| e.to_string())?.into_rgba8();
    Ok(image::RgbImage::from_fn(w, h, |x, y| {
        let [r, g, b, a] = rgba.get_pixel(x, y).0.map(u32::from);
        let composite = |v| ((v * a + 255 * (255 - a)) / 255) as u8;
        image::Rgb([composite(r), composite(g), composite(b)])
    }))
}

/// Render once at the destination dot grid. Preserve solid black glyphs and
/// QR modules; ordered dots retain the approved lighter stamp on monochrome paper.
fn sharp_bitmap(image: &image::RgbImage, width: u32, height: u32) -> image::RgbImage {
    let mut scaled = image::imageops::resize(image, width, height, image::imageops::FilterType::Lanczos3);
    const BAYER: [[u32; 4]; 4] = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    for (x, y, pixel) in scaled.enumerate_pixels_mut() {
        let [r, g, b] = pixel.0.map(u32::from);
        let grey = (r * 299 + g * 587 + b * 114) / 1000;
        let threshold = BAYER[(y % 4) as usize][(x % 4) as usize] * 16 + 8;
        let value = if grey <= 112 || (grey < 224 && grey < threshold) { 0 } else { 255 };
        *pixel = image::Rgb([value, value, value]);
    }
    scaled
}

pub fn raw_receipt(image: &image::RgbImage, columns: usize) -> Result<Vec<u8>, String> {
    if !matches!(columns, 32 | 48) || image.width() == 0 || image.height() == 0 { return Err("Invalid RAW receipt dimensions".into()); }
    let w = (columns * 12) as u32;
    let h = ((u64::from(image.height()) * u64::from(w)) / u64::from(image.width())).max(1) as u32;
    if u64::from(w) * u64::from(h) / 8 > 1_900_000 { return Err("Receipt too long for RAW printing".into()); }
    let scaled = sharp_bitmap(image, w, h);
    let stride = w as usize / 8;
    let mut bytes = vec![0x1b, b'@', 0x1b, b'a', 1];
    for start in (0..h).step_by(256) {
        let rows = (h - start).min(256);
        bytes.extend([0x1d, b'v', b'0', 0, stride as u8, 0, rows as u8, (rows >> 8) as u8]);
        for y in start..start + rows {
            for x in (0..w).step_by(8) {
                let mut bits = 0u8;
                for shift in 0..8 {
                    let [r, g, b] = scaled.get_pixel(x + shift, y).0.map(u32::from);
                    let grey = (r * 299 + g * 587 + b * 114) / 1000;
                    if grey < 128 {
                        bits |= 0x80 >> shift;
                    }
                }
                bytes.push(bits);
            }
        }
    }
    bytes.extend([b'\n', b'\n', 0x1d, b'V', 0]);
    Ok(bytes)
}

#[cfg(not(windows))]
pub fn submit_receipt(_printer: &str, _image: &image::RgbImage, _columns: usize) -> Result<(), String> {
    Err("Windows driver printing requires Windows".into())
}

#[cfg(windows)]
pub fn submit_receipt(printer: &str, image: &image::RgbImage, columns: usize) -> Result<(), String> {
    print_receipt(printer, image, columns, None)
}

#[cfg(windows)]
fn print_receipt(printer: &str, image: &image::RgbImage, columns: usize, output: Option<&str>) -> Result<(), String> {
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::Storage::Xps::{AbortDoc, DOCINFOW, EndDoc, EndPage, StartDocW, StartPage};
    use windows::core::{HSTRING, PCWSTR, w};

    let name = HSTRING::from(printer);
    let output = output.map(HSTRING::from);
    let content_mm = if columns == 32 { 48.0 } else { 72.0 };
    let height_mm = content_mm * f64::from(image.height()) / f64::from(image.width());
    let paper_height = ((height_mm + 2.0) * 10.0).ceil().clamp(300.0, 30000.0) as i16;
    let dc = configured_receipt_dc(&name, paper_height);
    if dc.is_invalid() { return Err("Cannot open Windows printer driver".into()); }
    let result = (|| {
        let dx = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSX) };
        let dy = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSY) };
        let page_w = unsafe { GetDeviceCaps(Some(dc), HORZRES) };
        let page_h = unsafe { GetDeviceCaps(Some(dc), VERTRES) };
        if dx <= 0 || dy <= 0 || page_w <= 0 || page_h <= 0 { return Err("Invalid printer paper settings".into()); }
        let width = ((f64::from(dx) * content_mm / 25.4).round() as i32).min(page_w);
        let height = (f64::from(width) * f64::from(image.height()) / f64::from(image.width()) * f64::from(dy) / f64::from(dx)).ceil() as i32;
        let top = 0;
        if width <= 0 || height <= 0 || height + top > page_h {
            return Err("Receipt does not fit the selected driver paper; choose a longer receipt form".into());
        }
        if i64::from(width) * i64::from(height) > 24_000_000 { return Err("Receipt exceeds printer raster capacity".into()); }
        let prepared = if dx <= 400 && dy <= 400 {
            sharp_bitmap(image, width as u32, height as u32)
        } else {
            image::imageops::resize(image, width as u32, height as u32, image::imageops::FilterType::Lanczos3)
        };
        let mut pixels = Vec::with_capacity(prepared.as_raw().len() / 3 * 4);
        for pixel in prepared.pixels() {
            let [r, g, b] = pixel.0;
            pixels.extend([b, g, r, 0]);
        }
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let document = DOCINFOW {
            cbSize: std::mem::size_of::<DOCINFOW>() as i32,
            lpszDocName: w!("Restora POS receipt"),
            lpszOutput: output.as_ref().map_or(PCWSTR::null(), |value| PCWSTR(value.as_ptr())),
            ..Default::default()
        };
        if unsafe { StartDocW(dc, &document) } <= 0 { return Err("Windows could not start receipt printing".into()); }
        let draw = (|| {
            if unsafe { StartPage(dc) } <= 0 { return Err("Windows could not begin receipt page".into()); }
            let copied = unsafe {
                StretchDIBits(dc, (page_w - width) / 2, top, width, height,
                    0, 0, width, height,
                    Some(pixels.as_ptr().cast()), &info, DIB_RGB_COLORS, SRCCOPY)
            };
            if copied <= 0 { return Err("Windows could not render receipt artwork".into()); }
            if unsafe { EndPage(dc) } <= 0 || unsafe { EndDoc(dc) } <= 0 { return Err("Windows could not complete receipt".into()); }
            Ok(())
        })();
        if draw.is_err() { let _ = unsafe { AbortDoc(dc) }; }
        draw
    })();
    let _ = unsafe { DeleteDC(dc) };
    result
}

#[cfg(test)]
mod receipt_artwork_tests {
    use super::*;
    #[cfg(windows)]
    #[test]
    #[ignore = "requires the browser artwork and Microsoft Print to PDF"]
    fn windows_driver_prints_shared_artwork() {
        let printer = std::env::var("RESTORA_TEST_PDF_PRINTER").unwrap();
        let output = std::env::var("RESTORA_TEST_PDF_OUTPUT").unwrap();
        let png = std::fs::read(std::env::var("RESTORA_TEST_RECEIPT_PNG").unwrap()).unwrap();
        let image = decode_receipt(&png).unwrap();
        print_receipt(&printer, &image, 48, Some(&output)).unwrap();
    }
    #[test]
    fn rejects_bad_png_and_preserves_dark_raster_pixels() {
        let black = image::RgbImage::from_pixel(20, 20, image::Rgb([0, 0, 0]));
        assert!(sharp_bitmap(&black, 20, 20).pixels().all(|p| p.0 == [0, 0, 0]));
        let grey = image::RgbImage::from_pixel(20, 20, image::Rgb([140, 140, 140]));
        let dots = sharp_bitmap(&grey, 20, 20).pixels().filter(|p| p.0 == [0, 0, 0]).count();
        assert!((160..=200).contains(&dots), "45% stamp should remain light: {dots} dark dots");
        let pale = image::RgbImage::from_pixel(20, 20, image::Rgb([230, 230, 230]));
        assert!(sharp_bitmap(&pale, 20, 20).pixels().all(|p| p.0 == [255, 255, 255]));
        assert!(decode_receipt(b"not a png").is_err());
        let image = image::RgbImage::from_pixel(384, 16, image::Rgb([0, 0, 0]));
        let raw = raw_receipt(&image, 32).unwrap();
        assert_eq!(&raw[5..13], &[0x1d, b'v', b'0', 0, 48, 0, 16, 0]);
        assert!(raw[13..13 + 48 * 16].iter().all(|b| *b == 0xff));
    }
}
