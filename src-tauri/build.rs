fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "native_printers",
            "native_printer_geometry",
            "native_print",
            "native_desktop_ready",
            "native_receipt_logo",
        ]),
    ))
    .expect("Could not generate Restora's restricted native-print permissions");
}
