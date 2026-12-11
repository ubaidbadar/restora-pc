# Disposable CI printer only. A successful PrintTicket write does not prove
# that the GDI entry used by Restora will actually see a narrow media form.
param(
  [Parameter(Mandatory)][string]$Printer,
  [Parameter(Mandatory)][string]$Report
)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $Printer -ne 'Restora QA Installed PDF') {
  throw 'This script may only configure the disposable CI PDF queue.'
}
Add-Type -AssemblyName ReachFramework
Add-Type -AssemblyName System.Printing
Add-Type @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class RestoraQaMedia {
  [DllImport("gdi32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern IntPtr CreateDC(string driver, string device, string output, IntPtr mode);
  [DllImport("gdi32.dll")] static extern int GetDeviceCaps(IntPtr dc, int index);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
  public static double[] Size(string printer) {
    var dc = CreateDC("WINSPOOL", printer, null, IntPtr.Zero);
    if (dc == IntPtr.Zero) throw new Win32Exception();
    try {
      var dx = GetDeviceCaps(dc, 88);
      var dy = GetDeviceCaps(dc, 90);
      if (dx <= 0 || dy <= 0) throw new InvalidOperationException("No GDI DPI");
      return new [] { GetDeviceCaps(dc, 110)*25.4/dx, GetDeviceCaps(dc, 111)*25.4/dy };
    } finally { DeleteDC(dc); }
  }
}
'@
$width = 80
$height = 230
$reportData = [ordered]@{
  printer = $Printer
  requestedWidthMm = $width
  requestedHeightMm = $height
  gdiBeforeMm = [RestoraQaMedia]::Size($Printer)
}
$server = [System.Printing.LocalPrintServer]::new()
$queue = [System.Printing.PrintQueue]::new($server, $Printer, [System.Printing.PrintSystemDesiredAccess]::AdministratePrinter)
try {
  $ticket = [System.Printing.PrintTicket]::new()
  $ticket.PageMediaSize = [System.Printing.PageMediaSize]::new($width * 96 / 25.4, $height * 96 / 25.4)
  $current = $queue.DefaultPrintTicket
  $validated = $queue.MergeAndValidatePrintTicket($current, $ticket)
  $reportData['validation'] = [string]$validated.ConflictStatus
  $reportData['ticketWidthMm'] = $validated.ValidatedPrintTicket.PageMediaSize.Width * 25.4 / 96
  $reportData['ticketHeightMm'] = $validated.ValidatedPrintTicket.PageMediaSize.Height * 25.4 / 96
  $queue.DefaultPrintTicket = $validated.ValidatedPrintTicket
  $queue.UserPrintTicket = $validated.ValidatedPrintTicket
  $queue.Commit()
} catch {
  $reportData['error'] = $_.Exception.Message
} finally {
  $queue.Dispose()
  $server.Dispose()
  $reportData['gdiAfterMm'] = [RestoraQaMedia]::Size($Printer)
  $reportData['narrowFormAccepted'] = [math]::Abs($reportData.gdiAfterMm[0] - $width) -le 2
  $reportData | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Report -Encoding UTF8
}
if (-not $reportData.narrowFormAccepted) {
  Write-Warning 'The Windows PDF queue did not accept 80 mm. Continue only to record its actual output dimensions.'
}
