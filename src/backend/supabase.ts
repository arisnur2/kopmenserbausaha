import { Buffer } from 'node:buffer';
import {
  BackendEnv,
  DataStoreAdapter,
  HealthDiagnostics,
  PortalCollectionName,
  PortalDataStore,
  StoredCredentialRecord,
  UploadedFilePayload,
} from './types';

export const SUPABASE_SERVER_USER_AGENT =
  'kksu-pacitan-server/1.0 (Cloudflare-Workers; Non-Browser)';
const STORAGE_BUCKET = 'kksu-uploads';
const REQUEST_TIMEOUT_MS = 12_000;
const REQUIRED_TABLES = [
  'app_credentials',
  'cooperative_settings',
  'cooperative_records',
  'meeting_attachments',
  'upload_chunks',
  'uploaded_files',
] as const;

export type SupabaseErrorCode =
  | 'SUPABASE_NOT_CONFIGURED'
  | 'SUPABASE_CONNECTION_ERROR'
  | 'SUPABASE_BAD_RESPONSE'
  | 'SUPABASE_AUTH_ERROR'
  | 'SUPABASE_SCHEMA_MISSING'
  | 'SUPABASE_PERMISSION_ERROR'
  | 'SUPABASE_QUERY_ERROR'
  | 'SUPABASE_STORAGE_ERROR';

export class SupabaseError extends Error {
  readonly status: number;
  readonly code: SupabaseErrorCode;
  readonly details?: string;

  constructor(
    status: number,
    code: SupabaseErrorCode,
    message: string,
    details?: string
  ) {
    super(message);
    this.name = 'SupabaseError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function hasSupabasePartialOrFullConfig(env: BackendEnv): boolean {
  return Boolean((env.SUPABASE_URL || '').trim() || (env.SUPABASE_SERVICE_ROLE_KEY || '').trim());
}

export function resolveSupabaseConfig(env: BackendEnv): {
  baseUrl: string;
  serviceRoleKey: string;
} {
  const rawUrl = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceRoleKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!rawUrl) {
    throw new SupabaseError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Konfigurasi SUPABASE_URL belum diatur. Tambahkan SUPABASE_URL di Secrets Cloudflare Workers atau environment server.'
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new SupabaseError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Format SUPABASE_URL tidak valid. Pastikan menggunakan URL proyek Supabase (misalnya https://xxxxx.supabase.co).'
    );
  }

  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new SupabaseError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'SUPABASE_URL harus menggunakan protokol https:// atau http://.'
    );
  }

  if (!serviceRoleKey) {
    throw new SupabaseError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Konfigurasi SUPABASE_SERVICE_ROLE_KEY belum diatur. Tambahkan Service Role Key Supabase di Secrets Cloudflare Workers atau environment server.'
    );
  }

  return {
    baseUrl: parsedUrl.origin + parsedUrl.pathname.replace(/\/+$/, ''),
    serviceRoleKey,
  };
}

function defaultPortalData(): PortalDataStore {
  return {
    settings: null,
    mail_agenda: {},
    meeting_minutes: {},
    meeting_schedules: {},
    special_notes: {},
    cooperative_documents: {},
    attachments: {},
  };
}

