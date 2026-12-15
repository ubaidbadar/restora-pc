# Thermal print acceptance

Physical verification is pending. Record Windows version, driver name and version, roll width, print head resolution, selected form, cutter settings and photos with a ruler. Use test orders only. A spooler acknowledgement, PDF or simulated dot grid cannot certify physical output.

Run on Windows 10 and 11 with the reported FIT FP-1000 and a second printer, covering both roll widths. Keep the same driver preferences when comparing the working 0.2.0.0 release with the candidate.

1. In Printing settings, assign the test printer to kitchen and customer jobs. Use the installed Windows roll configuration. Enable the driver's automatic cut at job end if supported.
2. Print a one-item kitchen reprint, a ticket near square, a long ticket, and an updated ticket. Check upright text, a single copy, no long blank lead, and one cut after the footer. Compare physical length with the measured content and the printer's mechanical feed.
3. Print both invoice styles with a logo and QR. Include 2,400, 240, 150, 120, 160, 140 and 300. Check the amount column, the full Rs 3,510 total, time suffix, bold text and small print. Scan the QR on paper.
4. Switch between two queues with different printable widths, then change the stock on a supported test queue. Confirm the next job uses the reported area without entering any offsets. Confirm previous versions’ saved margins have no effect. Check the matching roll preview.
5. In Extra margins, set top 2.5 mm, bottom 4 mm, left 1 mm and right 3 mm. Save, reopen and confirm each field. At the same left and right settings, the vertical additions should increase the printed length by 6.5 mm within driver rounding. Compare both invoice designs and both kitchen layouts. Switch queues and browser roll sizes to verify they retain separate preferences.
6. On narrow stock, try 8 mm on each side. Confirm the remaining width indicator, any automatic reduction and the amount column. Reset margins, save and verify automatic spacing returns without changing the darker text preference.
7. Repeat via a desktop sample, direct order, web queue and browser dialog. For the dialog choose matching stock, 100% and no additional margins. Confirm that retrying an acknowledged queued job produces no duplicate.
8. If a driver rejects custom media, record the error and form settings. Check for a printed copy before retrying. Keep the issue open on any failure.

## Optional isolated Windows driver test

This command prints one real test job. Use a non-production queue. Set the sample path to the corresponding original thermal PNG from the Chromium QA run. Use 72 for thermal-48 files and 48 for thermal-32 files, only on matching printable widths. The dots files are simulations for inspection only.

```powershell
$env:RESTORA_THERMAL_QUEUE = "Exact installed test printer name"
$env:RESTORA_THERMAL_SAMPLE = "C:\qa\thermal-48-lite.png"
$env:RESTORA_THERMAL_WIDTH_MM = "72"
cargo test --manifest-path src-tauri/Cargo.toml physical_thermal_sample -- --ignored --nocapture
```

The isolated test exercises GDI submission. The application tests above also cover printer selection, HTML measurement, queue handling and stored preferences.
