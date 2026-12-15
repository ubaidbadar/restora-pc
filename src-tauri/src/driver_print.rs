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
    (height * 10.0).ceil().min(30000.0) as i16
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrinterGeometry {
    paper_width_mm: f64,
    printable_width_mm: f64,
    left_mm: f64,
    #[serde(skip)]
    vertical_gap_mm: f64,
}

#[cfg(windows)]
pub fn printer_geometry(printer: &str) -> Option<PrinterGeometry> {
    use windows::Win32::Graphics::Gdi::*;
    // A saved landscape preference can make the roll appear as wide as
    // the previous ticket was long. Probe portrait without changing stock.
    let dc = receipt_dc(&windows::core::HSTRING::from(printer), None)?;
    let geometry = read_geometry(dc);
    let _ = unsafe { DeleteDC(dc) };
    geometry
}

#[cfg(windows)]
fn read_geometry(dc: windows::Win32::Graphics::Gdi::HDC) -> Option<PrinterGeometry> {
    use windows::Win32::Graphics::Gdi::*;
    let dpi = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSX) };
    let physical = unsafe { GetDeviceCaps(Some(dc), PHYSICALWIDTH) };
    let printable = unsafe { GetDeviceCaps(Some(dc), HORZRES) };
    let left = unsafe { GetDeviceCaps(Some(dc), PHYSICALOFFSETX) };
    let dy = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSY) };
    let physical_h = unsafe { GetDeviceCaps(Some(dc), PHYSICALHEIGHT) };
    let printable_h = unsafe { GetDeviceCaps(Some(dc), VERTRES) };
    if dpi <= 0 || physical <= 0 || printable <= 0 || left < 0 { return None; }
    let mm = |dots: i32| f64::from(dots) * 25.4 / f64::from(dpi);
    Some(PrinterGeometry {
        paper_width_mm: mm(physical),
        printable_width_mm: mm(printable),
        left_mm: mm(left),
        vertical_gap_mm: if dy > 0 && printable_h > 0 && physical_h > printable_h {
            f64::from(physical_h - printable_h) * 25.4 / f64::from(dy)
        } else { 0.0 },
    })
}

#[cfg(not(windows))]
pub fn printer_geometry(_printer: &str) -> Option<PrinterGeometry> { None }

// Custom media extents are in DEVMODE tenths of a millimetre. Query the
// actual port, not the printer model. A missing capability is not a size.
#[cfg(windows)]
fn custom_length_limits(printer: &windows::core::HSTRING, width: i16) -> Option<(i16, i16)> {
    use windows::Win32::Graphics::Printing::{ClosePrinter, GetPrinterW, OpenPrinterW, PRINTER_HANDLE, PRINTER_INFO_5W};
    use windows::Win32::Storage::Xps::{DeviceCapabilitiesW, DC_MINEXTENT, DC_MAXEXTENT};
    use windows::core::PCWSTR;
    let mut handle = PRINTER_HANDLE::default();
    unsafe { OpenPrinterW(printer, &mut handle, None) }.ok()?;
    let limits = (|| {
        let mut needed = 0u32;
        let _ = unsafe { GetPrinterW(handle, 5, None, &mut needed) };
        if needed < std::mem::size_of::<PRINTER_INFO_5W>() as u32 || needed > 1024 * 1024 { return None; }
        let mut storage = vec![0u64; (needed as usize).div_ceil(8)];
        let bytes = unsafe { std::slice::from_raw_parts_mut(storage.as_mut_ptr().cast::<u8>(), storage.len() * 8) };
        unsafe { GetPrinterW(handle, 5, Some(bytes), &mut needed) }.ok()?;
        let info = unsafe { &*storage.as_ptr().cast::<PRINTER_INFO_5W>() };
        if info.pPortName.is_null() { return None; }
        let port = PCWSTR(info.pPortName.0);
        let minimum = unsafe { DeviceCapabilitiesW(printer, port, DC_MINEXTENT, None, None) };
        let maximum = unsafe { DeviceCapabilitiesW(printer, port, DC_MAXEXTENT, None, None) };
        if minimum == -1 || maximum == -1 { return None; }
        let extent = |value: i32| ((value as u32 & 0xffff) as i32, (value as u32 >> 16) as i32);
        let (min_w, min_h) = extent(minimum);
        let (max_w, max_h) = extent(maximum);
        if min_w <= 0 || min_h <= 0 || max_h < min_h || !(min_w..=max_w).contains(&i32::from(width)) { return None; }
        Some((i16::try_from(min_h).ok()?, max_h.min(i32::from(i16::MAX)) as i16))
    })();
    let _ = unsafe { ClosePrinter(handle) };
    limits
}

