/**
 * Logs an admin PDF edit event to D1 via /api/admin/pdf-edit/log.
 * Never throws on network/audit failures unless throwOnError is true,
 * so the downloaded PDF is not disrupted.
 */
export async function logAdminPdfEdit(
  {
    fileName,
    fileSizeBytes = 0,
    pagesTotal = 1,
    editsCount = 0,
    saveMode = 'flatten', // 'stream' | 'flatten' | 'overlay'
    status = 'exported',  // 'exported' | 'failed'
    notes = '',
  },
  { throwOnError = false, timeoutMs = 8000 } = {}
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch('/api/admin/pdf-edit/log', {
      method: 'POST',
      credentials: 'include', // sends dp_session / session cookie
      headers: {
        'Content-Type': 'application/json',
      },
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

    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data?.ok) {
      const err = new Error(data?.error || `Audit log failed (${res.status})`);
      err.status = res.status;
      if (throwOnError) throw err;
      return { ok: false, status: res.status, error: err.message };
    }

    return { ok: true, log: data.log };
  } catch (err) {
    const message =
      err?.name === 'AbortError'
        ? 'Audit log request timed out'
        : err?.message || 'Network error while logging PDF edit';

    if (throwOnError) throw new Error(message);
    return { ok: false, status: 0, error: message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches recent admin PDF edit logs for an admin history panel.
 */
export async function fetchAdminPdfEditLogs(limit = 25) {
  const res = await fetch(`/api/admin/pdf-edit/log?limit=${encodeURIComponent(limit)}`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.ok) {
    const err = new Error(data?.error || `Failed to load edit logs (${res.status})`);
    err.status = res.status;
    throw err;
  }

  return data.logs || [];
}
