//! Receipt raster rendering, without a background print service or network access.
use image::{DynamicImage, GenericImageView, imageops::FilterType};
use std::io::Cursor;

pub fn raster(file: &[u8], width: usize) -> Option<Vec<u8>> {
    if file.is_empty() || file.len() > 2 * 1024 * 1024 {
        return None;
    }
    let reader = image::ImageReader::new(Cursor::new(file))
        .with_guessed_format()
        .ok()?;
    let (original_width, original_height) = reader.into_dimensions().ok()?;
    if original_width == 0
        || original_height == 0
        || u64::from(original_width) * u64::from(original_height) > 4_000_000
    {
        return None;
    }
    let image = image::load_from_memory(file).ok()?;
    let (max_w, max_h) = ((width * 6) as u32, 160u32);
    let (w, h) = image.dimensions();
    let scale = (max_w as f32 / w as f32)
        .min(max_h as f32 / h as f32)
        .min(1.0);
    let (w, h) = (
        ((w as f32 * scale).round() as u32).max(1),
        ((h as f32 * scale).round() as u32).max(1),
    );
    let image = DynamicImage::ImageRgba8(image.resize_exact(w, h, FilterType::Lanczos3).to_rgba8());
    let mut grey: Vec<f32> = image
        .to_rgba8()
        .pixels()
        .map(|p| {
            let [r, g, b, a] = p.0.map(|v| v as f32);
            let luma = 0.299 * r + 0.587 * g + 0.114 * b;
            luma * a / 255.0 + 255.0 * (1.0 - a / 255.0)
        })
        .collect();
    let (w, h) = (w as usize, h as usize);
    let row_bytes = w.div_ceil(8);
    let mut bits = vec![0u8; row_bytes * h];
    for y in 0..h {
        for x in 0..w {
            let old = grey[y * w + x];
            let black = old < 128.0;
            if black {
                bits[y * row_bytes + x / 8] |= 0x80 >> (x % 8);
            }
            let error = old - if black { 0.0 } else { 255.0 };
            let mut spread = |dx: isize, dy: usize, share: f32| {
                let nx = x as isize + dx;
                if nx >= 0 && (nx as usize) < w && y + dy < h {
                    grey[(y + dy) * w + nx as usize] += error * share;
                }
            };
            spread(1, 0, 7.0 / 16.0);
            spread(-1, 1, 3.0 / 16.0);
            spread(0, 1, 5.0 / 16.0);
            spread(1, 1, 1.0 / 16.0);
        }
    }
    let mut bytes = vec![
        0x1d,
        b'v',
        b'0',
        0,
        (row_bytes & 0xff) as u8,
        (row_bytes >> 8) as u8,
        (h & 0xff) as u8,
        (h >> 8) as u8,
    ];
    bytes.extend(bits);
    Some(bytes)
}

// Only app-managed public assets can be fetched from the native IPC. No
// credentials, redirects, custom ports or arbitrary local-network destinations.
pub fn allowed_url(value: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(value) else { return false; };
    if url.scheme() != "https" || url.port().is_some() || !url.username().is_empty() || url.password().is_some() { return false; }
    let Some(host) = url.host_str() else { return false; };
    let path = url.path();
    let restora = host == "restora.live" || host.ends_with(".restora.live");
    let r2 = host.starts_with("pub-") && host.ends_with(".r2.dev");
    (restora && path.starts_with("/uploads/")) || ((restora || r2) && path.starts_with("/r_") && path.contains("/logos/"))
}

pub fn download(url: &str) -> Result<Vec<u8>, String> {
    use std::io::Read;
    if !allowed_url(url) { return Err("Unsupported receipt logo address".into()); }
    let response = reqwest::blocking::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(std::time::Duration::from_secs(8))
        .build().map_err(|e| e.to_string())?
        .get(url).send().map_err(|e| e.to_string())?;
    if !response.status().is_success() { return Err("Receipt logo download failed".into()); }
    const MAX: u64 = 5 * 1024 * 1024;
    let mut bytes = Vec::new();
    response.take(MAX + 1).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.is_empty() || bytes.len() as u64 > MAX { return Err("Invalid receipt logo size".into()); }
    let reader = image::ImageReader::new(Cursor::new(&bytes)).with_guessed_format().map_err(|e| e.to_string())?;
    let (w, h) = reader.into_dimensions().map_err(|e| e.to_string())?;
    if w == 0 || h == 0 || u64::from(w) * u64::from(h) > 16_000_000 { return Err("Invalid receipt logo dimensions".into()); }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_app_managed_https_images_are_allowed() {
        assert!(allowed_url("https://restora.live/uploads/r_1__logos__logo.png"));
        assert!(allowed_url("https://pub-example.r2.dev/r_1/logos/logo.png"));
        assert!(allowed_url("https://media.restora.live/r_1/logos/logo.png"));
        for url in ["http://restora.live/uploads/logo.png", "https://localhost/uploads/logo.png", "https://restora.live.evil.test/uploads/logo.png", "https://restora.live:8443/uploads/logo.png", "https://restora.live/api/v1/me"] {
            assert!(!allowed_url(url));
        }
    }

    #[test]
    fn ignores_invalid_or_unreasonably_large_input() {
        assert!(raster(b"<html>", 48).is_none());
        assert!(raster(&vec![0; 2 * 1024 * 1024 + 1], 48).is_none());
    }
}
