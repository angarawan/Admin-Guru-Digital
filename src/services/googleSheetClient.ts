import * as XLSX from 'xlsx';

export const EXTERNAL_SHEET_URL_STORAGE_KEY = 'agd_external_sheet_url';

export interface ParsedGoogleSheetRef {
  raw: string;
  sheetId: string | null;
  gid: string;
  isPublished: boolean;
  publishedBaseUrl: string | null;
  directCsvUrl: string | null;
}

export interface LoadedGoogleSheetResult {
  workbook: XLSX.WorkBook | null;
  sheetNames: string[];
  selectedSheet: string;
  rows: any[][];
  method: 'xlsx' | 'csv' | 'jsonp';
}

export function getSavedExternalSheetUrl(fallbackSpreadsheetId?: string): string {
  try {
    const saved = localStorage.getItem(EXTERNAL_SHEET_URL_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // ignore storage errors
  }

  if (fallbackSpreadsheetId && fallbackSpreadsheetId.trim()) {
    return fallbackSpreadsheetId.trim();
  }

  try {
    const rawSettings = localStorage.getItem('agd_settings');
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings);
      if (parsed?.spreadsheetId && String(parsed.spreadsheetId).trim()) {
        return String(parsed.spreadsheetId).trim();
      }
    }
  } catch {
    // ignore
  }

  return '';
}

export function saveExternalSheetUrl(url: string): void {
  try {
    const trimmed = url.trim();
    if (trimmed) {
      localStorage.setItem(EXTERNAL_SHEET_URL_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(EXTERNAL_SHEET_URL_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
}

export function extractGoogleSheetInfo(inputUrl: string): ParsedGoogleSheetRef {
  const raw = (inputUrl || '').trim();
  if (!raw) {
    return {
      raw: '',
      sheetId: null,
      gid: '',
      isPublished: false,
      publishedBaseUrl: null,
      directCsvUrl: null,
    };
  }

  const gidMatch = raw.match(/[?&#]gid=(\d+)/);
  const gid = gidMatch ? gidMatch[1] : '';

  // Direct CSV / tqx=out:csv link
  if (raw.includes('tqx=out:csv') || raw.includes('output=csv') || /\.csv($|\?)/i.test(raw)) {
    return {
      raw,
      sheetId: null,
      gid,
      isPublished: raw.includes('/d/e/'),
      publishedBaseUrl: null,
      directCsvUrl: raw,
    };
  }

  // Published Google Sheet URL (/spreadsheets/d/e/2PACX-.../pubhtml or /pub)
  const pubMatch = raw.match(/(https?:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/e\/[a-zA-Z0-9-_]+)\/(?:pubhtml|pub)/);
  if (pubMatch) {
    return {
      raw,
      sheetId: null,
      gid,
      isPublished: true,
      publishedBaseUrl: `${pubMatch[1]}/pub`,
      directCsvUrl: `${pubMatch[1]}/pub?output=csv${gid ? `&gid=${gid}` : ''}`,
    };
  }

  // Standard or multi-account Google Sheets URL: /spreadsheets/d/<ID> or /spreadsheets/u/0/d/<ID>
  const sheetsMatch = raw.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/(?!e\/)([a-zA-Z0-9-_]{15,})/);
  if (sheetsMatch) {
    return {
      raw,
      sheetId: sheetsMatch[1],
      gid,
      isPublished: false,
      publishedBaseUrl: null,
      directCsvUrl: null,
    };
  }

  // Google Drive link: drive.google.com/file/d/<ID> or ?id=<ID>
  const driveMatch =
    raw.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9-_]{15,})/) ||
    raw.match(/[?&]id=([a-zA-Z0-9-_]{15,})/);
  if (driveMatch) {
    return {
      raw,
      sheetId: driveMatch[1],
      gid,
      isPublished: false,
      publishedBaseUrl: null,
      directCsvUrl: null,
    };
  }

  // Raw Spreadsheet ID pasted directly
  if (/^[a-zA-Z0-9-_]{20,100}$/.test(raw)) {
    return {
      raw,
      sheetId: raw,
      gid: '',
      isPublished: false,
      publishedBaseUrl: null,
      directCsvUrl: null,
    };
  }

  return {
    raw,
    sheetId: null,
    gid,
    isPublished: false,
    publishedBaseUrl: null,
    directCsvUrl: null,
  };
}

export function toGoogleSpreadsheetOpenUrl(input: string): string | null {
  const info = extractGoogleSheetInfo(input);
  if (info.sheetId) {
    return `https://docs.google.com/spreadsheets/d/${info.sheetId}/edit${info.gid ? `#gid=${info.gid}` : ''}`;
  }
  if (/^https?:\/\//i.test(input.trim())) {
    return input.trim();
  }
  return null;
}

export function pickBestWorkbookSheet(
  wb: XLSX.WorkBook,
  preferredName: string,
  scoreNameHeader?: (h: string) => number
): string {
  const names = wb.SheetNames || [];
  if (names.length === 0) return '';

  const pref = (preferredName || '').trim().toLowerCase();
  if (pref) {
    const exactPref = names.find((n) => n.trim().toLowerCase() === pref);
    if (exactPref) return exactPref;
    const partialPref = names.find((n) => n.trim().toLowerCase().includes(pref));
    if (partialPref) return partialPref;
  }

  const jawabanSheet = names.find((n) => {
    const l = n.trim().toLowerCase();
    return l === 'jawaban' || l.includes('jawaban') || l.includes('form responses') || l.includes('respon');
  });
  if (jawabanSheet) return jawabanSheet;

  for (const name of names) {
    const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });
    for (let r = 0; r < Math.min(8, rows.length); r++) {
      const lower = Array.from(rows[r] || [], (c) => String(c ?? '').toLowerCase().trim());
      const hasName = scoreNameHeader
        ? lower.some((h) => scoreNameHeader(h) > 0)
        : lower.some((h) => h === 'nama' || h.includes('nama siswa') || h.includes('nama murid'));
      const hasScore = lower.some((h) => h.includes('nilai') || h.includes('skor') || h === 'score');
      if (hasName && hasScore) return name;
    }
  }

  return names[0];
}

