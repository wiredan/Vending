import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { logAdminPdfEdit } from '../lib/pdfEditLog';

// Point pdfjs-dist to its worker bundle (adjust if your bundler copies the worker differently)
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

function sampleBackgroundColor(ctx, box, scale) {
  const x = Math.max(0, Math.floor(box.x * scale));
  const y = Math.max(0, Math.floor(box.y * scale));
  const w = Math.max(1, Math.ceil(box.width * scale));
  const h = Math.max(1, Math.ceil(box.height * scale));

  // Sample 2px outside the left/top edge when possible to avoid clipping glyphs
  const sx = Math.max(0, x - 2);
  const sy = Math.max(0, y - 2);
  const sw = Math.min(ctx.canvas.width - sx, w + 4);
  const sh = Math.min(ctx.canvas.height - sy, h + 4);

  try {
    const data = ctx.getImageData(sx, sy, sw, sh).data;
    let r = 0;
    let g = 0;
    let b = 0;
    let count = 0;

    for (let py = 0; py < sh; py++) {
      for (let px = 0; px < sw; px++) {
        const isBorder = px < 2 || px >= sw - 2 || py < 2 || py >= sh - 2;
        if (!isBorder) continue;
        const idx = (py * sw + px) * 4;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
        count++;
      }
    }

    if (count > 0) {
      return `rgb(${Math.round(r / count)}, ${Math.round(g / count)}, ${Math.round(b / count)})`;
    }
  } catch {
    // Fallback if canvas sampling is restricted
  }

  return '#ffffff';
}

