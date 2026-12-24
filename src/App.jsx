import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import {
  FiChevronDown,
  FiChevronUp,
  FiCpu,
  FiLayers,
  FiCheckCircle,
  FiCompass,
  FiTarget,
  FiCode,
  FiFileText,
  FiDownload,
  FiX,
  FiUpload,
} from 'react-icons/fi';
import { useAuth } from './context/AuthContext';
import Navbar, { THEME_CHANGE_EVENT, normalizeTheme, readSavedTheme, writeSavedTheme } from './components/Navbar';
import AuthPage from './pages/AuthPage';
import UserVendingHub from './components/vending/UserVendingHub';
import VendingTeam from './pages/VendingTeam';

const ALLOWED_PDF_EDITOR_EMAIL = 'mtlhumaid@gmail.com';

let pdfLibsPromise = null;
function loadPdfLibs() {
  if (!pdfLibsPromise) {
    pdfLibsPromise = Promise.all([
      import(/* @vite-ignore */ 'https://esm.sh/pdf-lib@1.17.1'),
      import(/* @vite-ignore */ 'https://esm.sh/pdfjs-dist@4.10.38'),
    ]).then(([pdfLib, pdfjsLib]) => {
      pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://esm.sh/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
      return {
        PDFDocument: pdfLib.PDFDocument,
        StandardFonts: pdfLib.StandardFonts,
        rgb: pdfLib.rgb,
        pdfjsLib,
      };
    });
  }
  return pdfLibsPromise;
}

async function logAdminPdfEdit(
  {
    fileName,
    fileSizeBytes = 0,
    pagesTotal = 1,
    editsCount = 0,
    saveMode = 'flatten',
    status = 'exported',
    notes = '',
  },
  timeoutMs = 8000
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    await fetch('/api/admin/pdf-edit/log', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        file_name: fileName,
        file_size_bytes: fileSizeBytes,
        pages_total: pagesTotal,
        edits_count: editsCount,
        save_mode: saveMode,
        status,
        notes,
      }),
      signal: controller.signal,
    });
  } catch {
    // Intentionally swallowed so PDF export/download is never disrupted.
  } finally {
    clearTimeout(timer);
  }
}

function sampleBackgroundColor(ctx, box, scale) {
  const x = Math.max(0, Math.floor(box.x * scale));
  const y = Math.max(0, Math.floor(box.y * scale));
  const w = Math.max(1, Math.ceil(box.width * scale));
  const h = Math.max(1, Math.ceil(box.height * scale));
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
    // Fallback on restricted canvas
  }

  return '#ffffff';
}