#[cfg(any(windows, test))]
fn required_form_length(length: i16, gap_mm: f64, limits: Option<(i16, i16)>) -> Result<i16, String> {
    if length <= 0 || !gap_mm.is_finite() || gap_mm < 0.0 {
        return Err("Invalid thermal receipt geometry".into());
    }
    let required = i32::from(length) + (gap_mm * 10.0).ceil() as i32;
    let (minimum, maximum) = limits.unwrap_or((1, i16::MAX));
    let requested = required.max(i32::from(minimum));
    if requested > i32::from(maximum) {
        return Err("Receipt exceeds the printer's supported paper length".into());
    }
    Ok(requested as i16)
}

// Use the same validated portrait form for layout and final output. This
// measurement creates a DC only. No spool job exists before StartDocW.
#[cfg(windows)]
fn thermal_dc(printer: &str, length: i16) -> Result<windows::Win32::Graphics::Gdi::HDC, String> {
    use windows::Win32::Graphics::Gdi::*;
    use windows::core::HSTRING;
    let geometry = printer_geometry(printer).ok_or("Cannot read thermal printer settings")?;
    if !(30.0..=100.0).contains(&geometry.paper_width_mm) {
        return Err("Windows paper settings changed. Check the selected roll".into());
    }
    let name = HSTRING::from(printer);
    let width = (geometry.paper_width_mm * 10.0).round() as i16;
    let limits = custom_length_limits(&name, width);
    let mut height = required_form_length(length, geometry.vertical_gap_mm, limits)?;
    // The default form's hardware margins can differ from the job's form.
    // Revalidate before spooling, including the actual printable height.
    for _ in 0..3 {
        let dc = receipt_dc(&name, Some((width, height)))
            .ok_or("Windows rejected the receipt length. Check the roll form")?;
        let cap = |index| unsafe { GetDeviceCaps(Some(dc), index) };
        let dx = cap(LOGPIXELSX);
        let dy = cap(LOGPIXELSY);
        let physical_h = cap(PHYSICALHEIGHT);
        let printable_h = cap(VERTRES);
        if dx <= 0 || dy <= 0 || printable_h <= 0 || physical_h < printable_h
            || !matches_form(cap(PHYSICALWIDTH), dx, width)
            || !matches_form(physical_h, dy, height) {
            let _ = unsafe { DeleteDC(dc) };
            return Err("Driver changed the receipt size or orientation. Check portrait roll settings".into());
        }
        let gap = f64::from(physical_h - printable_h) * 25.4 / f64::from(dy);
        let revised = required_form_length(length, gap, limits);
        let content_dots = (f64::from(length) * f64::from(dy) / 254.0).round() as i32;
        // One dot of rounding is already allowed by the final GDI draw.
        if let Ok(target) = revised.as_ref()
            && printable_h + 1 >= content_dots
            && height.abs_diff(*target) <= 1 {
            return Ok(dc);
        }
        let _ = unsafe { DeleteDC(dc) };
        height = revised?;
        if printable_h + 1 < content_dots && height <= length {
            return Err("The printer cannot fit the complete receipt".into());
        }
    }
    Err("The printer did not accept a stable receipt length. Check the roll form".into())
}

#[cfg(windows)]
pub fn job_geometry(printer: &str, height_mm: f64) -> Result<Option<PrinterGeometry>, String> {
    use windows::Win32::Graphics::Gdi::DeleteDC;
    if !(0.1..=2700.0).contains(&height_mm) { return Err("Invalid receipt length".into()); }
    let dc = thermal_dc(printer, (height_mm * 10.0).round() as i16)?;
    let geometry = read_geometry(dc);
    let _ = unsafe { DeleteDC(dc) };
    Ok(geometry)
}

#[cfg(not(windows))]
pub fn job_geometry(_: &str, _: f64) -> Result<Option<PrinterGeometry>, String> {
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
            && let Some(custom) = receipt_dc(printer, Some((width, height)))
        {
            let _ = unsafe { DeleteDC(dc) };
            return custom;
        }
    }
    dc
}

