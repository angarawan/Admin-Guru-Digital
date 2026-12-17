/**
 * Client API untuk komunikasi dengan Google Apps Script Web App
 */

export interface ApiResponse<T = any> {
  status: 'success' | 'error';
  message?: string;
  data?: T;
  id?: string;
  url?: string;
}

export async function pingAppsScript(url: string): Promise<ApiResponse> {
  const cleanUrl = (url || '').trim();
  if (cleanUrl.includes('docs.google.com/spreadsheets')) {
    return {
      status: 'error',
      message:
        'Link yang dimasukkan adalah link Google Spreadsheet, bukan URL Google Apps Script Web App. URL Apps Script diawali https://script.google.com/macros/s/.../exec. Untuk link Spreadsheet nilai, gunakan kolom "Link / ID Google Spreadsheet" di bawah.',
    };
  }
  if (!cleanUrl || !cleanUrl.startsWith('https://script.google.com/')) {
    return {
      status: 'error',
      message: 'URL Google Apps Script tidak valid. Harus diawali https://script.google.com/ dan diakhiri /exec',
    };
  }
  if (cleanUrl.endsWith('/dev')) {
    return {
      status: 'error',
      message: 'Anda menggunakan URL uji (/dev). Gunakan URL Deployment Web App yang berakhiran /exec.',
    };
  }

  try {
    const fetchUrl = `${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}action=ping&_t=${Date.now()}`;
    const res = await fetch(fetchUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      return { status: 'error', message: `Server mengembalikan status HTTP ${res.status}` };
    }

    const rawText = await res.text();
    const trimmed = rawText.trim().toLowerCase();
    if (trimmed.startsWith('<!doctype') || trimmed.startsWith('<html')) {
      return {
        status: 'error',
        message:
          'Apps Script meminta login Google / mengembalikan halaman HTML. Pastikan saat Deploy → Who has access dipilih "Anyone" (Siapa saja), lalu salin URL /exec terbaru.',
      };
    }

    const data = JSON.parse(rawText);
    return data;
  } catch (err: any) {
    return {
      status: 'error',
      message:
        err?.message === 'Failed to fetch'
          ? 'Tidak dapat terhubung ke Apps Script (CORS/Akses ditolak). Pastikan Deploy Web App diset "Execute as: Me" dan "Who has access: Anyone".'
          : err?.message || 'Gagal terhubung ke Google Apps Script. Pastikan Web App di-deploy dengan akses "Anyone".',
    };
  }
}

export async function runSetupSpreadsheetRemote(url: string): Promise<ApiResponse> {
  return postToAppsScript(url, { action: 'setupSheets' });
}

export async function saveRowRemote(url: string, sheet: string, data: any): Promise<ApiResponse> {
  return postToAppsScript(url, {
    action: 'saveRow',
    sheet,
    data,
  });
}

export async function batchSaveRowsRemote(url: string, sheet: string, data: any[]): Promise<ApiResponse> {
  return postToAppsScript(url, {
    action: 'batchSave',
    sheet,
    data,
  });
}

export async function deleteRowRemote(url: string, sheet: string, id: string): Promise<ApiResponse> {
  return postToAppsScript(url, {
    action: 'deleteRow',
    sheet,
    id,
  });
}

export async function uploadSignatureRemote(
  url: string,
  base64Data: string,
  filename: string,
  folderId?: string
): Promise<ApiResponse> {
  return postToAppsScript(url, {
    action: 'uploadSignature',
    base64: base64Data,
    filename,
    folderId: folderId || '',
  });
}

export async function fetchAllRemoteData(url: string): Promise<ApiResponse<Record<string, any[]>>> {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl) return { status: 'error', message: 'URL belum dikonfigurasi' };
  try {
    const fetchUrl = `${cleanUrl}${cleanUrl.includes('?') ? '&' : '?'}action=getAllData&_t=${Date.now()}`;
    const res = await fetch(fetchUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rawText = await res.text();
    if (rawText.trim().toLowerCase().startsWith('<')) {
      throw new Error('Apps Script mengembalikan HTML. Periksa izin akses deployment ("Anyone").');
    }
    const json = JSON.parse(rawText);
    return json;
  } catch (err: any) {
    return { status: 'error', message: err.message || 'Gagal mengambil data dari Google Spreadsheet' };
  }
}

/**
 * Helper untuk mengirim POST payload ke Google Apps Script Web App
 */
async function postToAppsScript(url: string, payload: any): Promise<ApiResponse> {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl || !cleanUrl.startsWith('https://script.google.com/')) {
    return { status: 'error', message: 'URL Google Apps Script belum valid.' };
  }

  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8', // Apps Script menangani text/plain tanpa CORS preflight OPTIONS issue
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`HTTP error ${res.status}`);
    }

    const rawText = await res.text();
    if (rawText.trim().toLowerCase().startsWith('<')) {
      throw new Error('Apps Script meminta izin akses / belum diset "Anyone".');
    }

    const data = JSON.parse(rawText);
    return data;
  } catch (err: any) {
    console.error('Error posting to Apps Script:', err);
    return {
      status: 'error',
      message: err.message || 'Gagal menyimpan ke Google Spreadsheet. Silakan periksa koneksi atau URL Web App.',
    };
  }
}