function InlinePdfEditorPanel({ theme = 'white', onClose }) {
  const isBrown = theme === 'brown';
  const [file, setFile] = useState(null);
  const [pdfBytes, setPdfBytes] = useState(null);
  const [pageCount, setPageCount] = useState(1);
  const [pageNum, setPageNum] = useState(1);
  const [textItems, setTextItems] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [replacementText, setReplacementText] = useState('');
  const [editsByPage, setEditsByPage] = useState({});
  const [saveMode, setSaveMode] = useState('flatten');
  const [renderScale, setRenderScale] = useState(2);
  const [statusMessage, setStatusMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const canvasRef = useRef(null);
  const viewportRef = useRef(null);
  const pdfDocRef = useRef(null);

  const currentPageEdits = editsByPage[pageNum] || {};
  const totalEditsCount = Object.values(editsByPage).reduce(
    (sum, pageMap) => sum + Object.keys(pageMap).length,
    0
  );

  async function handleFileChange(e) {
    const nextFile = e.target.files?.[0];
    if (!nextFile) return;

    setIsBusy(true);
    setStatusMessage('Loading PDF engine and file...');
    setSelectedId(null);
    setReplacementText('');
    setEditsByPage({});

    try {
      const { pdfjsLib } = await loadPdfLibs();
      const buffer = await nextFile.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;

      pdfDocRef.current = pdfDoc;
      setFile(nextFile);
      setPdfBytes(bytes);
      setPageCount(pdfDoc.numPages);
      setPageNum(1);
      setStatusMessage(
        `Loaded ${nextFile.name} (${pdfDoc.numPages} page${pdfDoc.numPages > 1 ? 's' : ''}).`
      );
    } catch (err) {
      setStatusMessage(`Failed to load PDF: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsBusy(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function renderPage() {
      const pdfDoc = pdfDocRef.current;
      const canvas = canvasRef.current;
      if (!pdfDoc || !canvas) return;

      const { pdfjsLib } = await loadPdfLibs();
      if (cancelled) return;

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
          pdfX: item.transform[4],
          pdfY: item.transform[5],
        });
      });

      setTextItems(items);
    }

    renderPage().catch((err) => {
      if (!cancelled) setStatusMessage(`Render error: ${err?.message || 'Unable to render page'}`);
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
        [selectedId]: { ...target, newText: replacementText },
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

  async function buildAndExport() {
    if (!file || !pdfBytes || !pdfDocRef.current) return;
    setIsBusy(true);
    setStatusMessage('Exporting PDF...');

    try {
      const { PDFDocument, StandardFonts, rgb } = await loadPdfLibs();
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

          for (const edit of Object.values(editsByPage[p] || {})) {
            const bgColor = sampleBackgroundColor(scratchCtx, edit, renderScale);
            const rx = Math.max(0, Math.floor(edit.x * renderScale));
            const ry = Math.max(0, Math.floor(edit.y * renderScale));
            const rw = Math.max(2, Math.ceil(edit.width * renderScale));
            const rh = Math.max(2, Math.ceil(edit.height * renderScale));

            scratchCtx.fillStyle = bgColor;
            scratchCtx.fillRect(rx - 1, ry - 1, rw + 2, rh + 2);

            const fontPx = Math.max(10, Math.round(edit.fontSize * renderScale));
            scratchCtx.fillStyle = '#111827';
            scratchCtx.font = `${fontPx}px sans-serif`;
            scratchCtx.textBaseline = 'bottom';
            scratchCtx.fillText(edit.newText, rx, ry + rh - 1);
          }

          const pngBytes = await fetch(scratchCanvas.toDataURL('image/png')).then((r) =>
            r.arrayBuffer()
          );
          const embeddedPng = await outDoc.embedPng(pngBytes);
          const pdfPage = outDoc.addPage([
            viewport.width / renderScale,
            viewport.height / renderScale,
          ]);
          pdfPage.drawImage(embeddedPng, {
            x: 0,
            y: 0,
            width: pdfPage.getWidth(),
            height: pdfPage.getHeight(),
          });
        }
        finalBytes = await outDoc.save();
      } else {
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

      const blob = new Blob([finalBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `edited-${file.name}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setStatusMessage(`Downloaded edited-${file.name}.`);

      void logAdminPdfEdit({
        fileName: file.name,
        fileSizeBytes: file.size || finalBytes.byteLength || 0,
        pagesTotal: pageCount,
        editsCount: totalEditsCount,
        saveMode,
        status: 'exported',
        notes: `renderScale=${renderScale}x`,
      });
    } catch (err) {
      const message = err?.message || 'Unknown error';
      setStatusMessage(`Export failed: ${message}`);

      void logAdminPdfEdit({
        fileName: file.name,
        fileSizeBytes: file.size || pdfBytes?.byteLength || 0,
        pagesTotal: pageCount,
        editsCount: totalEditsCount,
        saveMode,
        status: 'failed',
        notes: message.slice(0, 240),
      });
    } finally {
      setIsBusy(false);
    }
  }

  const canvasWidth = viewportRef.current?.width || 600;
  const canvasHeight = viewportRef.current?.height || 800;

  return (
    <section
      className={`mt-3.5 pt-3.5 border-t space-y-3 ${
        isBrown ? 'border-[#d6c3ab] text-[#3b2818]' : 'border-slate-200 text-slate-900'
      }`}
    >
      <div
        className={`rounded-2xl border p-4 space-y-3 ${
          isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-slate-50/90 border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm sm:text-base font-black tracking-tight">PDF Text Editor</h2>
            <p className={`text-xs ${isBrown ? 'text-[#5b412a]' : 'text-slate-500'}`}>
              Click any text block on a page, stage replacement, and export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                isBrown
                  ? 'bg-[#efe5d8] border-[#cfb99d] text-[#3b2818]'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <FiUpload size={13} />
              <span>Upload PDF</span>
              <input type="file" accept="application/pdf" onChange={handleFileChange} className="hidden" />
            </label>

            <select
              value={saveMode}
              onChange={(e) => setSaveMode(e.target.value)}
              aria-label="Export mode"
              className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold ${
                isBrown
                  ? 'bg-[#efe5d8] border-[#cfb99d] text-[#3b2818]'
                  : 'bg-white border-slate-300 text-slate-700'
              }`}
            >
              <option value="flatten">Flatten &amp; Delete Old Text</option>
              <option value="overlay">Overlay Only</option>
            </select>

            <button
              type="button"
              disabled={!file || isBusy}
              onClick={buildAndExport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-extrabold uppercase tracking-wider text-white disabled:opacity-50 cursor-pointer"
            >
              <FiDownload size={13} />
              <span>{isBusy ? 'Working...' : `Export PDF (${totalEditsCount})`}</span>
            </button>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
              >
                <FiX size={13} />
                <span>Close</span>
              </button>
            )}
          </div>
        </div>

        {statusMessage && (
          <p
            className={`rounded-xl px-3 py-2 text-xs font-medium ${
              isBrown ? 'bg-[#e8dccb] text-[#3b2818]' : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            {statusMessage}
          </p>
        )}

        {file && (
          <div className="grid gap-3.5 lg:grid-cols-[1fr_290px]">
            <div
              className={`space-y-2 overflow-auto rounded-xl border p-3 ${
                isBrown ? 'bg-[#e8dccb] border-[#cfb99d]' : 'bg-slate-100 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>
                  Page {pageNum} of {pageCount}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={pageNum <= 1 || isBusy}
                    onClick={() => setPageNum((n) => Math.max(1, n - 1))}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={pageNum >= pageCount || isBusy}
                    onClick={() => setPageNum((n) => Math.min(pageCount, n + 1))}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    Next
                  </button>
                  <select
                    value={renderScale}
                    onChange={(e) => setRenderScale(Number(e.target.value))}
                    aria-label="Render scale"
                    className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-slate-800"
                  >
                    <option value={1.5}>1.5x</option>
                    <option value={2}>2x</option>
                    <option value={3}>3x</option>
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
                      style={{
                        position: 'absolute',
                        left: `${item.x * renderScale}px`,
                        top: `${item.y * renderScale}px`,
                        width: `${Math.max(14, item.width * renderScale)}px`,
                        height: `${Math.max(12, item.height * renderScale)}px`,
                      }}
                      className={`cursor-pointer border text-left ${
                        isSelected
                          ? 'border-blue-600 bg-blue-500/20'
                          : staged
                            ? 'border-emerald-600 bg-emerald-500/20'
                            : 'border-transparent hover:border-blue-400/70'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            <aside
              className={`space-y-3 rounded-xl border p-3 ${
                isBrown ? 'bg-[#efe5d8] border-[#cfb99d]' : 'bg-white border-slate-200'
              }`}
            >
              <h3 className="text-xs font-black uppercase tracking-wider">Edit Selected Text</h3>
              {selectedId ? (
                <form onSubmit={handleApplyEditToPage} className="space-y-2.5">
                  <textarea
                    rows={3}
                    value={replacementText}
                    onChange={(e) => setReplacementText(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white p-2 text-xs text-slate-900"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="flex-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                    >
                      Stage Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClearPageEdit(selectedId)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                </form>
              ) : (
                <p className={`text-xs ${isBrown ? 'text-[#5b412a]' : 'text-slate-500'}`}>
                  Click any text region on the page to edit.
                </p>
              )}
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}

function GlobalCompanyBanner({
  brandName = 'DATAPURCHASE.UK',
  theme = 'white',
}) {
  const [expanded, setExpanded] = useState(false);
  const [pdfEditorOpen, setPdfEditorOpen] = useState(false);
  const { user } = useAuth();
  const isBrown = theme === 'brown';
  const resolvedEmail = String(
    user?.email || user?.user_email || user?.profile?.email || ''
  )
    .trim()
    .toLowerCase();
  const canEditPdf =
    resolvedEmail === ALLOWED_PDF_EDITOR_EMAIL ||
    Number(user?.is_admin) === 1 ||
    ['admin', 'super_admin'].includes(String(user?.role || '').toLowerCase());

  return (
    <header
      className={`w-full border-b transition-colors duration-200 ${
        isBrown
          ? 'bg-[#efe5d8]/95 text-[#3b2818] border-[#d6c3ab]'
          : 'bg-white/95 text-slate-900 border-slate-200/90 backdrop-blur-xs shadow-2xs'
      }`}
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2">
        {/* Clean Right-Aligned Utility Action Bar */}
        <div className="flex items-center justify-end gap-2.5">
          {canEditPdf && (
            <button
              type="button"
              onClick={() => setPdfEditorOpen((prev) => !prev)}
              aria-expanded={pdfEditorOpen}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer shrink-0 ${
                pdfEditorOpen
                  ? isBrown
                    ? 'bg-[#3b2818] text-[#f5eee6] shadow-xs'
                    : 'bg-slate-900 text-white shadow-xs'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
              }`}
            >
              <FiFileText size={13} />
              <span>{pdfEditorOpen ? 'Hide PDF Editor' : 'Edit PDF'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[11px] font-extrabold uppercase tracking-wider transition-all cursor-pointer shrink-0 ${
              expanded
                ? isBrown
                  ? 'bg-[#3b2818] text-[#f5eee6] shadow-xs'
                  : 'bg-slate-900 text-white shadow-xs'
                : 'bg-[#F0B90B] hover:bg-[#FCD535] text-slate-950 shadow-2xs'
            }`}
          >
            <span>{expanded ? 'Hide Details' : 'Full Details'}</span>
            {expanded ? <FiChevronUp size={14} /> : <FiChevronDown size={14} />}
          </button>
        </div>

        {/* Admin-Only PDF Text Editor (mtlhumaid@gmail.com or admin role) */}
        {canEditPdf && pdfEditorOpen && (
          <InlinePdfEditorPanel theme={theme} onClose={() => setPdfEditorOpen(false)} />
        )}

        {/* Expandable Full Details Section */}
        {expanded && (
          <div
            className={`mt-3.5 pt-3.5 border-t space-y-4 ${
              isBrown ? 'border-[#d6c3ab] text-[#3b2818]' : 'border-slate-200 text-slate-800'
            }`}
          >
            <div
              className={`border rounded-2xl p-4 sm:p-5 space-y-2.5 ${
                isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-slate-50/90 border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg border ${
                    isBrown
                      ? 'bg-amber-500/15 border-amber-600/30 text-amber-900'
                      : 'bg-blue-50 border-blue-200 text-blue-700'
                  }`}
                >
                  1. About {brandName}
                </span>
                <span className={`text-[11px] font-semibold ${isBrown ? 'text-[#6e5239]' : 'text-slate-500'}`}>
                  Digital Services &bull; Data Bundle Marketplace &bull; Blockchain Technology
                </span>
              </div>

              <h2 className="text-base sm:text-lg font-black tracking-tight">
                Buy Data. Stay Connected. Experience Digital Convenience.
              </h2>
              <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                {brandName} is a modern, technology-driven digital platform designed to make purchasing
                mobile data bundles simple, fast, reliable, and accessible. Our mission is to transform
                the digital data purchasing experience through advanced website technology, intelligent
                automation, secure payment infrastructure, and blockchain-powered innovation—for
                personal use, family members, businesses, and customers.
              </p>
              <p className={`text-xs font-extrabold uppercase tracking-wider pt-0.5 ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                Fast &bull; Convenient &bull; Reliable &bull; Technology-Driven
              </p>
            </div>

            <div className="space-y-2.5">
              <div
                className={`flex items-center gap-2 text-xs font-black uppercase tracking-widest ${
                  isBrown ? 'text-amber-800' : 'text-blue-700'
                }`}
              >
                <FiLayers size={14} />
                <span>2. Core Platform Features</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div
                  className={`border rounded-2xl p-4 space-y-2 ${
                    isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <h3 className="text-sm font-black">High-Quality Data Bundle Purchasing</h3>
                  <ul className={`space-y-1.5 text-xs sm:text-sm ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Fast, convenient multi-network data bundle purchases across flexible plans</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Transparent pricing, automated processing, and instant status updates</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Clear digital transaction history and an intuitive interface</span>
                    </li>
                  </ul>
                </div>

                <div
                  className={`border rounded-2xl p-4 space-y-2 ${
                    isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <h3 className="text-sm font-black">Advanced Payment Infrastructure</h3>
                  <ul className={`space-y-1.5 text-xs sm:text-sm ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Secure online payment integration with automated verification</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Real-time wallet balance updates and transaction reference tracking</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Continuous payment status monitoring and reliable transaction records</span>
                    </li>
                  </ul>
                </div>

                <div
                  className={`border rounded-2xl p-4 space-y-2 ${
                    isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <h3 className="text-sm font-black">Intelligent Automation</h3>
                  <ul className={`space-y-1.5 text-xs sm:text-sm ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Automated data delivery processing and payment-to-purchase workflows</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Real-time monitoring, confirmation notifications, and error handling</span>
                    </li>
                  </ul>
                </div>

                <div
                  className={`border rounded-2xl p-4 space-y-2 ${
                    isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <FiCpu className={isBrown ? 'text-amber-700 shrink-0' : 'text-blue-600 shrink-0'} size={15} />
                    <h3 className="text-sm font-black">Blockchain Technology Integration</h3>
                  </div>
                  <ul className={`space-y-1.5 text-xs sm:text-sm ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Transparent verification, blockchain references, and improved auditability</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <FiCheckCircle className="text-emerald-600 shrink-0 mt-0.5" size={14} />
                      <span>Digital payment, smart contract, and decentralized payment readiness</span>
                    </li>
                  </ul>
                  <p className={`text-[11px] pt-0.5 ${isBrown ? 'text-[#6e5239]' : 'text-slate-500'}`}>
                    Blockchain features depend on the networks and integrations implemented.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div
                className={`border rounded-2xl p-4 space-y-2 ${
                  isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-slate-50/90 border-slate-200'
                }`}
              >
                <div className={`flex items-center gap-2 text-xs font-black uppercase tracking-wider ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                  <FiCompass size={14} />
                  <span>3. Our Vision</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                  To establish {brandName} as a trusted digital marketplace for mobile data services,
                  combining modern web technologies, secure financial infrastructure, automation, and
                  blockchain innovation.
                </p>

                <div className={`flex items-center gap-2 text-xs font-black uppercase tracking-wider pt-1.5 ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                  <FiTarget size={14} />
                  <span>4. Our Mission</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                  To make digital connectivity more accessible through affordable data purchasing,
                  reliable transaction processing, convenient digital payments, a professional user
                  experience, and continuous innovation.
                </p>
              </div>

              <div
                className={`border rounded-2xl p-4 space-y-2 ${
                  isBrown ? 'bg-[#f5eee6] border-[#d6c3ab]' : 'bg-slate-50/90 border-slate-200'
                }`}
              >
                <div className={`flex items-center gap-2 text-xs font-black uppercase tracking-wider ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                  <FiCode size={14} />
                  <span>5. Technology &amp; Development</span>
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                  Built on scalable modern architecture spanning responsive UI, secure backend systems,
                  API-driven delivery, automated transaction management, digital payments, blockchain
                  integration, database management, performance optimization, and security engineering.
                </p>

                <div className={`text-xs font-black uppercase tracking-wider pt-1.5 ${isBrown ? 'text-amber-800' : 'text-blue-700'}`}>
                  6. Platform Commitment
                </div>
                <p className={`text-xs sm:text-sm leading-relaxed ${isBrown ? 'text-[#4f3824]' : 'text-slate-600'}`}>
                  Committed to straightforward, transparent, and efficient mobile data purchasing
                  with continuous reliability, usability, and solution improvements.
                </p>
              </div>
            </div>

            <div
              className={`border rounded-2xl p-4 ${
                isBrown
                  ? 'bg-[#e8dccb] border-[#cfb99d]'
                  : 'bg-blue-50/70 border-blue-200'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <p className={`text-xs italic ${isBrown ? 'text-[#5b412a]' : 'text-slate-600'}`}>
                  Building innovative digital solutions for a connected future.
                </p>

                <div className={`text-xs sm:text-right space-y-0.5 ${isBrown ? 'text-[#5b412a]' : 'text-slate-600'}`}>
                  <p className={`font-bold ${isBrown ? 'text-[#2b1c10]' : 'text-slate-900'}`}>
                    {brandName} &mdash; Your Connectivity, Our Technology.
                  </p>
                  <p>&copy; 2026 {brandName}. All Rights Reserved.</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </header>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center font-sans">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Syncing Vending Session...
          </p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

export default function App() {
  const [theme, setTheme] = useState(readSavedTheme);

  const handleThemeChange = useCallback((nextTheme) => {
    setTheme(writeSavedTheme(nextTheme));
  }, []);

  useEffect(() => {
    const onThemeSync = (event) => {
      setTheme(normalizeTheme(event?.detail?.theme ?? readSavedTheme()));
    };
    window.addEventListener(THEME_CHANGE_EVENT, onThemeSync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeSync);
  }, []);

  const isBrown = theme === 'brown';

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors duration-200 ${
        isBrown ? 'bg-[#f5eee6] text-[#3b2818]' : 'bg-white text-slate-900'
      }`}
    >
      <Navbar theme={theme} onThemeChange={handleThemeChange} />
      <GlobalCompanyBanner theme={theme} />
      <div className="flex-1">
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route
            path="/vending"
            element={
              <ProtectedRoute>
                <UserVendingHub />
              </ProtectedRoute>
            }
          />
          <Route
            path="/vending-team"
            element={
              <ProtectedRoute>
                <VendingTeam />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/vending" replace />} />
        </Routes>
      </div>
    </div>
  );
}
