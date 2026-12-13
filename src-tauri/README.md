# Restora POS — native Windows printing

This Tauri 2 project is part of **restora-web**, the sole source of its React UI.
It has **no dependency on restora-pc-agent**, no Electron wrapper, no background
print-agent service, no pairing code, and no localhost HTTP listener or required listening port. Debug installers also use packaged assets; `yarn desktop:dev` builds a debug installer, not a dev server.

Native commands `native_printers` and `native_print` run in the same Rust
process and call the Windows Print Spooler directly, selecting the Windows default
printer without a test print or a duplicate printer-settings screen. Kitchen slips
and customer receipts use the same self-contained embedded HTML print document
(58/80 mm) as browser preview and browser printing. Raw ESC/POS rendering remains
a compatibility fallback only when a caller omits the HTML document. The native
bridge keeps a local durable print history for offline/duplicate suppression. An
accepted spooler job is not proof that paper physically exited the printer.

The React frontend is compiled from this repository and bundled in the Windows
NSIS installer. The WebView2 virtual-host mapping keeps its cookie/session
origin. The native capability is limited to the main window and native printer discovery, printing and readiness commands. The normal hosted website/PWA path remains unchanged.

The installed POS can also receive routed cloud print jobs through its
authenticated desktop connection for the paired restaurant branch. Jobs are sent
only to explicitly configured printers and kitchen categories; this app is not an
unconfigured LAN print server. Real 58/80 mm and USB/network printer testing is
required before production deployment.

The installed application uses outbound HTTPS for API calls; a port-free local architecture does not mean that it can never have outbound network sockets. The CI test reserves common ports and inspects the Restora process tree for TCP listeners. UDP endpoints are logged separately.