export default function AdminPdfEditor() {
  const [file, setFile] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [pageCount, setPageCount] = useState(1);
  const [pageNum, setPageNum] = useState(1);
  const [textItems, setTextItems] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [replacementText, setReplacementText] = useState('');
  const [editsByPage, setEditsByPage] = useState({}); // { [pageNum]: { [itemId]: { ...item, newText } } }
  const [saveMode, setSaveMode] = useState('flatten'); // 'flatten' | 'overlay'
  const [renderScale, setRenderScale] = useState(2); // 2x high-DPI for crisp delete-and-replace
  const [statusMessage, setStatusMessage] = useState('');
  const [auditWarning, setAuditWarning] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const canvasRef = useRef(null);
  const viewportRef = useRef(null);
  const pdfDocRef = useRef(null);

  const currentPageEdits = editsByPage[pageNum] || {};
  const totalEditsCount = Object.values(editsByPage).reduce(
    (sum, pageMap) => sum + Object.keys(pageMap).length,
    0
  );

  // Load uploaded PDF into pdf.js and retain raw bytes for pdf-lib
  async function handleFileChange(e) {
    const nextFile = e.target.files?.[0];
    if (!nextFile) return;

    setIsBusy(true);
    setAuditWarning('');
    setStatusMessage('Loading PDF...');
    setSelectedId(null);
    setReplacementText('');
    setEditsByPage({});

    try {
      const buffer = await nextFile.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
      const pdfDoc = await loadingTask.promise;

      pdfDocRef.current = pdfDoc;
      setFile(nextFile);
      setPdfBytes(bytes);
      setPageCount(pdfDoc.numPages);
      setPageNum(1);
      setStatusMessage(`Loaded ${nextFile.name} (${pdfDoc.numPages} page${pdfDoc.numPages > 1 ? 's' : ''}).`);
    } catch (err) {
      setStatusMessage(`Failed to load PDF: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsBusy(false);
    }
  }

  // Render active page + extract selectable text boxes
  useEffect(() => {
    let cancelled = false;

    async function renderPage() {
      const pdfDoc = pdfDocRef.current;
      const canvas = canvasRef.current;
      if (!pdfDoc || !canvas) return;

      const page = await pdfDoc.getPage(pageNum);
      if (cancelled) return;

      const viewport = page.getViewport({ scale: renderScale });
      viewportRef.current = viewport;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;
      if (cancelled) return;

      const textContent = await page.getTextContent();
      const items = [];

      textContent.items.forEach((item, index) => {
        if (!('str' in item) || !item.str.trim()) return;

        const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
        const fontHeight = Math.max(10, Math.hypot(tx[2], tx[3]));
        const width = Math.max(12, item.width * renderScale);
        const left = tx[4];
        const top = tx[5] - fontHeight;

        items.push({
          id: `p${pageNum}-i${index}`,
          str: item.str,
          x: left / renderScale,
          y: top / renderScale,
          width: width / renderScale,
          height: fontHeight / renderScale,
          fontSize: fontHeight / renderScale,
          // PDF coordinate space (bottom-left origin) for pdf-lib overlay mode
          pdfX: item.transform[4],
          pdfY: item.transform[5],
        });
      });

      setTextItems(items);
    }

    renderPage().catch((err) => {
      if (!cancelled) {
        setStatusMessage(`Render error: ${err?.message || 'Unable to render page'}`);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [file, pageNum, renderScale]);

  function handleSelectItem(item) {
    setSelectedId(item.id);
    const existing = currentPageEdits[item.id];
    setReplacementText(existing ? existing.newText : item.str);
  }

  function handleApplyEditToPage(e) {
    e.preventDefault();
    if (!selectedId) return;

    const target = textItems.find((t) => t.id === selectedId);
    if (!target) return;

    setEditsByPage((prev) => ({
      ...prev,
      [pageNum]: {
        ...(prev[pageNum] || {}),
        [selectedId]: {
          ...target,
          newText: replacementText,
        },
      },
    }));
    setStatusMessage(`Staged edit on page ${pageNum}.`);
  }

  function handleClearPageEdit(itemId) {
    setEditsByPage((prev) => {
      const nextPage = { ...(prev[pageNum] || {}) };
      delete nextPage[itemId];
      return { ...prev, [pageNum]: nextPage };
    });
    if (selectedId === itemId) {
      setSelectedId(null);
      setReplacementText('');
    }
  }

  async function handleExportPdf({ file: targetFile, pdfBytes: exportedBytes, pagesTotal, editsCount, mode }) {
    setAuditWarning('');

    // 1. Trigger browser download immediately
    const blob = new Blob([exportedBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `edited-${targetFile.name}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    // 2. Log the export in D1 (non-blocking for the download)
    const result = await logAdminPdfEdit({
      fileName: targetFile.name,
      fileSizeBytes: exportedBytes.byteLength,
      pagesTotal,
      editsCount,
      saveMode: mode,
      status: 'exported',
    });

    if (!result.ok) {
      if (result.status === 401 || result.status === 403) {
        setAuditWarning('PDF downloaded, but your admin session is not authorized to log this edit.');
      } else {
        setAuditWarning(`PDF downloaded, but audit logging failed: ${result.error}`);
      }
    }
  }

  async function buildAndExport() {
    if (!file || !pdfBytes || !pdfDocRef.current) return;

    setIsBusy(true);
    setStatusMessage(
      saveMode === 'flatten'
        ? 'Flattening pages and deleting old text...'
        : 'Applying overlay edits with pdf-lib...'
    );

    try {
      let finalBytes;

      if (saveMode === 'flatten') {
        const outDoc = await PDFDocument.create();
        const scratchCanvas = document.createElement('canvas');
        const scratchCtx = scratchCanvas.getContext('2d', { willReadFrequently: true });

        for (let p = 1; p <= pageCount; p++) {
          const page = await pdfDocRef.current.getPage(p);
          const viewport = page.getViewport({ scale: renderScale });

          scratchCanvas.width = Math.floor(viewport.width);
          scratchCanvas.height = Math.floor(viewport.height);
          scratchCtx.clearRect(0, 0, scratchCanvas.width, scratchCanvas.height);

          await page.render({ canvasContext: scratchCtx, viewport }).promise;

          const pageEdits = Object.values(editsByPage[p] || {});
          for (const edit of pageEdits) {
            const bgColor = sampleBackgroundColor(scratchCtx, edit, renderScale);
            const rx = Math.max(0, Math.floor(edit.x * renderScale));
            const ry = Math.max(0, Math.floor(edit.y * renderScale));
            const rw = Math.max(2, Math.ceil(edit.width * renderScale));
            const rh = Math.max(2, Math.ceil(edit.height * renderScale));

            // Delete old visual text area and paint replacement cleanly
            scratchCtx.fillStyle = bgColor;
            scratchCtx.fillRect(rx - 1, ry - 1, rw + 2, rh + 2);

            const fontPx = Math.max(10, Math.round(edit.fontSize * renderScale));
            scratchCtx.fillStyle = '#111827';
            scratchCtx.font = `${fontPx}px sans-serif`;
            scratchCtx.textBaseline = 'bottom';
            scratchCtx.fillText(edit.newText, rx, ry + rh - 1);
          }

          const pngDataUrl = scratchCanvas.toDataURL('image/png');
          const pngBytes = await fetch(pngDataUrl).then((r) => r.arrayBuffer());
          const embeddedPng = await outDoc.embedPng(pngBytes);

          const pdfPage = outDoc.addPage([viewport.width / renderScale, viewport.height / renderScale]);
          pdfPage.drawImage(embeddedPng, {
            x: 0,
            y: 0,
            width: pdfPage.getWidth(),
            height: pdfPage.getHeight(),
          });
        }

        finalBytes = await outDoc.save();
      } else {
        // Overlay mode via pdf-lib (keeps selectable PDF structure, does not strip hidden streams)
        const doc = await PDFDocument.load(pdfBytes);
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const pages = doc.getPages();

        for (let p = 1; p <= pageCount; p++) {
          const pageEdits = Object.values(editsByPage[p] || {});
          if (!pageEdits.length) continue;

          const pdfPage = pages[p - 1];
          for (const edit of pageEdits) {
            const size = Math.max(8, edit.fontSize || 12);
            pdfPage.drawRectangle({
              x: edit.pdfX - 1,
              y: edit.pdfY - 2,
              width: Math.max(12, edit.width + 4),
              height: size + 4,
              color: rgb(1, 1, 1),
            });
            pdfPage.drawText(edit.newText, {
              x: edit.pdfX,
              y: edit.pdfY,
              size,
              font,
              color: rgb(0.07, 0.09, 0.15),
            });
          }
        }

        finalBytes = await doc.save();
      }

      await handleExportPdf({
        file,
        pdfBytes: finalBytes,
        pagesTotal: pageCount,
        editsCount: totalEditsCount,
        mode: saveMode,
      });

      setStatusMessage(`Exported edited-${file.name} (${totalEditsCount} edit${totalEditsCount === 1 ? '' : 's'}).`);
    } catch (err) {
      setStatusMessage(`Export failed: ${err?.message || 'Unknown error'}`);
      await logAdminPdfEdit({
        fileName: file.name,
        fileSizeBytes: pdfBytes.byteLength,
        pagesTotal: pageCount,
        editsCount: totalEditsCount,
        saveMode,
        status: 'failed',
        notes: err?.message || 'Export error',
      });
    } finally {
      setIsBusy(false);
    }
  }

  const canvasWidth = viewportRef.current?.width || 600;
  const canvasHeight = viewportRef.current?.height || 800;

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Admin PDF Text Editor</h2>
          <p className="text-xs text-slate-500">
            datapurchase.uk internal tool — click a text block to stage a replacement, then export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Upload PDF
            <input
              type="file"
              accept="application/pdf"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          <select
            value={saveMode}
            onChange={(e) => setSaveMode(e.target.value)}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-700"
            aria-label="Export mode"
          >
            <option value="flatten">Flatten &amp; Delete Old Text (Recommended)</option>
            <option value="overlay">Overlay Only (pdf-lib)</option>
          </select>

          <button
            type="button"
            disabled={!file || isBusy}
            onClick={buildAndExport}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isBusy ? 'Working...' : `Export PDF (${totalEditsCount})`}
          </button>
        </div>
      </div>

      {statusMessage && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">{statusMessage}</p>
      )}

      {auditWarning && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {auditWarning}
        </p>
      )}

      {file && (
        <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
          <div className="space-y-2 overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-3">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>
                Page {pageNum} of {pageCount}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pageNum <= 1 || isBusy}
                  onClick={() => setPageNum((n) => Math.max(1, n - 1))}
                  className="rounded border border-slate-300 bg-white px-2 py-1 disabled:opacity-50"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={pageNum >= pageCount || isBusy}
                  onClick={() => setPageNum((n) => Math.min(pageCount, n + 1))}
                  className="rounded border border-slate-300 bg-white px-2 py-1 disabled:opacity-50"
                >
                  Next
                </button>
                <select
                  value={renderScale}
                  onChange={(e) => setRenderScale(Number(e.target.value))}
                  className="rounded border border-slate-300 bg-white px-1.5 py-1"
                  aria-label="Render scale"
                >
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2x (Sharp)</option>
                  <option value={3}>3x (High-DPI)</option>
                </select>
              </div>
            </div>

            <div
              className="relative mx-auto bg-white shadow"
              style={{ width: `${canvasWidth}px`, height: `${canvasHeight}px` }}
            >
              <canvas ref={canvasRef} className="block h-full w-full" />

              {textItems.map((item) => {
                const isSelected = item.id === selectedId;
                const staged = currentPageEdits[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    title={staged ? `Edited: "${staged.newText}"` : item.str}
                    style={{
                      position: 'absolute',
                      left: `${item.x * renderScale}px`,
                      top: `${item.y * renderScale}px`,
                      width: `${Math.max(14, item.width * renderScale)}px`,
                      height: `${Math.max(12, item.height * renderScale)}px`,
                    }}
                    className={`cursor-pointer border text-left transition ${
                      isSelected
                        ? 'border-blue-600 bg-blue-500/20'
                        : staged
                          ? 'border-emerald-600 bg-emerald-500/20'
                          : 'border-transparent hover:border-blue-400/70 hover:bg-blue-400/10'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          <aside className="space-y-3 rounded-lg border border-slate-200 p-3">
            <h3 className="text-sm font-semibold text-slate-900">Edit Selected Text</h3>

            {selectedId ? (
              <form onSubmit={handleApplyEditToPage} className="space-y-2.5">
                <label className="block text-xs font-medium text-slate-600">
                  Replacement text
                  <textarea
                    rows={3}
                    value={replacementText}
                    onChange={(e) => setReplacementText(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm text-slate-900"
                  />
                </label>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    Stage Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleClearPageEdit(selectedId)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Remove
                  </button>
                </div>
              </form>
            ) : (
              <p className="text-xs text-slate-500">
                Click any highlighted text region on the PDF page to replace it.
              </p>
            )}

            <div className="border-t border-slate-200 pt-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Staged Edits (Page {pageNum})
              </h4>
              <ul className="mt-2 space-y-1.5 text-xs">
                {Object.values(currentPageEdits).length === 0 ? (
                  <li className="text-slate-400">No edits staged on this page.</li>
                ) : (
                  Object.values(currentPageEdits).map((ed) => (
                    <li
                      key={ed.id}
                      className="flex items-start justify-between gap-2 rounded bg-slate-50 p-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-slate-400 line-through">{ed.str}</div>
                        <div className="truncate font-medium text-slate-800">{ed.newText}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleClearPageEdit(ed.id)}
                        className="text-rose-600 hover:underline"
                      >
                        Undo
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </aside>
        </div>
      )}
    </section>
  );
}
