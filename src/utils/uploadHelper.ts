import { getAuthHeaders } from '../services/portalSession';

export interface UploadedFileResult {
  fileId: string;
  storedName: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
}

const CHUNK_SIZE_BYTES = 700 * 1024; // ~700 KB binary -> ~933 KB base64 JSON, safe through all proxies
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB max

function arrayBufferToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

async function parseErrorMessage(res: Response): Promise<string> {
  try {
    const text = await res.text();
    if (text) {
      try {
        const json = JSON.parse(text) as { error?: string };
        if (json?.error) return json.error;
      } catch {
        // non-JSON response (e.g. HTML 404/413/502)
      }
      if (res.status === 404 || res.status === 405) {
        return `Layanan unggah server tidak tersedia (HTTP ${res.status}). Pastikan server aplikasi berjalan.`;
      }
      if (res.status === 413) {
        return 'Ukuran berkas melebihi batas unggahan server.';
      }
    }
  } catch {
    // ignore read error
  }
  return `Gagal mengunggah berkas (HTTP ${res.status}).`;
}

export async function uploadFileToServer(file: File): Promise<UploadedFileResult> {
  if (file.size === 0) {
    throw new Error('Berkas kosong (0 byte). Pilih berkas yang valid.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Ukuran berkas melebihi batas maksimal 25 MB.');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const totalChunks = Math.max(1, Math.ceil(bytes.length / CHUNK_SIZE_BYTES));
  const uploadId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  let finalResult: UploadedFileResult | null = null;

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * CHUNK_SIZE_BYTES;
    const end = Math.min(bytes.length, start + CHUNK_SIZE_BYTES);
    const slice = bytes.subarray(start, end);
    const dataBase64 = arrayBufferToBase64(slice);

    const headers = await getAuthHeaders({
      'Content-Type': 'application/json',
    });

    const res = await fetch('/api/uploads/json', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        uploadId,
        chunkIndex,
        totalChunks,
        dataBase64,
      }),
    });

    if (!res.ok) {
      const msg = await parseErrorMessage(res);
      throw new Error(msg);
    }

    const data = (await res.json()) as UploadedFileResult | { received?: number };
    if (chunkIndex === totalChunks - 1) {
      finalResult = data as UploadedFileResult;
    }
  }

  if (!finalResult || !finalResult.url) {
    throw new Error('Gagal mengunggah berkas: respons server tidak lengkap.');
  }

  return finalResult;
}

export async function deleteFileFromServer(url: string): Promise<void> {
  if (!url.startsWith('/api/uploads/')) return;
  const filename = url.replace('/api/uploads/', '');
  try {
    const headers = await getAuthHeaders();
    await fetch(`/api/uploads/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
      headers,
    });
  } catch {
    // non-fatal cleanup
  }
}
