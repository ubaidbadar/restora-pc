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

#[cfg(windows)]
pub fn submit(printer: &str, bytes: &[u8], columns: usize) -> Result<(), String> {
    print(printer, bytes, columns, None)
}

#[cfg(not(windows))]
pub fn submit(_printer: &str, _bytes: &[u8], _columns: usize) -> Result<(), String> {
    Err("Windows driver printing requires Windows".into())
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
    let dc = unsafe { CreateDCW(w!("WINSPOOL"), &name, PCWSTR::null(), None) };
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
            for block in content {
                match block {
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
        p.pair("Total", "Rs 500");
        p.cut();
        print(&printer, &p.bytes, 48, Some(&output)).unwrap();
    }
}
