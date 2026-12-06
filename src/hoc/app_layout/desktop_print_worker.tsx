import { useEffect } from 'react';
import { desktopPrintScope, pollDesktopPrinting } from '../../utils/desktop_print_connection';

export default function DesktopPrintWorker() {
  useEffect(() => {
    const scope = desktopPrintScope();
    let active = true;
    let running = false;
    const poll = async () => {
      if (!active || running || !navigator.onLine || !scope) return;
      running = true;
      try { await pollDesktopPrinting(scope, () => active); }
      finally { running = false; }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 5_000);
    window.addEventListener('online', poll);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('online', poll); };
  }, []);
  return null;
}