#[cfg(windows)]
fn receipt_dc(printer: &windows::core::HSTRING, form: Option<(i16, i16)>) -> Option<windows::Win32::Graphics::Gdi::HDC> {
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
            (*ptr).dmFields |= DM_ORIENTATION | DM_COPIES;
            if let Some((width, height)) = form {
                (*ptr).dmFields = ((*ptr).dmFields | DM_PAPERSIZE | DM_PAPERWIDTH | DM_PAPERLENGTH) & !DM_FORMNAME;
                (*ptr).Anonymous1.Anonymous1.dmPaperSize = 0;
                (*ptr).Anonymous1.Anonymous1.dmPaperWidth = width;
                (*ptr).Anonymous1.Anonymous1.dmPaperLength = height;
                (*ptr).dmFormName = [0; 32];
            }
            (*ptr).Anonymous1.Anonymous1.dmOrientation = 1;
            (*ptr).Anonymous1.Anonymous1.dmCopies = 1;
            if (*ptr).dmFields.contains(DM_SCALE) {
                (*ptr).Anonymous1.Anonymous1.dmScale = 100;
            }
        }
        let mut validated = vec![0u64; buffer.len()];
        let out = validated.as_mut_ptr().cast::<DEVMODEW>();
        if unsafe { DocumentPropertiesW(None, handle, printer, Some(out), Some(ptr), 10) } != 1 { return None; }
        if unsafe { (*out).Anonymous1.Anonymous1.dmOrientation == 2 ||
            ((*out).dmFields.contains(DM_SCALE) && (*out).Anonymous1.Anonymous1.dmScale != 100) } {
            return None;
        }
        let dc = unsafe { CreateDCW(w!("WINSPOOL"), printer, PCWSTR::null(), Some(out)) };
        if dc.is_invalid() { None } else { Some(dc) }
    })();
    let _ = unsafe { ClosePrinter(handle) };
    dc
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
    print_receipt(printer, image, columns, None, None)
}

#[cfg(not(windows))]
pub fn submit_thermal(_: &str, _: &image::RgbImage, _: f64, _: f64) -> Result<(), String> {
    Err("Windows driver printing requires Windows".into())
}

#[cfg(windows)]
pub fn submit_thermal(printer: &str, image: &image::RgbImage, width: f64, height: f64) -> Result<(), String> {
    print_receipt(printer, image, 0, None, Some((width, height)))
}

// DEVMODE dimensions are tenths of a millimetre. Check both axes after
// driver validation so a wider substitute form cannot re-centre the image.
#[cfg(any(windows, test))]
fn matches_form(dots: i32, dpi: i32, tenths_mm: i16) -> bool {
    let expected = (f64::from(dpi) * f64::from(tenths_mm) / 254.0).round() as i32;
    dots > 0 && dots.abs_diff(expected) <= (dpi / 25).max(2) as u32
}

#[cfg(any(windows, test))]
fn thermal_length(width: f64, height: f64, pixels: (u32, u32)) -> Result<i16, String> {
    let aspect_height = width * f64::from(pixels.1) / f64::from(pixels.0);
    if !(30.0..=80.0).contains(&width) || !height.is_finite() || height <= 0.0
        || height > 2700.0 || (aspect_height - height).abs() > 0.5 {
        return Err("Inconsistent thermal artwork dimensions".into());
    }
    Ok((height * 10.0).round() as i16)
}