function extractTableHint(text: string): string {
  const relationMatch = text.match(/relation ["']?(?:public\.)?([a-zA-Z0-9_]+)["']?/i);
  if (relationMatch?.[1]) return relationMatch[1];
  const cacheMatch = text.match(/table ["']?(?:public\.)?([a-zA-Z0-9_]+)["']?/i);
  if (cacheMatch?.[1]) return cacheMatch[1];
  return 'schema aplikasi';
}

interface SupabaseJsonError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
  error?: string;
}

function parseSupabaseError(
  status: number,
  rawText: string,
  contextLabel: string
): SupabaseError {
  let parsed: SupabaseJsonError | null = null;
  try {
    parsed = rawText ? (JSON.parse(rawText) as SupabaseJsonError) : null;
  } catch {
    parsed = null;
  }

  if (!parsed && rawText.trim().startsWith('<')) {
    return new SupabaseError(
      502,
      'SUPABASE_BAD_RESPONSE',
      `Server Supabase mengembalikan halaman HTML bukan JSON saat ${contextLabel} (HTTP ${status}). Periksa kembali SUPABASE_URL.`,
      `HTTP ${status}`
    );
  }

  const pgCode = String(parsed?.code || '');
  const rawMsg = String(parsed?.message || parsed?.error || rawText || `HTTP ${status}`).trim();
  const detailsText = [parsed?.details, parsed?.hint].filter(Boolean).join(' ').trim();
  const combined = `${rawMsg} ${detailsText}`.toLowerCase();

  if (
    status === 401 ||
    combined.includes('invalid api key') ||
    combined.includes('jwt') ||
    combined.includes('invalid signature')
  ) {
    return new SupabaseError(
      502,
      'SUPABASE_AUTH_ERROR',
      `Autentikasi ke Supabase ditolak saat ${contextLabel} (HTTP ${status}). Pastikan SUPABASE_SERVICE_ROLE_KEY valid dan merupakan service_role key.`,
      rawMsg
    );
  }

  if (
    pgCode === 'PGRST204' ||
    pgCode === '42703' ||
    (combined.includes('could not find the') && combined.includes('column')) ||
    (combined.includes('column') && combined.includes('does not exist'))
  ) {
    return new SupabaseError(
      503,
      'SUPABASE_SCHEMA_MISSING',
      'Kolom baru pada tabel cooperative_settings Supabase belum tersedia. Jalankan ulang isi file supabase/schema.sql di SQL Editor Supabase terlebih dahulu.',
      rawMsg
    );
  }

  if (
    pgCode === '42P01' ||
    pgCode === 'PGRST205' ||
    combined.includes('does not exist') ||
    combined.includes('could not find the table')
  ) {
    const tableHint = extractTableHint(`${rawMsg} ${contextLabel}`);
    return new SupabaseError(
      503,
      'SUPABASE_SCHEMA_MISSING',
      `Tabel Supabase "${tableHint}" belum dibuat atau belum terdeteksi di schema cache. Jalankan isi file supabase/schema.sql di SQL Editor Supabase terlebih dahulu.`,
      rawMsg
    );
  }

  if (
    pgCode === '42501' ||
    status === 403 ||
    combined.includes('permission denied')
  ) {
    return new SupabaseError(
      503,
      'SUPABASE_PERMISSION_ERROR',
      `Izin akses Supabase untuk service_role ditolak saat ${contextLabel}. Pastikan perintah GRANT ... TO service_role dari supabase/schema.sql telah dijalankan.`,
      rawMsg
    );
  }

  return new SupabaseError(
    status >= 500 ? 502 : status,
    'SUPABASE_QUERY_ERROR',
    `Gagal memproses permintaan Supabase saat ${contextLabel} (${pgCode || `HTTP ${status}`}): ${rawMsg}`,
    detailsText || undefined
  );
}

export function createSupabaseStore(env: BackendEnv): DataStoreAdapter {
  const { baseUrl, serviceRoleKey } = resolveSupabaseConfig(env);
  let bucketVerified = false;

  async function supabaseFetch(
    relativePath: string,
    init: RequestInit,
    contextLabel: string
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    const headers = new Headers(init.headers);
    headers.set('apikey', serviceRoleKey);
    headers.set('Authorization', `Bearer ${serviceRoleKey}`);
    headers.set('User-Agent', SUPABASE_SERVER_USER_AGENT);

    try {
      const res = await fetch(`${baseUrl}${relativePath}`, {
        ...init,
        headers,
        signal: controller.signal,
      });
      return res;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new SupabaseError(
          504,
          'SUPABASE_CONNECTION_ERROR',
          `Koneksi ke Supabase timeout saat ${contextLabel}. Periksa apakah proyek Supabase aktif dan dapat dihubungi.`
        );
      }
      const msg = err instanceof Error ? err.message : 'Koneksi gagal';
      throw new SupabaseError(
        502,
        'SUPABASE_CONNECTION_ERROR',
        `Gagal terhubung ke Supabase saat ${contextLabel}: ${msg}. Periksa SUPABASE_URL dan konektivitas jaringan.`
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async function restJson<T>(
    tableAndQuery: string,
    init: RequestInit,
    contextLabel: string
  ): Promise<T> {
    const headers = new Headers(init.headers);
    if (!headers.has('Accept')) {
      headers.set('Accept', 'application/json');
    }
    const res = await supabaseFetch(`/rest/v1/${tableAndQuery}`, { ...init, headers }, contextLabel);
    const text = await res.text();
    if (!res.ok) {
      throw parseSupabaseError(res.status, text, contextLabel);
    }
    if (!text) return undefined as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new SupabaseError(
        502,
        'SUPABASE_BAD_RESPONSE',
        `Respons JSON Supabase tidak valid saat ${contextLabel}. Pastikan SUPABASE_URL mengarah ke Project URL Supabase.`,
        text.slice(0, 200)
      );
    }
  }

  async function ensureStorageBucket(): Promise<void> {
    if (bucketVerified) return;
    const getRes = await supabaseFetch(
      `/storage/v1/bucket/${STORAGE_BUCKET}`,
      { method: 'GET' },
      'memeriksa bucket Storage'
    );
    if (getRes.ok) {
      bucketVerified = true;
      return;
    }

    const createRes = await supabaseFetch(
      '/storage/v1/bucket',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: STORAGE_BUCKET,
          name: STORAGE_BUCKET,
          public: false,
        }),
      },
      'membuat bucket Storage'
    );

    if (createRes.ok || createRes.status === 409) {
      bucketVerified = true;
      return;
    }

    const rawErr = await createRes.text().catch(() => '');
    throw new SupabaseError(
      502,
      'SUPABASE_STORAGE_ERROR',
      `Bucket Supabase Storage "${STORAGE_BUCKET}" tidak tersedia dan gagal dibuat otomatis (HTTP ${createRes.status}).`,
      rawErr.slice(0, 300)
    );
  }

  return {
    kind: 'supabase',

    async checkHealth(): Promise<HealthDiagnostics> {
      try {
        await Promise.all(
          REQUIRED_TABLES.map((table) =>
            restJson<unknown[]>(
              `${table}?select=*&limit=1`,
              { method: 'GET' },
              `memeriksa tabel ${table}`
            )
          )
        );
        return {
          ok: true,
          backend: 'supabase',
          supabase: {
            configured: true,
            connected: true,
            tablesReady: true,
          },
        };
      } catch (err) {
        if (err instanceof SupabaseError) {
          const connected =
            err.code !== 'SUPABASE_CONNECTION_ERROR' &&
            err.code !== 'SUPABASE_BAD_RESPONSE' &&
            err.code !== 'SUPABASE_AUTH_ERROR';
          return {
            ok: false,
            backend: 'supabase',
            supabase: {
              configured: err.code !== 'SUPABASE_NOT_CONFIGURED',
              connected,
              tablesReady: false,
              code: err.code,
              error: err.message,
            },
          };
        }
        return {
          ok: false,
          backend: 'supabase',
          supabase: {
            configured: true,
            connected: false,
            tablesReady: false,
            code: 'SUPABASE_CONNECTION_ERROR',
            error: err instanceof Error ? err.message : 'Gagal terhubung ke Supabase.',
          },
        };
      }
    },

    async getCredential(roleKey: 'portal' | 'admin'): Promise<StoredCredentialRecord | null> {
      const rows = await restJson<
        {
          role_key: string;
          user_id: string;
          password_hash: string;
          salt: string;
          cred_version: number;
          updated_at: string;
          updated_by: string;
        }[]
      >(
        `app_credentials?select=role_key,user_id,password_hash,salt,cred_version,updated_at,updated_by&role_key=eq.${roleKey}&limit=1`,
        { method: 'GET' },
        `membaca kredensial ${roleKey}`
      );
      const row = rows?.[0];
      if (!row || !row.password_hash || !row.salt) return null;
      return {
        userId: row.user_id,
        passwordHash: row.password_hash,
        salt: row.salt,
        credVersion: Number(row.cred_version) || 1,
        updatedAt: row.updated_at || new Date().toISOString(),
        updatedBy: row.updated_by || 'system',
      };
    },

    async saveCredential(
      roleKey: 'portal' | 'admin',
      record: StoredCredentialRecord
    ): Promise<void> {
      await restJson(
        'app_credentials?on_conflict=role_key',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            role_key: roleKey,
            user_id: record.userId,
            password_hash: record.passwordHash,
            salt: record.salt,
            cred_version: record.credVersion,
            updated_at: record.updatedAt,
            updated_by: record.updatedBy,
          }),
        },
        `menyimpan kredensial ${roleKey}`
      );
    },

    async getPortalData(): Promise<PortalDataStore> {
      const [settingsRows, recordRows, attachmentRows] = await Promise.all([
        restJson<
          {
            id: string;
            name: string;
            legal_number: string | null;
            address: string;
            phone: string | null;
            email: string | null;
            ketua_name: string | null;
            ketua2_name: string | null;
            sekretaris_name: string | null;
            bendahara_name: string | null;
            anggota_pengurus_name: string | null;
            pengawas_name: string | null;
            anggota_pengawas1_name: string | null;
            anggota_pengawas2_name: string | null;
            owner_id: string;
            updated_at: string;
          }[]
        >(
          'cooperative_settings?select=*&order=updated_at.desc&limit=1',
          { method: 'GET' },
          'membaca profil koperasi'
        ),
        restJson<
          {
            collection_name: PortalCollectionName;
            id: string;
            data: Record<string, unknown>;
          }[]
        >(
          'cooperative_records?select=collection_name,id,data',
          { method: 'GET' },
          'membaca arsip data koperasi'
        ),
        restJson<
          {
            id: string;
            meeting_id: string;
            data: Record<string, unknown>;
          }[]
        >(
          'meeting_attachments?select=id,meeting_id,data',
          { method: 'GET' },
          'membaca lampiran rapat'
        ),
      ]);

      const store = defaultPortalData();

      const s = settingsRows?.[0];
      if (s) {
        store.settings = {
          id: s.id,
          name: s.name,
          legalNumber: s.legal_number || undefined,
          address: s.address,
          phone: s.phone || undefined,
          email: s.email || undefined,
          ketuaName: s.ketua_name || undefined,
          ketua2Name: s.ketua2_name || undefined,
          sekretarisName: s.sekretaris_name || undefined,
          bendaharaName: s.bendahara_name || undefined,
          anggotaPengurusName: s.anggota_pengurus_name || undefined,
          pengawasName: s.pengawas_name || undefined,
          anggotaPengawas1Name: s.anggota_pengawas1_name || undefined,
          anggotaPengawas2Name: s.anggota_pengawas2_name || undefined,
          ownerId: s.owner_id || '',
          updatedAt: s.updated_at,
        };
      }

      for (const row of recordRows || []) {
        if (row?.collection_name && row?.id && row?.data && row.collection_name in store) {
          store[row.collection_name][row.id] = {
            ...row.data,
            id: row.id,
          };
        }
      }

      for (const att of attachmentRows || []) {
        if (!att?.meeting_id || !att?.id || !att?.data) continue;
        if (!store.attachments[att.meeting_id]) {
          store.attachments[att.meeting_id] = {};
        }
        store.attachments[att.meeting_id][att.id] = {
          ...att.data,
          id: att.id,
          meetingId: att.meeting_id,
        };
      }

      return store;
    },

    async saveSettings(settings: Record<string, unknown>): Promise<Record<string, unknown>> {
      const updatedAt = new Date().toISOString();
      const id = String(settings.id || 'default_pacitan');
      await restJson(
        'cooperative_settings?on_conflict=id',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            id,
            name: String(settings.name || ''),
            legal_number: settings.legalNumber ? String(settings.legalNumber) : null,
            address: String(settings.address || ''),
            phone: settings.phone ? String(settings.phone) : null,
            email: settings.email ? String(settings.email) : null,
            ketua_name: settings.ketuaName ? String(settings.ketuaName) : null,
            ketua2_name: settings.ketua2Name ? String(settings.ketua2Name) : null,
            sekretaris_name: settings.sekretarisName ? String(settings.sekretarisName) : null,
            bendahara_name: settings.bendaharaName ? String(settings.bendaharaName) : null,
            anggota_pengurus_name: settings.anggotaPengurusName
              ? String(settings.anggotaPengurusName)
              : null,
            pengawas_name: settings.pengawasName ? String(settings.pengawasName) : null,
            anggota_pengawas1_name: settings.anggotaPengawas1Name
              ? String(settings.anggotaPengawas1Name)
              : null,
            anggota_pengawas2_name: settings.anggotaPengawas2Name
              ? String(settings.anggotaPengawas2Name)
              : null,
            owner_id: String(settings.ownerId || ''),
            updated_at: updatedAt,
          }),
        },
        'menyimpan profil koperasi'
      );

      return {
        ...settings,
        id,
        updatedAt,
      };
    },

    async upsertRecord(
      collection: PortalCollectionName,
      id: string,
      record: Record<string, unknown>
    ): Promise<Record<string, unknown>> {
      const nowIso = new Date().toISOString();
      const saved: Record<string, unknown> = {
        ...record,
        id,
        createdAt: record.createdAt || nowIso,
        updatedAt: nowIso,
      };
      await restJson(
        'cooperative_records?on_conflict=collection_name,id',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            collection_name: collection,
            id,
            data: saved,
            owner_id: String(saved.ownerId || ''),
            created_at: String(saved.createdAt),
            updated_at: nowIso,
          }),
        },
        `menyimpan data ${collection}`
      );
      return saved;
    },

    async deleteRecord(collection: PortalCollectionName, id: string): Promise<void> {
      await restJson(
        `cooperative_records?collection_name=eq.${encodeURIComponent(collection)}&id=eq.${encodeURIComponent(id)}`,
        {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' },
        },
        `menghapus data ${collection}`
      );
      if (collection === 'meeting_minutes') {
        await restJson(
          `meeting_attachments?meeting_id=eq.${encodeURIComponent(id)}`,
          {
            method: 'DELETE',
            headers: { Prefer: 'return=minimal' },
          },
          'menghapus lampiran notulen'
        );
      }
    },

    async upsertAttachment(
      meetingId: string,
      attId: string,
      record: Record<string, unknown>
    ): Promise<Record<string, unknown>> {
      const nowIso = new Date().toISOString();
      const saved: Record<string, unknown> = {
        ...record,
        id: attId,
        meetingId,
        createdAt: record.createdAt || nowIso,
      };
      await restJson(
        'meeting_attachments?on_conflict=id',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            id: attId,
            meeting_id: meetingId,
            data: saved,
            owner_id: String(saved.ownerId || ''),
            created_at: String(saved.createdAt),
          }),
        },
        'menyimpan lampiran rapat'
      );
      return saved;
    },

    async deleteAttachment(meetingId: string, attId: string): Promise<void> {
      await restJson(
        `meeting_attachments?meeting_id=eq.${encodeURIComponent(meetingId)}&id=eq.${encodeURIComponent(attId)}`,
        {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' },
        },
        'menghapus lampiran rapat'
      );
    },

    async seedRecords(payload: {
      mail_agenda?: Record<string, unknown>[];
      meeting_minutes?: Record<string, unknown>[];
      meeting_schedules?: Record<string, unknown>[];
    }): Promise<void> {
      const nowIso = new Date().toISOString();
      const rows: {
        collection_name: PortalCollectionName;
        id: string;
        data: Record<string, unknown>;
        owner_id: string;
        created_at: string;
        updated_at: string;
      }[] = [];

      const collect = (
        col: 'mail_agenda' | 'meeting_minutes' | 'meeting_schedules',
        items?: Record<string, unknown>[]
      ) => {
        if (!Array.isArray(items)) return;
        for (const item of items) {
          const id = String(item?.id || '');
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) continue;
          const record = {
            ...item,
            id,
            createdAt: item.createdAt || nowIso,
            updatedAt: nowIso,
          };
          rows.push({
            collection_name: col,
            id,
            data: record,
            owner_id: String(item.ownerId || ''),
            created_at: String(record.createdAt),
            updated_at: nowIso,
          });
        }
      };

      collect('mail_agenda', payload.mail_agenda);
      collect('meeting_minutes', payload.meeting_minutes);
      collect('meeting_schedules', payload.meeting_schedules);

      if (rows.length === 0) return;

      await restJson(
        'cooperative_records?on_conflict=collection_name,id',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify(rows),
        },
        'mengisi contoh data koperasi'
      );
    },

    async importPortalData(payload: Partial<PortalDataStore>): Promise<{
      settings: boolean;
      records: number;
      attachments: number;
    }> {
      const nowIso = new Date().toISOString();
      const normalizeIso = (val: unknown, fallback: string): string => {
        if (typeof val === 'string' && !Number.isNaN(Date.parse(val))) {
          return new Date(val).toISOString();
        }
        if (val && typeof val === 'object') {
          const ts = val as { seconds?: number; _seconds?: number };
          const sec = typeof ts.seconds === 'number' ? ts.seconds : ts._seconds;
          if (typeof sec === 'number' && Number.isFinite(sec)) {
            return new Date(sec * 1000).toISOString();
          }
        }
        return fallback;
      };

      let importedSettings = false;
      if (
        payload.settings &&
        typeof payload.settings === 'object' &&
        typeof payload.settings.name === 'string' &&
        payload.settings.name.trim()
      ) {
        const s = payload.settings;
        await restJson(
          'cooperative_settings?on_conflict=id',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify({
              id: String(s.id || 'default_pacitan'),
              name: String(s.name),
              legal_number: s.legalNumber ? String(s.legalNumber) : null,
              address: String(s.address || '-'),
              phone: s.phone ? String(s.phone) : null,
              email: s.email ? String(s.email) : null,
              ketua_name: s.ketuaName ? String(s.ketuaName) : null,
              ketua2_name: s.ketua2Name ? String(s.ketua2Name) : null,
              sekretaris_name: s.sekretarisName ? String(s.sekretarisName) : null,
              bendahara_name: s.bendaharaName ? String(s.bendaharaName) : null,
              anggota_pengurus_name: s.anggotaPengurusName
                ? String(s.anggotaPengurusName)
                : null,
              pengawas_name: s.pengawasName ? String(s.pengawasName) : null,
              anggota_pengawas1_name: s.anggotaPengawas1Name
                ? String(s.anggotaPengawas1Name)
                : null,
              anggota_pengawas2_name: s.anggotaPengawas2Name
                ? String(s.anggotaPengawas2Name)
                : null,
              owner_id: String(s.ownerId || ''),
              updated_at: normalizeIso(s.updatedAt, nowIso),
            }),
          },
          'mengimpor profil koperasi'
        );
        importedSettings = true;
      }

      const collections: PortalCollectionName[] = [
        'mail_agenda',
        'meeting_minutes',
        'meeting_schedules',
        'special_notes',
        'cooperative_documents',
      ];

      const recordRows: {
        collection_name: PortalCollectionName;
        id: string;
        data: Record<string, unknown>;
        owner_id: string;
        created_at: string;
        updated_at: string;
      }[] = [];

      for (const col of collections) {
        const rawGroup = (payload as Record<string, unknown>)[col];
        if (!rawGroup || typeof rawGroup !== 'object') continue;
        const entries: [string, Record<string, unknown>][] = Array.isArray(rawGroup)
          ? rawGroup
              .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
              .map((r) => [String(r.id || ''), r])
          : Object.entries(rawGroup as Record<string, Record<string, unknown>>);

        for (const [keyId, row] of entries) {
          if (!row || typeof row !== 'object') continue;
          const id = String(row.id || keyId || '').trim();
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) continue;
          const createdAt = normalizeIso(row.createdAt, nowIso);
          const updatedAt = normalizeIso(row.updatedAt, nowIso);
          const normalizedRow = {
            ...row,
            id,
            createdAt,
            updatedAt,
          };
          recordRows.push({
            collection_name: col,
            id,
            data: normalizedRow,
            owner_id: String(row.ownerId || ''),
            created_at: createdAt,
            updated_at: updatedAt,
          });
        }
      }

      for (let i = 0; i < recordRows.length; i += 100) {
        const chunk = recordRows.slice(i, i + 100);
        await restJson(
          'cooperative_records?on_conflict=collection_name,id',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify(chunk),
          },
          'mengimpor arsip data koperasi'
        );
      }

      const attachmentRows: {
        id: string;
        meeting_id: string;
        data: Record<string, unknown>;
        owner_id: string;
        created_at: string;
      }[] = [];

      if (payload.attachments && typeof payload.attachments === 'object') {
        for (const [meetingId, attMap] of Object.entries(payload.attachments)) {
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(meetingId)) continue;
          if (!attMap || typeof attMap !== 'object') continue;
          for (const [keyAttId, att] of Object.entries(attMap)) {
            if (!att || typeof att !== 'object') continue;
            const attId = String(att.id || keyAttId || '').trim();
            if (!/^[a-zA-Z0-9_-]{1,128}$/.test(attId)) continue;
            const createdAt = normalizeIso(att.createdAt, nowIso);
            attachmentRows.push({
              id: attId,
              meeting_id: meetingId,
              data: {
                ...att,
                id: attId,
                meetingId,
                createdAt,
              },
              owner_id: String(att.ownerId || ''),
              created_at: createdAt,
            });
          }
        }
      }

      for (let i = 0; i < attachmentRows.length; i += 100) {
        const chunk = attachmentRows.slice(i, i + 100);
        await restJson(
          'meeting_attachments?on_conflict=id',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Prefer: 'resolution=merge-duplicates,return=minimal',
            },
            body: JSON.stringify(chunk),
          },
          'mengimpor lampiran rapat'
        );
      }

      return {
        settings: importedSettings,
        records: recordRows.length,
        attachments: attachmentRows.length,
      };
    },

    async saveUploadChunk(
      uploadId: string,
      chunkIndex: number,
      dataBase64: string
    ): Promise<void> {
      await restJson(
        'upload_chunks?on_conflict=upload_id,chunk_index',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            upload_id: uploadId,
            chunk_index: chunkIndex,
            data_base64: dataBase64,
            created_at: new Date().toISOString(),
          }),
        },
        'menyimpan bagian unggahan'
      );
    },

    async assembleUploadChunks(uploadId: string, totalChunks: number): Promise<Uint8Array> {
      const rows = await restJson<
        { chunk_index: number; data_base64: string }[]
      >(
        `upload_chunks?select=chunk_index,data_base64&upload_id=eq.${encodeURIComponent(uploadId)}&order=chunk_index.asc`,
        { method: 'GET' },
        'menggabungkan bagian unggahan'
      );

      const byIndex = new Map<number, string>();
      for (const row of rows || []) {
        byIndex.set(Number(row.chunk_index), row.data_base64);
      }

      const buffers: Buffer[] = [];
      for (let i = 0; i < totalChunks; i++) {
        const b64 = byIndex.get(i);
        if (!b64) {
          throw new SupabaseError(
            400,
            'SUPABASE_QUERY_ERROR',
            `Bagian unggahan ke-${i + 1} tidak ditemukan. Silakan unggah ulang berkas.`
          );
        }
        buffers.push(Buffer.from(b64, 'base64'));
      }

      await restJson(
        `upload_chunks?upload_id=eq.${encodeURIComponent(uploadId)}`,
        {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' },
        },
        'membersihkan bagian unggahan'
      );

      return new Uint8Array(Buffer.concat(buffers));
    },

    async saveUploadedFile(file: UploadedFilePayload): Promise<void> {
      let storageBackend: 'storage' | 'inline' = 'storage';
      let contentBase64: string | null = null;

      try {
        await ensureStorageBucket();
        const uploadRes = await supabaseFetch(
          `/storage/v1/object/${STORAGE_BUCKET}/${encodeURIComponent(file.storedName)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': file.mimeType || 'application/octet-stream',
              'x-upsert': 'true',
            },
            body: file.bytes.slice().buffer,
          },
          'mengunggah berkas ke Supabase Storage'
        );

        if (!uploadRes.ok) {
          const errText = await uploadRes.text().catch(() => '');
          throw new SupabaseError(
            502,
            'SUPABASE_STORAGE_ERROR',
            `Gagal menyimpan berkas ke Supabase Storage (HTTP ${uploadRes.status}).`,
            errText.slice(0, 300)
          );
        }
      } catch (storageErr) {
        if (file.size <= 4 * 1024 * 1024) {
          storageBackend = 'inline';
          contentBase64 = Buffer.from(file.bytes).toString('base64');
        } else {
          throw storageErr;
        }
      }

      await restJson(
        'uploaded_files?on_conflict=stored_name',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify({
            stored_name: file.storedName,
            file_id: file.fileId,
            original_name: file.name,
            mime_type: file.mimeType,
            file_size: file.size,
            storage_backend: storageBackend,
            content_base64: contentBase64,
            created_at: new Date().toISOString(),
          }),
        },
        'mencatat metadata berkas unggahan'
      );
    },

    async readUploadedFile(
      storedName: string
    ): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
      const rows = await restJson<
        {
          stored_name: string;
          mime_type: string;
          storage_backend: 'storage' | 'inline';
          content_base64: string | null;
        }[]
      >(
        `uploaded_files?select=stored_name,mime_type,storage_backend,content_base64&stored_name=eq.${encodeURIComponent(storedName)}&limit=1`,
        { method: 'GET' },
        'membaca metadata berkas'
      );

      const meta = rows?.[0];
      if (meta?.storage_backend === 'inline' && meta.content_base64) {
        return {
          bytes: new Uint8Array(Buffer.from(meta.content_base64, 'base64')),
          mimeType: meta.mime_type || 'application/octet-stream',
        };
      }

      const objRes = await supabaseFetch(
        `/storage/v1/object/${STORAGE_BUCKET}/${encodeURIComponent(storedName)}`,
        { method: 'GET' },
        'mengunduh berkas dari Supabase Storage'
      );

      if (objRes.status === 404 || objRes.status === 400) {
        return null;
      }

      if (!objRes.ok) {
        const errText = await objRes.text().catch(() => '');
        throw new SupabaseError(
          502,
          'SUPABASE_STORAGE_ERROR',
          `Gagal mengambil berkas dari Supabase Storage (HTTP ${objRes.status}).`,
          errText.slice(0, 300)
        );
      }

      const buf = new Uint8Array(await objRes.arrayBuffer());
      return {
        bytes: buf,
        mimeType:
          meta?.mime_type ||
          objRes.headers.get('content-type') ||
          'application/octet-stream',
      };
    },

    async deleteUploadedFile(storedName: string): Promise<void> {
      await restJson(
        `uploaded_files?stored_name=eq.${encodeURIComponent(storedName)}`,
        {
          method: 'DELETE',
          headers: { Prefer: 'return=minimal' },
        },
        'menghapus metadata berkas'
      );

      const delRes = await supabaseFetch(
        `/storage/v1/object/${STORAGE_BUCKET}/${encodeURIComponent(storedName)}`,
        { method: 'DELETE' },
        'menghapus berkas dari Supabase Storage'
      );
      if (!delRes.ok && delRes.status !== 404 && delRes.status !== 400) {
        // ignore missing object cleanup failures
      }
    },
  };
}
