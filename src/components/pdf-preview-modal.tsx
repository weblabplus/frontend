'use client';

import { t } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Download, ExternalLink, Loader2, Printer, X } from 'lucide-react';
import { escapeHtmlText, openPrintDocument, printPdfBlobUrl } from '@/lib/print-document';

interface PdfPreviewModalProps {
  /** Blob URL του PDF */
  url: string;
  fileName: string;
  onClose: () => void;
  /** Αυτόματη έναρξη εκτύπωσης μόλις render-αριστούν οι σελίδες */
  autoPrint?: boolean;
}

/**
 * Προβολή PDF μέσα στην εφαρμογή με pdf.js (canvas ανά σελίδα), ώστε να
 * λειτουργεί και σε ενσωματωμένους browsers που δεν υποστηρίζουν PDF viewer.
 * Η εκτύπωση γίνεται από τις rendered σελίδες μέσω κρυφού iframe.
 */
export default function PdfPreviewModal({ url, fileName, onClose, autoPrint }: PdfPreviewModalProps) {
  const pagesRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageCount, setPageCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: any = null;

    (async () => {
      setLoading(true);
      setError(null);
      setPageCount(0);
      try {
        const pdfjs: any = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.js';
        loadingTask = pdfjs.getDocument({
          url,
          standardFontDataUrl: '/pdfjs/standard_fonts/',
        });
        const doc = await loadingTask.promise;
        if (cancelled) return;
        setPageCount(doc.numPages);

        const container = pagesRef.current;
        if (!container) return;
        container.innerHTML = '';

        const available = Math.max(320, Math.min((container.clientWidth || 800) - 32, 900));
        for (let i = 1; i <= doc.numPages; i++) {
          if (cancelled) return;
          const page = await doc.getPage(i);
          if (cancelled) return;
          const base = page.getViewport({ scale: 1 });
          const scale = Math.min(2.5, available / base.width);
          const viewport = page.getViewport({ scale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.floor(viewport.width));
          canvas.height = Math.max(1, Math.floor(viewport.height));
          canvas.style.display = 'block';
          canvas.style.width = '100%';
          canvas.style.maxWidth = `${Math.floor(viewport.width)}px`;
          canvas.style.height = 'auto';
          canvas.style.margin = '0 auto 16px';
          canvas.style.boxShadow = '0 1px 4px rgba(0,0,0,0.25)';
          container.appendChild(canvas);

          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          await page.render({ canvasContext: ctx, viewport }).promise;
          page.cleanup?.();
        }

        if (!cancelled && autoPrint) {
          setTimeout(() => {
            if (!cancelled) handlePrint();
          }, 300);
        }
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message || t("Σφάλμα φόρτωσης του PDF"));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      try {
        loadingTask?.destroy?.();
      } catch {
        /* ignore */
      }
    };
  }, [url, autoPrint]);

  function handlePrint() {
    const canvases = pagesRef.current?.querySelectorAll('canvas') || [];
    if (canvases.length === 0) {
      printPdfBlobUrl(url);
      return;
    }
    setPrinting(true);
    try {
      const images = Array.from(canvases)
        .map(c => `<img src="${(c as HTMLCanvasElement).toDataURL('image/jpeg', 0.95)}" />`)
        .join('');
      const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtmlText(fileName)}</title>
  <style>
    @page { margin: 4mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; }
    img { display: block; width: 100%; height: auto; page-break-after: always; break-after: page; }
    img:last-child { page-break-after: auto; break-after: auto; }
  </style>
</head>
<body>${images}</body>
</html>`;
      openPrintDocument(html);
    } catch {
      printPdfBlobUrl(url);
    } finally {
      setTimeout(() => setPrinting(false), 1000);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4"
      data-testid="pdf-preview"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-gray-800 rounded-xl shadow-2xl w-full max-w-4xl h-[90vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 p-3 border-b border-gray-200 dark:border-gray-700 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Printer className="w-4 h-4 text-red-500 shrink-0" />
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 truncate">{fileName}</h3>
            {pageCount > 0 && (
              <span className="text-[11px] text-gray-400 shrink-0">
                ({pageCount} {pageCount === 1 ? t("σελίδα") : t("σελίδες")})
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <a
              href={url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              title={t("Άνοιγμα σε νέα καρτέλα")}
            >
              <ExternalLink className="w-3.5 h-3.5" />  {t("Νέα καρτέλα")}</a>
            <a
              href={url}
              download={fileName}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
              title={t("Λήψη PDF")}
            >
              <Download className="w-3.5 h-3.5" />  {t("Λήψη")}</a>
            <button
              type="button"
              onClick={handlePrint}
              disabled={printing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-primary-600 hover:bg-primary-700 disabled:opacity-50 rounded-lg transition-colors"
              data-testid="pdf-preview-print"
            >
              {printing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              {t("Εκτύπωση")}</button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
              title={t("Κλείσιμο")}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div
          className="flex-1 overflow-y-auto bg-gray-100 dark:bg-gray-700 p-4 rounded-b-xl"
          data-testid="pdf-pages"
        >
          {loading && (
            <div className="flex items-center justify-center gap-2 text-sm text-gray-500 dark:text-gray-400 py-12">
              <Loader2 className="w-4 h-4 animate-spin" />  {t("Φόρτωση PDF…")}</div>
          )}
          {/* Τα canvas προστίθενται imperatively από τον pdf.js renderer */}
          <div ref={pagesRef} />
        </div>

        {error && (
          <div className="px-4 py-3 border-t border-gray-200 dark:border-gray-700 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/25 rounded-b-xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {t("Δεν ήταν δυνατή η προβολή μέσα στην εφαρμογή (")}{error}{t("). Χρησιμοποιήστε «Νέα καρτέλα» ή «Λήψη».")}</span>
          </div>
        )}
      </div>
    </div>
  );
}