#[cfg(windows)]
fn print_receipt(printer: &str, image: &image::RgbImage, columns: usize, output: Option<&str>, measured: Option<(f64, f64)>) -> Result<(), String> {
    use windows::Win32::Graphics::Gdi::*;
    use windows::Win32::Storage::Xps::{AbortDoc, DOCINFOW, EndDoc, EndPage, StartDocW, StartPage};
    use windows::core::{HSTRING, PCWSTR, w};

    let name = HSTRING::from(printer);
    let output = output.map(HSTRING::from);
    let (content_mm, height_mm) = measured.unwrap_or_else(|| {
        let mm = if columns == 32 { 48.0 } else { 72.0 };
        (mm, mm * f64::from(image.height()) / f64::from(image.width()))
    });
    let paper_height = thermal_length(content_mm, height_mm, image.dimensions())?;
    let dc = if measured.is_some() {
        thermal_dc(printer, paper_height)?
    } else {
        configured_receipt_dc(&name, paper_height)
    };
    if dc.is_invalid() { return Err("Cannot open Windows printer driver".into()); }
    let result = (|| {
        let dx = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSX) };
        let dy = unsafe { GetDeviceCaps(Some(dc), LOGPIXELSY) };
        let page_w = unsafe { GetDeviceCaps(Some(dc), HORZRES) };
        let page_h = unsafe { GetDeviceCaps(Some(dc), VERTRES) };
        if dx <= 0 || dy <= 0 || page_w <= 0 || page_h <= 0 { return Err("Invalid printer paper settings".into()); }
        let requested = (f64::from(dx) * content_mm / 25.4).round() as i32;
        let height = (f64::from(dy) * height_mm / 25.4).round() as i32;
        if measured.is_some() && requested > page_w + 1 {
            return Err("Printable width changed after layout. Check the roll before retrying".into());
        }
        let raster = unsafe { GetDeviceCaps(Some(dc), RASTERCAPS) } as u32;
        let direct = raster & RC_STRETCHDIB == 0 && raster & RC_DIBTODEV != 0;
        // Allow a single dot of driver rounding, never fit to a smaller form.
        let height = if height == page_h + 1 { page_h } else { height };
        let width = requested.min(page_w);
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
                if direct {
                    SetDIBitsToDevice(dc, (page_w - width) / 2, top, width as u32, height as u32,
                        0, 0, 0, height as u32, pixels.as_ptr().cast(), &info, DIB_RGB_COLORS)
                } else {
                    StretchDIBits(dc, (page_w - width) / 2, top, width, height,
                        0, 0, width, height, Some(pixels.as_ptr().cast()), &info, DIB_RGB_COLORS, SRCCOPY)
                }
            };
            if copied != height { return Err("Windows did not render every receipt row".into()); }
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

    #[test]
    fn uses_only_required_length_or_driver_minimum() {
        assert_eq!(required_form_length(1200, 3.24, None).unwrap(), 1233);
        assert_eq!(required_form_length(240, 2.0, Some((400, 3000))).unwrap(), 400);
        assert_eq!(required_form_length(1200, 2.0, Some((400, 3000))).unwrap(), 1220);
        assert!(required_form_length(2990, 2.0, Some((400, 3000))).is_err());
        assert!(required_form_length(1200, f64::NAN, None).is_err());
    }
    #[cfg(windows)]
    #[test]
    #[ignore = "requires the browser artwork and Microsoft Print to PDF"]
    fn windows_driver_prints_shared_artwork() {
        let printer = std::env::var("RESTORA_TEST_PDF_PRINTER").unwrap();
        let output = std::env::var("RESTORA_TEST_PDF_OUTPUT").unwrap();
        let png = std::fs::read(std::env::var("RESTORA_TEST_RECEIPT_PNG").unwrap()).unwrap();
        let image = decode_receipt(&png).unwrap();
        print_receipt(&printer, &image, 48, Some(&output), None).unwrap();
    }
    #[test]
    #[ignore = "requires generated Chromium artwork"]
    fn thermal_dot_grid() {
        let root = std::path::PathBuf::from(std::env::var("RESTORA_RECEIPT_QA_DIR").unwrap());
        for (columns, mm) in [(32, 48.0), (48, 72.0)] {
            let profiles: serde_json::Value = serde_json::from_slice(
                &std::fs::read(root.join(format!("calibrated-{columns}.json"))).unwrap()
            ).unwrap();
            for sample in profiles.as_array().unwrap() {
                let layout = sample["layout"].as_str().unwrap();
                let height = sample["heightMm"].as_f64().unwrap();
                let path = root.join(format!("thermal-{columns}-{layout}.png"));
                let image = decode_receipt(&std::fs::read(path).unwrap()).unwrap();
                thermal_length(mm, height, image.dimensions()).unwrap();
                let dots = |length: f64| (length * 203.0 / 25.4).round() as u32;
                let grid = sharp_bitmap(&image, dots(mm), dots(height));
                assert!(grid.pixels().all(|p| p.0 == [0; 3] || p.0 == [255; 3]));
                assert!(grid.pixels().any(|p| p.0 == [0; 3]));
                grid.save(root.join(format!("dots-{columns}-{layout}.png"))).unwrap();
            }
        }
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "submits one real job to the explicitly named thermal queue"]
    fn physical_thermal_sample() {
        let printer = std::env::var("RESTORA_THERMAL_QUEUE").unwrap();
        let path = std::env::var("RESTORA_THERMAL_SAMPLE").unwrap();
        let image = decode_receipt(&std::fs::read(path).unwrap()).unwrap();
        let geometry = printer_geometry(&printer).unwrap();
        let width = std::env::var("RESTORA_THERMAL_WIDTH_MM").unwrap().parse::<f64>().unwrap();
        assert!(width <= geometry.printable_width_mm + 0.1);
        let height = (width * f64::from(image.height()) * 10.0 / f64::from(image.width())).ceil() / 10.0;
        println!("Submitting {width} x {height} mm to {printer}. Inspect the physical output.");
        submit_thermal(&printer, &image, width, height).unwrap();
    }

    #[test]
    fn validates_physical_media_separately_from_head_width() {
        for dpi in [180, 203, 300, 600] {
            for width in [58, 80] {
                for length in [18, 35, 58, 80, 150, 2500] {
                    let dots = |mm: i32| (mm * dpi * 10 + 127) / 254;
                    assert!(matches_form(dots(width), dpi, (width * 10) as i16));
                    assert!(matches_form(dots(length), dpi, (length * 10) as i16));
                    if width != length {
                        assert!(!matches_form(dots(length), dpi, (width * 10) as i16));
                    }
                }
            }
        }
        assert!(!matches_form(640, 203, 580));
        assert!(!matches_form(2398, 203, 350));
    }

    #[test]
    fn thermal_lengths_follow_content_including_short_and_square_jobs() {
        for width in [48, 71, 72] {
            for height in [18, width, 182] {
                assert_eq!(thermal_length(width as f64, height as f64, (width * 8, height * 8)), Ok((height * 10) as i16));
            }
        }
        assert!(thermal_length(72.0, 18.0, (144, 576)).is_err());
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
