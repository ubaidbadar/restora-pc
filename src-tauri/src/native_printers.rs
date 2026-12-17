//! First-party Windows printing. No localhost listener or separate agent process.
use crate::slips;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    fs::{self, OpenOptions},
    io::Write,
    path::PathBuf,
    sync::Mutex,
};
use tauri::{State, WebviewWindow};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReceiptDocument {
    #[serde(default)]
    html: String,
    png: Option<Vec<u8>>,
    printable_mm: Option<f64>,
    height_mm: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrinterInfo {
    name: String,
    is_default: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintRequest {
    branch_id: String,
    order_key: String,
    #[serde(default)]
    printer: Option<String>,
    kind: String,
    #[serde(default)]
    printer_modes: HashMap<String, String>,
    order: slips::Order,
    #[serde(default)]
    header: slips::Header,
    #[serde(default)]
    logo_data: Option<Vec<u8>>,
    #[serde(default)]
    receipt_png: Option<Vec<u8>>,
    #[serde(default)]
    receipt_document: Option<ReceiptDocument>,
    #[serde(default)]
    width: Option<usize>,
    #[serde(default)]
    copies: Option<u32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrintResult {
    printer: String,
    printed: bool,
    duplicate: bool,
}

pub struct PrintState {
    journal: PathBuf,
    printed: Mutex<Result<HashSet<String>, String>>,
}

impl PrintState {
    pub fn new(dir: PathBuf) -> Self {
        let journal = dir.join("printed_slips.log");
        let saved = match fs::read_to_string(&journal) {
            Ok(value) => Ok(value.lines().map(str::to_string).collect()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(HashSet::new()),
            Err(error) => Err(format!("Cannot read native print history: {error}")),
        };
        Self {
            journal,
            printed: Mutex::new(saved),
        }
    }

    #[cfg(test)]
    fn submit(&self, request: PrintRequest) -> Result<PrintResult, String> {
        self.submit_with_window(request, None)
    }

    fn submit_with_window(&self, request: PrintRequest, window: Option<&WebviewWindow>) -> Result<PrintResult, String> {
        if request.branch_id.trim().is_empty()
            || request.branch_id.len() > 100
            || request.order_key.trim().is_empty()
            || request.order_key.len() > 200
            || !matches!(request.kind.as_str(), "kitchen" | "receipt")
            || request.order.items.is_empty()
            || request.order.items.len() > 200
        {
            return Err("Invalid or unscoped print request".into());
        }
        let width = request.width.unwrap_or(48);
        if !matches!(width, 32 | 48) {
            return Err("Paper width must be 58 or 80 mm".into());
        }
        let copies = request.copies.unwrap_or(1);
        if !(1..=5).contains(&copies) {
            return Err("The maximum is five copies".into());
        }
        let printer = match request.printer {
            Some(name) if !name.trim().is_empty() && name.len() <= 800 => name,
            Some(_) => return Err("Invalid Windows printer name".into()),
            None => {
                default_printer().ok_or("Select a printer in Restora or set a Windows default printer")?
            }
        };
        let mode = request
            .printer_modes
            .get(&printer)
            .map(String::as_str)
            .unwrap_or("driver");
        if !matches!(mode, "driver" | "raw") {
            return Err("Unknown printer mode".into());
        }
        let document = request.receipt_document.as_ref();
        if let Some(doc) = document
            && (mode != "driver"
                || request.receipt_png.is_some()
                || !doc.height_mm.is_finite()
                || doc.height_mm <= 0.0 || doc.height_mm > 2700.0
                || match (&doc.png, doc.printable_mm) {
                    (Some(_), Some(mm)) => !doc.html.is_empty()
                        || !(30.0..=if width == 32 { 58.0 } else { 80.0 }).contains(&mm),
                    (None, None) => doc.html.len() > 1_800_000
                        || !doc.html.starts_with("<!doctype html><html><head>"),
                    _ => true,
                })
        {
            return Err("Invalid embedded print document or printer mode".into());
        }
        if request.kind == "receipt" && mode == "driver" && document.is_none() && window.is_some() {
            return Err("Customer receipts require the embedded HTML document".into());
        }
        let artwork = document.and_then(|doc| doc.png.as_deref())
            .map(crate::driver_print::decode_receipt).transpose()?;
        let mut header = request.header;
        header.logo_file = request
            .logo_data
            .filter(|data| data.len() <= 2 * 1024 * 1024);
        let receipt = match request.receipt_png.as_deref() {
            Some(png) if request.kind == "receipt" => Some(crate::driver_print::decode_receipt(png)?),
            Some(_) => return Err("Receipt artwork is only valid for customer receipts".into()),
            None => None,
        };
        let bytes = if document.is_some() { Some(Vec::new()) } else if let Some(image) = &receipt {
            Some(if mode == "raw" { crate::driver_print::raw_receipt(image, width)? } else { Vec::new() })
        } else if mode == "raw" {
            slips::render(&request.kind, &request.order, &header, width)
        } else {
            slips::render_driver(&request.kind, &request.order, &header, width)
        }.ok_or("Unsupported print job")?;
        if bytes.len() > 2_000_000 {
            return Err("Print job is too large".into());
        }

        // Serializes this desktop's printer submissions and repeated event deliveries.
        let mut saved = self
            .printed
            .lock()
            .map_err(|_| "Native print history lock failed")?;
        let keys = saved.as_mut().map_err(|e| e.clone())?;
        let mut printed_any = false;
        for copy in 0..copies {
            let mut hasher = Sha256::new();
            for part in [
                &request.branch_id,
                &request.order_key,
                &request.kind,
                &printer,
            ] {
                hasher.update(part.as_bytes());
                hasher.update([0]);
            }
            hasher.update(copy.to_le_bytes());
            let marker = format!("{:x}", hasher.finalize());
            if keys.contains(&marker) {
                continue;
            }

            if !enumerate_printers()?.iter().any(|name| name == &printer) {
                return Err("The selected Windows printer is not currently installed".into());
            }
            check_printer_status(&printer)?;
            if let Some(doc) = document {
                if let (Some(image), Some(mm)) = (&artwork, doc.printable_mm) {
                    crate::driver_print::submit_thermal(&printer, image, mm, doc.height_mm)?;
                } else {
                    print_html(window.ok_or("Missing native print window")?, &printer, width, doc)?;
                }
            } else if mode == "raw" {
                submit_raw(&printer, &bytes)?;
            } else if let Some(image) = &receipt {
                crate::driver_print::submit_receipt(&printer, image, width)?;
            } else {
                crate::driver_print::submit(&printer, &bytes, width)?;
            }
            // Write and flush AFTER successful Windows submission, before returning
            // to JS. This prevents replay after normal app restarts.
            let parent = self
                .journal
                .parent()
                .ok_or("Invalid native print journal path")?;
            fs::create_dir_all(parent).map_err(|e| {
                format!("Windows accepted the slip, but cannot create print history: {e}")
            })?;
            let mut file = OpenOptions::new()
                .create(true)
                .append(true)
                .open(&self.journal)
                .map_err(|e| {
                    format!("Windows accepted the slip, but cannot open print history: {e}")
                })?;
            writeln!(file, "{marker}")
                .and_then(|()| file.sync_data())
                .map_err(|e| format!("Windows accepted the slip, but cannot save print history. Check the paper before retrying: {e}"))?;
            keys.insert(marker);
            printed_any = true;
        }

        Ok(PrintResult {
            printer,
            printed: printed_any,
            duplicate: !printed_any,
        })
    }
}

fn trusted_caller(webview: &WebviewWindow) -> Result<(), String> {
    let url = webview.url().map_err(|e| e.to_string())?;
    let production = url.scheme() == "https" && url.host_str() == Some("app.restora.live");
    if webview.label() != "main" || !production {
        return Err("Native printers are available only to Restora POS".into());
    }
    Ok(())
}

/// Only React can mark the desktop UI ready; the Windows test checks the
/// native window title, not merely that the process or WebView2 shell exists.
#[tauri::command]
pub fn native_desktop_ready(
    webview: WebviewWindow,
    stage: Option<String>,
    detail: Option<String>,
) -> Result<(), String> {
    trusted_caller(&webview)?;
    let title = match stage.as_deref() {
        Some("html") => String::from("Restora POS - HTML loaded"),
        Some("failed") => {
            let detail = detail.unwrap_or_default();
            let summary: String = detail
                .chars()
                .filter(|character| character.is_ascii_graphic() || *character == ' ')
                .take(100)
                .collect();
            format!("Restora POS - Startup failed: {summary}")
        }
        None | Some("react") => String::from("Restora POS - Ready"),
        _ => return Err(String::from("Unknown native startup stage")),
    };
    // A window title is transient. Only an installed-app smoke test supplies
    // a launch nonce, and only the trusted React mount may signal readiness.
    if matches!(stage.as_deref(), None | Some("react")) {
        if let Ok(nonce) = std::env::var("RESTORA_SMOKE_NONCE") {
            if nonce.len() == 32 && nonce.bytes().all(|b| b.is_ascii_hexdigit()) {
                let marker = std::env::temp_dir().join(format!("restora-ready-{}-{nonce}", std::process::id()));
                match OpenOptions::new().write(true).create_new(true).open(marker) {
                    Ok(_) => {}
                    Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
                    Err(e) => return Err(format!("Unable to signal React readiness: {e}")),
                }
            }
        }
    }
    webview.set_title(&title).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn native_receipt_logo(webview: WebviewWindow, url: String) -> Result<Vec<u8>, String> {
    trusted_caller(&webview)?;
    tauri::async_runtime::spawn_blocking(move || crate::logo::download(&url))
        .await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn native_printer_geometry(webview: WebviewWindow, printer: String, height_mm: Option<f64>) -> Result<Option<crate::driver_print::PrinterGeometry>, String> {
    trusted_caller(&webview)?;
    tauri::async_runtime::spawn_blocking(move || {
        if !enumerate_printers()?.iter().any(|name| name == &printer) {
            return Err("Printer is no longer installed".into());
        }
        match height_mm {
            Some(height) => crate::driver_print::job_geometry(&printer, height),
            None => Ok(crate::driver_print::printer_geometry(&printer)),
        }
    }).await.map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn native_printers(webview: WebviewWindow) -> Result<Vec<PrinterInfo>, String> {
    trusted_caller(&webview)?;
    tauri::async_runtime::spawn_blocking(|| {
        let default = default_printer();
        Ok(enumerate_printers()?
            .into_iter()
            .map(|name| PrinterInfo {
                is_default: default.as_deref() == Some(name.as_str()),
                name,
            })
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn native_print(
    webview: WebviewWindow,
    state: State<'_, std::sync::Arc<PrintState>>,
    request: PrintRequest,
) -> Result<PrintResult, String> {
    trusted_caller(&webview)?;
    // Windows spooler calls block (including bad printer drivers); isolate from UI.
    // State is owned by the Tauri process, not a background network server.
    let worker = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || worker.submit_with_window(request, Some(&webview)))
        .await
        .map_err(|error| error.to_string())?
}

// Match the CSS page orientation independently of printer media negotiation.
// A driver may substitute a supported form, but that must not cause us to
// request portrait for a wide CSS page (the installed-app regression case).
// Supply the unrotated media dimensions; orientation establishes page geometry.
#[cfg(any(windows, test))]
fn receipt_media(paper: f64, height: f64) -> (f64, f64, bool) {
    if height < paper {
        (height, paper, true)
    } else {
        (paper, height, false)
    }
}

// A separate, non-interactive WebView2 loads the receipt without a server or
// an intermediate full-page bitmap. Only the printer driver renders the final dots.
#[cfg(windows)]
fn print_html(parent: &WebviewWindow, printer: &str, width: usize, doc: &ReceiptDocument) -> Result<(), String> {
    use std::{sync::{mpsc, Arc, atomic::{AtomicU64, AtomicU8, Ordering}}, time::Duration};
    use tauri::{Manager, WebviewUrl, WebviewWindowBuilder, webview::NewWindowResponse};
    use webview2_com::{
        NavigationCompletedEventHandler, PrintCompletedHandler, take_pwstr,
        Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_2, ICoreWebView2_16, ICoreWebView2Environment6,
            ICoreWebView2PrintSettings2, COREWEBVIEW2_PRINT_MEDIA_SIZE_CUSTOM,
            COREWEBVIEW2_PRINT_STATUS_SUCCEEDED, COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT,
            COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE,
        },
    };
    use windows::core::{HSTRING, Interface, PWSTR};

    static NEXT: AtomicU64 = AtomicU64::new(0);
    let label = format!("receipt-print-{}", NEXT.fetch_add(1, Ordering::Relaxed));
    let paper = if width == 32 { 58.0 } else { 80.0 };
    let height = doc.height_mm;
    let (media_width, media_height, landscape) = receipt_media(paper, height);
    let html = doc.html.replacen("<head>", "<head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">", 1);
    // Use one title for the loaded document, distinct from the initial blank page.
    let (head, tail) = html.split_once("<title>").ok_or("Missing receipt title")?;
    let (_, body) = tail.split_once("</title>").ok_or("Malformed receipt title")?;
    let html = format!("{head}<title>Restora embedded receipt</title>{body}");
    let printer = printer.to_owned();
    let stage = Arc::new(AtomicU8::new(0));
    let progress = stage.clone();
    let navigating = stage.clone();
    let window = WebviewWindowBuilder::new(parent.app_handle(), label, WebviewUrl::External(tauri::Url::parse("about:blank").map_err(|e| e.to_string())?))
        .visible(false)
        .inner_size(paper * 96.0 / 25.4, 600.0)
        .on_navigation(move |url| {
            // WebView2 may report NavigateToString as a data navigation. Only
            // accept the inline HTML during the one explicit load below.
            url.as_str() == "about:blank"
                || (url.as_str().starts_with("data:text/html")
                    && navigating.compare_exchange(1, 5, Ordering::Relaxed, Ordering::Relaxed).is_ok())
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build().map_err(|e| e.to_string())?;
    let (tx, rx) = mpsc::channel::<Result<(), String>>();
    let setup_tx = tx.clone();
    let setup = window.with_webview(move |webview| unsafe {
        let result = (|| -> windows::core::Result<()> {
            let core = webview.controller().CoreWebView2()?;
            let settings = core.Settings()?;
            settings.SetIsScriptEnabled(false)?;
            settings.SetIsWebMessageEnabled(false)?;
            settings.SetAreHostObjectsAllowed(false)?;
            progress.store(1, Ordering::Relaxed);
            let ready_tx = tx.clone();
            let mut started = false;
            let handler = NavigationCompletedEventHandler::create(Box::new(move |sender, args| {
                if started { return Ok(()); }
                let Some(core) = sender else { return Ok(()); };
                if let Some(args) = args {
                    let mut success = Default::default();
                    args.IsSuccess(&mut success)?;
                    if !success.as_bool() {
                        let mut status = Default::default();
                        args.WebErrorStatus(&mut status)?;
                        progress.store(2, Ordering::Relaxed);
                        // The initial about:blank can be interrupted by the receipt.
                        if status.0 != 14 {
                            let _ = ready_tx.send(Err(format!("Receipt navigation failed ({})", status.0)));
                        }
                        return Ok(());
                    }
                }
                progress.store(3, Ordering::Relaxed);
                let mut title = PWSTR::null();
                core.DocumentTitle(&mut title)?;
                if take_pwstr(title) != "Restora embedded receipt" { return Ok(()); }
                progress.store(4, Ordering::Relaxed);
                started = true;
                let done_tx = ready_tx.clone();
                let result = (|| -> windows::core::Result<()> {
                    let env = core.cast::<ICoreWebView2_2>()?.Environment()?.cast::<ICoreWebView2Environment6>()?;
                    let settings = env.CreatePrintSettings()?;
                    let extended = settings.cast::<ICoreWebView2PrintSettings2>()?;
                    extended.SetPrinterName(&HSTRING::from(&printer))?;
                    extended.SetMediaSize(COREWEBVIEW2_PRINT_MEDIA_SIZE_CUSTOM)?;
                    settings.SetOrientation(if landscape {
                        COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE
                    } else {
                        COREWEBVIEW2_PRINT_ORIENTATION_PORTRAIT
                    })?;
                    settings.SetPageWidth(media_width / 25.4)?;
                    settings.SetPageHeight(media_height / 25.4)?;
                    settings.SetMarginTop(0.0)?;
                    settings.SetMarginBottom(0.0)?;
                    settings.SetMarginLeft(0.0)?;
                    settings.SetMarginRight(0.0)?;
                    settings.SetScaleFactor(1.0)?;
                    settings.SetShouldPrintBackgrounds(true)?;
                    settings.SetShouldPrintHeaderAndFooter(false)?;
                    let completed = PrintCompletedHandler::create(Box::new(move |error, status| {
                        let result = error.map_err(|e| e.to_string()).and_then(|()| {
                            if status == COREWEBVIEW2_PRINT_STATUS_SUCCEEDED { Ok(()) }
                            else { Err(format!("WebView2 printer submission failed: {}", status.0)) }
                        });
                        let _ = done_tx.send(result);
                        Ok(())
                    }));
                    core.cast::<ICoreWebView2_16>()?.Print(&settings, &completed)?;
                    Ok(())
                })();
                if let Err(error) = result { let _ = ready_tx.send(Err(error.to_string())); }
                Ok(())
            }));
            let mut token = 0;
            core.add_NavigationCompleted(&handler, &mut token)?;
            core.NavigateToString(&HSTRING::from(html))?;
            Ok(())
        })();
        if let Err(error) = result { let _ = setup_tx.send(Err(error.to_string())); }
    });
    let result = match setup {
        Ok(()) => rx.recv_timeout(Duration::from_secs(90)).map_err(|_| match stage.load(Ordering::Relaxed) {
            0 => "Receipt window did not initialize.",
            1 | 5 => "Receipt window did not finish loading.",
            2 => "Receipt navigation was cancelled.",
            3 => "Receipt document title was not ready.",
            _ => "Windows did not confirm receipt submission. Check the printer before retrying.",
        }.to_string()).and_then(|result| result),
        Err(error) => Err(error.to_string()),
    };
    let _ = window.destroy();
    result
}

#[cfg(not(windows))]
fn print_html(_parent: &WebviewWindow, _printer: &str, _width: usize, _doc: &ReceiptDocument) -> Result<(), String> {
    Err("Native HTML printing requires Windows".into())
}

#[cfg(windows)]
fn default_printer() -> Option<String> {
    use windows::Win32::Graphics::Printing::GetDefaultPrinterW;
    use windows::core::PWSTR;
    let mut required = 0u32;
    let _ = unsafe { GetDefaultPrinterW(None, &mut required) };
    if required == 0 || required > 4096 {
        return None;
    }
    let mut buffer = vec![0u16; required as usize];
    if !unsafe { GetDefaultPrinterW(Some(PWSTR(buffer.as_mut_ptr())), &mut required) }.as_bool() {
        return None;
    }
    let end = buffer.iter().position(|c| *c == 0).unwrap_or(buffer.len());
    String::from_utf16(&buffer[..end])
        .ok()
        .filter(|name| !name.is_empty())
}

#[cfg(not(windows))]
fn default_printer() -> Option<String> {
    None
}

#[cfg(windows)]
fn enumerate_printers() -> Result<Vec<String>, String> {
    use windows::Win32::Graphics::Printing::{
        EnumPrintersW, PRINTER_ENUM_CONNECTIONS, PRINTER_ENUM_LOCAL, PRINTER_INFO_4W,
    };
    use windows::core::PWSTR;
    use windows::Win32::Foundation::ERROR_INSUFFICIENT_BUFFER;
    let flags = PRINTER_ENUM_LOCAL | PRINTER_ENUM_CONNECTIONS;
    // The installed printer list can change between sizing and reading.
    for _ in 0..3 {
        let mut needed = 0u32;
        let mut count = 0u32;
        match unsafe { EnumPrintersW(flags, PWSTR::null(), 4, None, &mut needed, &mut count) } {
            Ok(()) if needed == 0 => return Ok(Vec::new()),
            Ok(()) => {}
            Err(error) if error.code() == windows::core::HRESULT::from_win32(ERROR_INSUFFICIENT_BUFFER.0) => {}
            Err(error) => return Err(format!("Windows printer discovery failed: {error}")),
        }
        if needed == 0 || needed > 16 * 1024 * 1024 {
            return Err("Invalid Windows printer inventory size".into());
        }
        let mut storage = vec![0u64; (needed as usize).div_ceil(8)];
        let bytes = unsafe {
            std::slice::from_raw_parts_mut(storage.as_mut_ptr().cast::<u8>(), storage.len() * 8)
        };
        match unsafe { EnumPrintersW(flags, PWSTR::null(), 4, Some(bytes), &mut needed, &mut count) } {
            Ok(()) => {}
            Err(error) if error.code() == windows::core::HRESULT::from_win32(ERROR_INSUFFICIENT_BUFFER.0) => continue,
            Err(error) => return Err(format!("Windows printer discovery failed: {error}")),
        }
        if count as usize > storage.len() * 8 / std::mem::size_of::<PRINTER_INFO_4W>() {
            return Err("Invalid Windows printer inventory".into());
        }
        let records = unsafe {
            std::slice::from_raw_parts(storage.as_ptr().cast::<PRINTER_INFO_4W>(), count as usize)
        };
        let mut names: Vec<String> = records
            .iter()
            .filter(|row| !row.pPrinterName.is_null())
            .filter_map(|row| unsafe { row.pPrinterName.to_string().ok() })
            .filter(|name| !name.is_empty())
            .collect();
        names.sort_by_cached_key(|name| name.to_lowercase());
        names.dedup();
        return Ok(names);
    }
    Err("Windows printer list changed during discovery. Refresh the list.".into())
}

#[cfg(not(windows))]
fn enumerate_printers() -> Result<Vec<String>, String> {
    Err("Native printer discovery requires Windows".into())
}

fn printer_problem(status: u32) -> Option<&'static str> {
    const STATUS: &[(u32, &str)] = &[
        (0x0000_0080, "Windows reports the printer is offline"),
        (0x0000_0001, "Windows reports the printer is paused"),
        (0x0000_0010, "Windows reports the printer is out of paper"),
        (0x0000_0008, "Windows reports a paper jam"),
        (0x0000_0040, "Windows reports a paper problem"),
        (0x0040_0000, "Windows reports the printer cover is open"),
        (0x0010_0000, "Windows reports the printer needs attention"),
        (0x0000_1000, "Windows reports the printer is unavailable"),
        (0x0000_0002, "Windows reports a printer error"),
    ];
    STATUS
        .iter()
        .find(|(flag, _)| status & flag != 0)
        .map(|(_, message)| *message)
}

#[cfg(windows)]
fn check_printer_status(printer: &str) -> Result<(), String> {
    use windows::Win32::Graphics::Printing::{ClosePrinter, GetPrinterW, OpenPrinterW, PRINTER_HANDLE};
    use windows::core::HSTRING;
    let mut handle = PRINTER_HANDLE::default();
    unsafe { OpenPrinterW(&HSTRING::from(printer), &mut handle, None) }
        .map_err(|e| format!("Cannot open Windows printer: {e}"))?;
    let result = (|| {
        let mut needed = 0u32;
        let _ = unsafe { GetPrinterW(handle, 6, None, &mut needed) };
        if needed == 4 {
            let mut status = [0u8; 4];
            if unsafe { GetPrinterW(handle, 6, Some(&mut status), &mut needed) }.is_ok()
                && let Some(problem) = printer_problem(u32::from_le_bytes(status))
            {
                return Err(problem.to_string());
            }
        }
        Ok(())
    })();
    let _ = unsafe { ClosePrinter(handle) };
    result
}

#[cfg(not(windows))]
fn check_printer_status(_printer: &str) -> Result<(), String> {
    Err("Windows printing requires Windows".into())
}

#[cfg(windows)]
fn submit_raw(printer: &str, bytes: &[u8]) -> Result<(), String> {
    use windows::Win32::Graphics::Printing::{
        AbortPrinter, ClosePrinter, DOC_INFO_1W, EndDocPrinter, EndPagePrinter,
        OpenPrinterW, PRINTER_HANDLE, StartDocPrinterW, StartPagePrinter, WritePrinter,
    };
    use windows::core::{PCWSTR, PWSTR};
    let utf16 = |value: &str| value.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let name = utf16(printer);
    let mut handle = PRINTER_HANDLE::default();
    unsafe { OpenPrinterW(PCWSTR(name.as_ptr()), &mut handle, None) }
        .map_err(|e| format!("Cannot open Windows printer: {e}"))?;
    let result = (|| {
        let mut title = utf16("Restora POS receipt");
        let mut datatype = utf16("RAW");
        let document = DOC_INFO_1W {
            pDocName: PWSTR(title.as_mut_ptr()),
            pOutputFile: PWSTR::null(),
            pDatatype: PWSTR(datatype.as_mut_ptr()),
        };
        if unsafe { StartDocPrinterW(handle, 1, &document) } == 0 {
            return Err("Windows could not start the print job".into());
        }
        if !unsafe { StartPagePrinter(handle) }.as_bool() {
            unsafe {
                let _ = AbortPrinter(handle);
            }
            return Err("Windows could not begin the print page".into());
        }
        let mut written = 0u32;
        let write_ok = unsafe {
            WritePrinter(
                handle,
                bytes.as_ptr().cast(),
                bytes.len() as u32,
                &mut written,
            )
        }
        .as_bool()
            && written as usize == bytes.len();
        let page_ok = unsafe { EndPagePrinter(handle) }.as_bool();
        if !write_ok || !page_ok {
            unsafe {
                let _ = AbortPrinter(handle);
            }
            return Err("The Windows printer did not accept the complete slip".into());
        }
        if !unsafe { EndDocPrinter(handle) }.as_bool() {
            unsafe {
                let _ = AbortPrinter(handle);
            }
            return Err("Windows could not finish the print job".into());
        }
        Ok(())
    })();
    unsafe {
        let _ = ClosePrinter(handle);
    }
    result
}

#[cfg(not(windows))]
fn submit_raw(_printer: &str, _bytes: &[u8]) -> Result<(), String> {
    Err("Native receipt printing requires Windows".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_receipt_media_preserves_effective_page_geometry() {
        for paper in [58.0, 80.0] {
            for height in [30.0, paper - 0.6, paper, paper + 1.0, 150.0] {
                let (w, h, landscape) = receipt_media(paper, height);
                assert_eq!(landscape, height < paper);
                assert!(w <= h);
                assert_eq!(if landscape { (h, w) } else { (w, h) }, (paper, height));
            }
        }
    }

    #[test]
    fn identifies_known_offline_states_without_guessing() {
        assert!(printer_problem(0x80).is_some());
        assert!(printer_problem(0x10).is_some());
        assert!(printer_problem(0x400000).is_some());
        assert_eq!(printer_problem(0), None);
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "requires a disposable Windows file-backed virtual printer"]
    fn virtual_spooler_prints_raw_and_replays_without_duplicate() {
        let printer = std::env::var("RESTORA_TEST_PRINTER").expect("virtual printer name");
        let installed = enumerate_printers().unwrap();
        assert_eq!(installed.iter().filter(|name| *name == &printer).count(), 1);
        let dir = PathBuf::from(std::env::var("RESTORA_TEST_JOURNAL").expect("journal directory"));
        fs::create_dir_all(&dir).unwrap();
        let request = |key: &str, width: usize, copies: u32| -> PrintRequest {
            serde_json::from_value(serde_json::json!({
                "branchId": "test-branch",
                "orderKey": key,
                "kind": "receipt",
                "printer": printer,
                "printerModes": { (printer.clone()): "raw" },
                "width": width,
                "copies": copies,
                "order": {
                    "dailyToken": "QA-2026",
                    "type": "takeaway",
                    "items": [{"name": "QA Karahi", "qty": 2, "price": 250}],
                    "subtotal": 500,
                    "total": 500,
                    "paymentStatus": "paid",
                    "paymentMethod": "cash"
                },
                "header": {"restaurant": "Restora QA"}
            }))
            .unwrap()
        };
        let state = PrintState::new(dir.clone());
        assert!(state.submit(request("bad-width", 40, 1)).is_err());
        assert!(state.submit(request("bad-copies", 32, 0)).is_err());
        assert!(state.submit(request("receipt-58", 32, 1)).unwrap().printed);
        assert!(state.submit(request("receipt-80", 48, 2)).unwrap().printed);
        let duplicate = state.submit(request("receipt-80", 48, 2)).unwrap();
        assert!(duplicate.duplicate && !duplicate.printed);
        drop(state);
        let reopened = PrintState::new(dir.clone());
        let duplicate = reopened.submit(request("receipt-80", 48, 2)).unwrap();
        assert!(duplicate.duplicate && !duplicate.printed);
        assert_eq!(
            fs::read_to_string(dir.join("printed_slips.log"))
                .unwrap()
                .lines()
                .count(),
            3
        );
    }

    #[test]
    fn journal_survives_restart_and_prevents_duplicate_key() {
        let dir =
            std::env::temp_dir().join(format!("restora-native-print-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("printed_slips.log"), "abc123\n").unwrap();
        let state = PrintState::new(dir.clone());
        assert!(
            state
                .printed
                .lock()
                .unwrap()
                .as_ref()
                .unwrap()
                .contains("abc123")
        );
        let _ = fs::remove_dir_all(dir);
    }
}
