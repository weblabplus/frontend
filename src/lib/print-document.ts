import { t } from '@/lib/i18n-core';
/**
 * Βοηθητικές συναρτήσεις εκτύπωσης (HTML / PDF blob) μέσω κρυφού iframe.
 * Το popup μπορεί να μπλοκάρεται από τον ενσωματωμένο browser/blocker,
 * οπότε το iframe είναι η κύρια μέθοδος.
 */

/** Εκτυπώνει HTML μέσω κρυφού iframe (χωρίς popup). */
export function openPrintDocument(content: string): void {
  const existing = document.getElementById('medilab-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'medilab-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = 'none';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    window.alert(t("Δεν ήταν δυνατή η προετοιμασία της εκτύπωσης. Δοκιμάστε ξανά."));
    return;
  }

  doc.open();
  doc.write(content);
  doc.close();

  let done = false;
  const doPrint = () => {
    if (done) return;
    done = true;
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      window.alert(t("Η εκτύπωση δεν υποστηρίζεται από τον browser. Ανοίξτε την εφαρμογή σε εξωτερικό browser."));
    } finally {
      setTimeout(() => {
        try { iframe.remove(); } catch (_) {}
      }, 60000);
    }
  };

  iframe.onload = () => setTimeout(doPrint, 150);
  setTimeout(doPrint, 600);
}

/**
 * Εκτυπώνει PDF μέσω κρυφού iframe (blob URL) με τον ενσωματωμένο PDF viewer
 * του browser. Χρησιμοποιείται ως fallback όταν δεν υπάρχουν rendered canvases.
 */
export function printPdfBlobUrl(url: string): void {
  const existing = document.getElementById('medilab-pdf-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'medilab-pdf-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '1px';
  iframe.style.height = '1px';
  iframe.style.border = 'none';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.src = url;
  document.body.appendChild(iframe);

  let done = false;
  const doPrint = () => {
    if (done) return;
    done = true;
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      window.alert(
        t("Η αυτόματη εκτύπωση PDF δεν υποστηρίζεται από τον browser — χρησιμοποιήστε το κουμπί εκτύπωσης της προβολής.")
      );
    } finally {
      setTimeout(() => {
        try { iframe.remove(); } catch (_) {}
      }, 60000);
    }
  };

  iframe.onload = () => setTimeout(doPrint, 400);
  setTimeout(doPrint, 1500);
}

export function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