function formatGvizCell(cell: any): any {
  if (!cell || (cell.v === null && cell.f === undefined)) return '';
  if (typeof cell.v === 'number') return cell.v;
  if (cell.f !== undefined && cell.f !== null && String(cell.f).trim() !== '') {
    return String(cell.f);
  }
  return cell.v ?? '';
}

function fetchGvizViaJsonp(sheetId: string, sheetName?: string, gid?: string): Promise<any[][]> {
  return new Promise((resolve, reject) => {
    const cbName = `__agdGvizCb_${Date.now()}_${Math.floor(Math.random() * 100000)}`;
    const params = new URLSearchParams();
    params.set('tqx', `out:json;responseHandler:${cbName}`);
    if (sheetName && sheetName.trim()) {
      params.set('sheet', sheetName.trim());
    } else if (gid) {
      params.set('gid', gid);
    }

    const src = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?${params.toString()}`;
    const script = document.createElement('script');
    script.src = src;
    script.async = true;

    let settled = false;
    const cleanup = () => {
      if ((window as any)[cbName]) {
        try {
          delete (window as any)[cbName];
        } catch {
          (window as any)[cbName] = undefined;
        }
      }
      if (script.parentNode) {
        script.parentNode.removeChild(script);
      }
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('TIMEOUT_OR_PRIVATE'));
    }, 10000);

    (window as any)[cbName] = (payload: any) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();

      if (!payload || payload.status === 'error' || !payload.table) {
        reject(new Error('GVIZ_ERROR'));
        return;
      }

      const cols: any[] = Array.isArray(payload.table.cols) ? payload.table.cols : [];
      const rowsData: any[] = Array.isArray(payload.table.rows) ? payload.table.rows : [];

      const headerRow = cols.map((c) => (c?.label ? String(c.label).trim() : String(c?.id || '').trim()));
      const hasHeaderLabels = cols.some((c) => c?.label && String(c.label).trim() !== '');

      const grid: any[][] = [];
      if (hasHeaderLabels) {
        grid.push(headerRow);
      }

      for (const rowObj of rowsData) {
        const cells = Array.isArray(rowObj?.c) ? rowObj.c : [];
        grid.push(cols.map((_, idx) => formatGvizCell(cells[idx])));
      }

      resolve(grid);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('SCRIPT_LOAD_ERROR'));
    };

    document.head.appendChild(script);
  });
}

function looksLikeGradeGrid(rows: any[][], scoreNameHeader?: (h: string) => number): boolean {
  for (let r = 0; r < Math.min(8, rows.length); r++) {
    const lower = Array.from(rows[r] || [], (c) => String(c ?? '').toLowerCase().trim());
    const hasName = scoreNameHeader
      ? lower.some((h) => scoreNameHeader(h) > 0)
      : lower.some((h) => h === 'nama' || h.includes('nama siswa') || h.includes('nama murid') || h.includes('nama lengkap'));
    const hasScore = lower.some((h) => h.includes('nilai') || h.includes('skor') || h === 'score' || h === 'sts' || h === 'sas');
    if (hasName && hasScore) return true;
  }
  return false;
}

export async function loadExternalGoogleSheet(
  inputUrl: string,
  preferredSheetName = 'Jawaban',
  scoreNameHeader?: (h: string) => number
): Promise<LoadedGoogleSheetResult> {
  const info = extractGoogleSheetInfo(inputUrl);
  if (!info.sheetId && !info.directCsvUrl) {
    throw new Error('INVALID_URL');
  }

  let sawPrivateHtml = false;

  // 1. Full XLSX workbook download -> loads ALL tabs accurately (Jawaban, Pengaturan, Datasiswa, etc.)
  if (info.sheetId && !info.isPublished) {
    try {
      const xlsxUrl = `https://docs.google.com/spreadsheets/d/${info.sheetId}/export?format=xlsx`;
      const xlsxRes = await fetch(xlsxUrl, { redirect: 'follow' });
      const contentType = (xlsxRes.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        sawPrivateHtml = true;
      } else if (xlsxRes.ok) {
        const buf = await xlsxRes.arrayBuffer();
        const bytes = new Uint8Array(buf);
        // Valid XLSX/ZIP files begin with 'PK' (0x50, 0x4b); HTML responses begin with '<' (0x3c)
        if (bytes.length >= 2 && bytes[0] === 0x3c) {
          sawPrivateHtml = true;
        } else if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
          const wb = XLSX.read(buf, { type: 'array' });
          if (wb.SheetNames && wb.SheetNames.length > 0) {
            const chosenSheet = pickBestWorkbookSheet(wb, preferredSheetName, scoreNameHeader);
            const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[chosenSheet], { header: 1, defval: '' });
            return {
              workbook: wb,
              sheetNames: wb.SheetNames,
              selectedSheet: chosenSheet,
              rows,
              method: 'xlsx',
            };
          }
        }
      }
    } catch {
      // Fall through to CSV & JSONP fallbacks
    }
  }

  // 2. Direct CSV via fetch (gviz/tq has NO 307 redirect, or published/gid CSV)
  const csvCandidates: Array<{ url: string; label: string }> = [];
  if (info.directCsvUrl) {
    csvCandidates.push({ url: info.directCsvUrl, label: preferredSheetName || 'Sheet' });
  } else if (info.sheetId) {
    const cleanPref = (preferredSheetName || '').trim();
    if (cleanPref) {
      csvCandidates.push({
        url: `https://docs.google.com/spreadsheets/d/${info.sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(cleanPref)}`,
        label: cleanPref,
      });
    }
    if (info.gid) {
      csvCandidates.push({
        url: `https://docs.google.com/spreadsheets/d/${info.sheetId}/gviz/tq?tqx=out:csv&gid=${info.gid}`,
        label: `Tab gid=${info.gid}`,
      });
      csvCandidates.push({
        url: `https://docs.google.com/spreadsheets/d/${info.sheetId}/export?format=csv&gid=${info.gid}`,
        label: `Tab gid=${info.gid}`,
      });
    }
    csvCandidates.push({
      url: `https://docs.google.com/spreadsheets/d/${info.sheetId}/gviz/tq?tqx=out:csv`,
      label: cleanPref || 'Sheet1',
    });
  }

  let firstCsvFallback: LoadedGoogleSheetResult | null = null;
  for (let i = 0; i < csvCandidates.length; i++) {
    const candidate = csvCandidates[i];
    try {
      const res = await fetch(candidate.url, { redirect: 'follow' });
      if (!res.ok) continue;
      const text = await res.text();
      const lower = text.trim().toLowerCase();
      if (lower.startsWith('<!doctype') || lower.startsWith('<html')) {
        sawPrivateHtml = true;
        continue;
      }
      const wb = XLSX.read(text, { type: 'string' });
      const firstName = wb.SheetNames[0];
      if (!firstName) continue;
      const rows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[firstName], { header: 1, defval: '' });
      if (rows.length > 0) {
        const result: LoadedGoogleSheetResult = {
          workbook: null,
          sheetNames: [],
          selectedSheet: candidate.label,
          rows,
          method: 'csv',
        };
        if (looksLikeGradeGrid(rows, scoreNameHeader) || !info.gid || i === csvCandidates.length - 1) {
          return result;
        }
        if (!firstCsvFallback) firstCsvFallback = result;
      }
    } catch {
      // Try next candidate
    }
  }
  if (firstCsvFallback) return firstCsvFallback;

  // 3. JSONP fallback (<script src=".../gviz/tq?tqx=responseHandler:...">) -> bypasses CORS restrictions
  if (info.sheetId) {
    const jsonpAttempts: Array<{ sheet?: string; gid?: string; label: string }> = [];
    if (preferredSheetName.trim()) {
      jsonpAttempts.push({ sheet: preferredSheetName.trim(), label: preferredSheetName.trim() });
    }
    if (info.gid) {
      jsonpAttempts.push({ gid: info.gid, label: `Tab gid=${info.gid}` });
    }
    jsonpAttempts.push({ label: preferredSheetName.trim() || 'Sheet1' });

    let firstJsonpFallback: LoadedGoogleSheetResult | null = null;
    for (let i = 0; i < jsonpAttempts.length; i++) {
      const attempt = jsonpAttempts[i];
      try {
        const rows = await fetchGvizViaJsonp(info.sheetId, attempt.sheet, attempt.gid);
        if (rows.length > 0) {
          const result: LoadedGoogleSheetResult = {
            workbook: null,
            sheetNames: [],
            selectedSheet: attempt.label,
            rows,
            method: 'jsonp',
          };
          if (looksLikeGradeGrid(rows, scoreNameHeader) || !info.gid || i === jsonpAttempts.length - 1) {
            return result;
          }
          if (!firstJsonpFallback) firstJsonpFallback = result;
        }
      } catch {
        // Try next JSONP attempt
      }
    }
    if (firstJsonpFallback) return firstJsonpFallback;
  }

  throw new Error(sawPrivateHtml ? 'PRIVATE_SHEET' : 'FETCH_FAILED');
}
