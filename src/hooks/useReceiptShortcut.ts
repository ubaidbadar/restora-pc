import { useEffect } from 'react';

/** Mounted only with the open receipt or order drawer. Leave other pages' shortcuts alone. */
export default function useReceiptShortcut(print: () => void) {
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'p') return;
      event.preventDefault();
      if (!event.repeat) print();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [print]);
}
