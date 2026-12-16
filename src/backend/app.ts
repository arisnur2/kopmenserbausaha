import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import {
  createSupabaseStore,
  hasSupabasePartialOrFullConfig,
  SupabaseError,
} from './supabase';
import {
  BackendEnv,
  DataStoreAdapter,
  PortalCollectionName,
  StoredCredentialRecord,
} from './types';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

let fallbackSessionSecret: string | null = null;
function getSessionSecret(env: BackendEnv): string {
  const fromEnv = (env.SESSION_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  if (!fallbackSessionSecret) {
    fallbackSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return fallbackSessionSecret;
}

const ALLOWED_PORTAL_COLLECTIONS = new Set<PortalCollectionName>([
  'mail_agenda',
  'meeting_minutes',
  'meeting_schedules',
  'special_notes',
  'cooperative_documents',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.heic',
  '.heif',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.odt',
  '.ods',
  '.odp',
  '.rtf',
  '.txt',
  '.csv',
  '.zip',
]);

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.rtf': 'application/rtf',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.zip': 'application/zip',
};

function getExtLower(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot <= 0) return '';
  return filename.slice(lastDot).toLowerCase();
}

function sanitizeFileName(rawName: string): string {
  const normalized = rawName.split('/').pop()?.split('\\').pop() || 'lampiran';
  const cleaned = normalized.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  return cleaned.slice(0, 120) || 'lampiran';
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function isSafeRecordId(id: string): boolean {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function readJsonBody<T>(request: Request, maxBytes: number): Promise<T> {
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
    throw new HttpError(413, 'Ukuran muatan permintaan melebihi batas server.');
  }
  if (!raw.trim()) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new HttpError(400, 'Format JSON permintaan tidak valid.');
  }
}

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPasswordHash(password: string, expectedHashHex: string, saltHex: string): boolean {
  if (!password || !expectedHashHex || !saltHex) return false;
  try {
    const derived = crypto.scryptSync(password, saltHex, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function validateUserIdInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 3 || trimmed.length > 64) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(trimmed)) return null;
  return trimmed;
}

function validatePasswordInput(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.length < 6 || raw.length > 128) return null;
  return raw;
}

function getEnvPortalCreds(env: BackendEnv): { userId: string; password: string } | null {
  const envPass = (env.PORTAL_LOGIN_PASSWORD || '').trim();
  if (!envPass) return null;
  const envUser = (env.PORTAL_LOGIN_USER_ID || 'kopmenserbausaha').trim();
  return { userId: envUser, password: envPass };
}

function getEnvAdminPassword(env: BackendEnv): string | null {
  const envPass = (env.ADMIN_PASSWORD || '').trim();
  return envPass ? envPass : null;
}

interface AuthTokenPayload {
  sub: string;
  role: 'portal' | 'admin';
  ver: number;
  iat: number;
  exp: number;
}

function issueSessionToken(
  env: BackendEnv,
  sub: string,
  role: 'portal' | 'admin',
  credVersion: number
): string {
  const now = Date.now();
  const payload: AuthTokenPayload = {
    sub,
    role,
    ver: credVersion,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret(env))
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sig}`;
}

async function getEffectivePortalState(
  env: BackendEnv,
  store: DataStoreAdapter
): Promise<{
  needsBootstrap: boolean;
  envManaged: boolean;
  credVersion: number;
  userId: string;
  stored: StoredCredentialRecord | null;
}> {
  const envCreds = getEnvPortalCreds(env);
  if (envCreds) {
    return {
      needsBootstrap: false,
      envManaged: true,
      credVersion: 0,
      userId: envCreds.userId,
      stored: null,
    };
  }
  const stored = await store.getCredential('portal');
  if (stored) {
    return {
      needsBootstrap: false,
      envManaged: false,
      credVersion: stored.credVersion,
      userId: stored.userId,
      stored,
    };
  }
  return {
    needsBootstrap: true,
    envManaged: false,
    credVersion: 0,
    userId: '',
    stored: null,
  };
}

async function getEffectiveAdminState(
  env: BackendEnv,
  store: DataStoreAdapter
): Promise<{
  needsBootstrap: boolean;
  envManaged: boolean;
  credVersion: number;
  stored: StoredCredentialRecord | null;
}> {
  const envPass = getEnvAdminPassword(env);
  if (envPass) {
    return {
      needsBootstrap: false,
      envManaged: true,
      credVersion: 0,
      stored: null,
    };
  }
  const stored = await store.getCredential('admin');
  if (stored) {
    return {
      needsBootstrap: false,
      envManaged: false,
      credVersion: stored.credVersion,
      stored,
    };
  }
  return {
    needsBootstrap: true,
    envManaged: false,
    credVersion: 0,
    stored: null,
  };
}

async function verifySessionToken(
  token: string,
  env: BackendEnv,
  store: DataStoreAdapter
): Promise<AuthTokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret(env))
    .update(payloadB64)
    .digest('base64url');
  if (!timingSafeTextEqual(sigB64, expectedSig)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as AuthTokenPayload;

    if (
      (payload.role !== 'portal' && payload.role !== 'admin') ||
      typeof payload.sub !== 'string' ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Date.now()
    ) {
      return null;
    }

    if (payload.role === 'portal') {
      const state = await getEffectivePortalState(env, store);
      if (state.needsBootstrap || payload.ver !== state.credVersion || payload.sub !== state.userId) {
        return null;
      }
      return payload;
    }

    const adminState = await getEffectiveAdminState(env, store);
    if (
      adminState.needsBootstrap ||
      payload.ver !== adminState.credVersion ||
      payload.sub !== 'admin'
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

interface AuthenticatedCaller {
  role: 'portal' | 'admin';
  id: string;
  isAdmin: boolean;
}

async function authenticateRequest(
  request: Request,
  env: BackendEnv,
  store: DataStoreAdapter
): Promise<AuthenticatedCaller | null> {
  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;

  const payload = await verifySessionToken(token, env, store);
  if (!payload) return null;

  return {
    role: payload.role,
    id: payload.sub,
    isAdmin: payload.role === 'admin',
  };
}

// Per-IP sliding window rate limiter
const loginAttemptsByIp = new Map<string, number[]>();
function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip');
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return 'unknown';
}
function isLoginRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const attempts = (loginAttemptsByIp.get(ip) || []).filter((ts) => now - ts < windowMs);
  loginAttemptsByIp.set(ip, attempts);
  return attempts.length >= 10;
}
function recordFailedLoginAttempt(ip: string): void {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const attempts = (loginAttemptsByIp.get(ip) || []).filter((ts) => now - ts < windowMs);
  attempts.push(now);
  loginAttemptsByIp.set(ip, attempts);
}
function clearLoginAttempts(ip: string): void {
  loginAttemptsByIp.delete(ip);
}

function resolveDataStore(
  env: BackendEnv,
  localStoreFactory?: () => DataStoreAdapter
): DataStoreAdapter {
  if (hasSupabasePartialOrFullConfig(env) || !localStoreFactory) {
    return createSupabaseStore(env);
  }
  return localStoreFactory();
}

export async function handleApiRequest(
  request: Request,
  env: BackendEnv,
  options?: { localStoreFactory?: () => DataStoreAdapter }
): Promise<Response> {
  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method.toUpperCase();

  try {
    const store = resolveDataStore(env, options?.localStoreFactory);

    // Health & Supabase Connectivity Diagnostics
    if (method === 'GET' && pathname === '/api/health') {
      const diag = await store.checkHealth();
      return jsonResponse(diag, diag.ok ? 200 : 503);
    }

    // --- Portal Credential Status & Auth ---
    if (method === 'GET' && pathname === '/api/auth/portal-status') {
      const state = await getEffectivePortalState(env, store);
      return jsonResponse({
        needsBootstrap: state.needsBootstrap,
        envManaged: state.envManaged,
      });
    }

    if (method === 'POST' && pathname === '/api/auth/portal-bootstrap') {
      const state = await getEffectivePortalState(env, store);
      if (!state.needsBootstrap) {
        return jsonResponse(
          { error: 'Akun login koperasi sudah aktif. Silakan masuk dengan User ID & Password.' },
          409
        );
      }

      const body = await readJsonBody<{ userId?: unknown; password?: unknown }>(request, 16 * 1024);
      const userId = validateUserIdInput(body.userId);
      const password = validatePasswordInput(body.password);

      if (!userId) {
        return jsonResponse(
          {
            error:
              'User ID harus 3–64 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
          },
          400
        );
      }
      if (!password) {
        return jsonResponse(
          { error: 'Password minimal 6 karakter dan maksimal 128 karakter.' },
          400
        );
      }

      const { hash, salt } = hashPassword(password);
      const credVersion = 1;
      await store.saveCredential('portal', {
        userId,
        passwordHash: hash,
        salt,
        credVersion,
        updatedAt: new Date().toISOString(),
        updatedBy: 'initial_setup',
      });

      const token = issueSessionToken(env, userId, 'portal', credVersion);
      return jsonResponse({ token, userId, role: 'portal' }, 201);
    }

    if (method === 'POST' && pathname === '/api/auth/portal-login') {
      const ip = getClientIp(request);
      if (isLoginRateLimited(ip)) {
        return jsonResponse(
          { error: 'Terlalu banyak percobaan masuk gagal. Tunggu 5 menit sebelum mencoba lagi.' },
          429
        );
      }

      const body = await readJsonBody<{ userId?: unknown; password?: unknown }>(request, 16 * 1024);
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      const password = typeof body.password === 'string' ? body.password : '';

      if (!userId || !password) {
        return jsonResponse({ error: 'User ID dan Password wajib diisi.' }, 400);
      }

      const envCreds = getEnvPortalCreds(env);
      if (envCreds) {
        const userOk = timingSafeTextEqual(userId, envCreds.userId);
        const passOk = timingSafeTextEqual(password, envCreds.password);
        if (!userOk || !passOk) {
          recordFailedLoginAttempt(ip);
          return jsonResponse({ error: 'User ID atau Password salah.' }, 401);
        }
        clearLoginAttempts(ip);
        const token = issueSessionToken(env, envCreds.userId, 'portal', 0);
        return jsonResponse({ token, userId: envCreds.userId, role: 'portal' });
      }

      const stored = await store.getCredential('portal');
      if (!stored) {
        return jsonResponse(
          {
            error:
              'Akun login koperasi belum diaktifkan. Silakan lakukan aktivasi awal atau login Admin.',
          },
          409
        );
      }

      const userOk = timingSafeTextEqual(userId, stored.userId);
      const passOk = verifyPasswordHash(password, stored.passwordHash, stored.salt);
      if (!userOk || !passOk) {
        recordFailedLoginAttempt(ip);
        return jsonResponse({ error: 'User ID atau Password salah.' }, 401);
      }

      clearLoginAttempts(ip);
      const token = issueSessionToken(env, stored.userId, 'portal', stored.credVersion);
      return jsonResponse({ token, userId: stored.userId, role: 'portal' });
    }

    // --- Standalone Admin Auth ---
    if (method === 'GET' && pathname === '/api/auth/admin-status') {
      const state = await getEffectiveAdminState(env, store);
      return jsonResponse({
        needsBootstrap: state.needsBootstrap,
        envManaged: state.envManaged,
      });
    }

    if (method === 'POST' && pathname === '/api/auth/admin-bootstrap') {
      const state = await getEffectiveAdminState(env, store);
      if (!state.needsBootstrap) {
        return jsonResponse(
          {
            error: 'Password Admin sudah diaktifkan. Silakan masuk menggunakan Password Admin.',
          },
          409
        );
      }

      const body = await readJsonBody<{ password?: unknown }>(request, 16 * 1024);
      const password = validatePasswordInput(body.password);
      if (!password) {
        return jsonResponse(
          { error: 'Password Admin minimal 6 karakter dan maksimal 128 karakter.' },
          400
        );
      }

      const { hash, salt } = hashPassword(password);
      const credVersion = 1;
      await store.saveCredential('admin', {
        userId: 'admin',
        passwordHash: hash,
        salt,
        credVersion,
        updatedAt: new Date().toISOString(),
        updatedBy: 'admin_initial_setup',
      });

      const token = issueSessionToken(env, 'admin', 'admin', credVersion);
      return jsonResponse({ token, userId: 'admin', role: 'admin' }, 201);
    }

    if (method === 'POST' && pathname === '/api/auth/admin-login') {
      const ip = getClientIp(request);
      if (isLoginRateLimited(ip)) {
        return jsonResponse(
          { error: 'Terlalu banyak percobaan masuk gagal. Tunggu 5 menit sebelum mencoba lagi.' },
          429
        );
      }

      const body = await readJsonBody<{ password?: unknown }>(request, 16 * 1024);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!password) {
        return jsonResponse({ error: 'Password Admin wajib diisi.' }, 400);
      }

      const envPass = getEnvAdminPassword(env);
      if (envPass) {
        if (!timingSafeTextEqual(password, envPass)) {
          recordFailedLoginAttempt(ip);
          return jsonResponse({ error: 'Password Admin salah.' }, 401);
        }
        clearLoginAttempts(ip);
        const token = issueSessionToken(env, 'admin', 'admin', 0);
        return jsonResponse({ token, userId: 'admin', role: 'admin' });
      }

      const stored = await store.getCredential('admin');
      if (!stored) {
        return jsonResponse(
          {
            error:
              'Password Admin belum diaktifkan. Silakan tetapkan Password Admin awal terlebih dahulu.',
          },
          409
        );
      }

      if (!verifyPasswordHash(password, stored.passwordHash, stored.salt)) {
        recordFailedLoginAttempt(ip);
        return jsonResponse({ error: 'Password Admin salah.' }, 401);
      }

      clearLoginAttempts(ip);
      const token = issueSessionToken(env, 'admin', 'admin', stored.credVersion);
      return jsonResponse({ token, userId: 'admin', role: 'admin' });
    }

    // --- Admin-only Credential Management ---
    if (method === 'GET' && pathname === '/api/auth/portal-credentials') {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) return jsonResponse({ error: 'Otorisasi Admin diperlukan.' }, 401);
      if (!caller.isAdmin) {
        return jsonResponse(
          { error: 'Hanya akun Admin Koperasi yang berhak melakukan perubahan ini.' },
          403
        );
      }

      const portalState = await getEffectivePortalState(env, store);
      const adminState = await getEffectiveAdminState(env, store);
      return jsonResponse({
        configured: !portalState.needsBootstrap,
        envManaged: portalState.envManaged,
        userId: portalState.userId || '',
        updatedAt: portalState.stored?.updatedAt || null,
        updatedBy: portalState.stored?.updatedBy || null,
        adminEnvManaged: adminState.envManaged,
        adminUpdatedAt: adminState.stored?.updatedAt || null,
      });
    }

    if (method === 'PUT' && pathname === '/api/auth/portal-credentials') {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) return jsonResponse({ error: 'Otorisasi Admin diperlukan.' }, 401);
      if (!caller.isAdmin) {
        return jsonResponse(
          { error: 'Hanya akun Admin Koperasi yang berhak melakukan perubahan ini.' },
          403
        );
      }

      if (getEnvPortalCreds(env)) {
        return jsonResponse(
          {
            error:
              'Kredensial saat ini dikunci oleh environment variable server (PORTAL_LOGIN_PASSWORD). Kosongkan variable tersebut jika ingin mengelola langsung dari dashboard Admin.',
          },
          409
        );
      }

      const body = await readJsonBody<{ userId?: unknown; password?: unknown }>(request, 16 * 1024);
      const userId = validateUserIdInput(body.userId);
      const password = validatePasswordInput(body.password);

      if (!userId) {
        return jsonResponse(
          {
            error:
              'User ID harus 3–64 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
          },
          400
        );
      }
      if (!password) {
        return jsonResponse(
          { error: 'Password baru minimal 6 karakter dan maksimal 128 karakter.' },
          400
        );
      }

      const prev = await store.getCredential('portal');
      const nextVersion = (prev?.credVersion || 0) + 1;
      const { hash, salt } = hashPassword(password);
      const updatedAt = new Date().toISOString();

      await store.saveCredential('portal', {
        userId,
        passwordHash: hash,
        salt,
        credVersion: nextVersion,
        updatedAt,
        updatedBy: 'admin_koperasi',
      });

      return jsonResponse({ userId, updatedAt, updatedBy: 'admin_koperasi' });
    }

    if (method === 'PUT' && pathname === '/api/auth/admin-password') {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) return jsonResponse({ error: 'Otorisasi Admin diperlukan.' }, 401);
      if (!caller.isAdmin) {
        return jsonResponse(
          { error: 'Hanya akun Admin Koperasi yang berhak melakukan perubahan ini.' },
          403
        );
      }

      if (getEnvAdminPassword(env)) {
        return jsonResponse(
          {
            error:
              'Password Admin dikelola oleh environment variable server (ADMIN_PASSWORD). Kosongkan variable tersebut jika ingin mengubah dari menu Admin.',
          },
          409
        );
      }

      const body = await readJsonBody<{ currentPassword?: unknown; newPassword?: unknown }>(
        request,
        16 * 1024
      );
      const currentPassword =
        typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = validatePasswordInput(body.newPassword);

      if (!currentPassword) {
        return jsonResponse({ error: 'Password Admin saat ini wajib diisi.' }, 400);
      }
      if (!newPassword) {
        return jsonResponse(
          { error: 'Password Admin baru minimal 6 karakter dan maksimal 128 karakter.' },
          400
        );
      }

      const prev = await store.getCredential('admin');
      if (!prev || !verifyPasswordHash(currentPassword, prev.passwordHash, prev.salt)) {
        return jsonResponse({ error: 'Password Admin saat ini salah.' }, 401);
      }

      const nextVersion = (prev.credVersion || 0) + 1;
      const { hash, salt } = hashPassword(newPassword);
      const updatedAt = new Date().toISOString();

      await store.saveCredential('admin', {
        userId: 'admin',
        passwordHash: hash,
        salt,
        credVersion: nextVersion,
        updatedAt,
        updatedBy: 'admin_koperasi',
      });

      const token = issueSessionToken(env, 'admin', 'admin', nextVersion);
      return jsonResponse({ token, userId: 'admin', role: 'admin', updatedAt });
    }

    // --- Portal Cooperative Data Routes ---
    if (method === 'GET' && pathname === '/api/portal/data') {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) {
        return jsonResponse(
          { error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' },
          401
        );
      }
      const data = await store.getPortalData();
      return jsonResponse(data);
    }

    if (method === 'PUT' && pathname === '/api/portal/settings') {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) {
        return jsonResponse(
          { error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' },
          401
        );
      }
      const payload = await readJsonBody<Record<string, unknown>>(request, 128 * 1024);
      if (!payload || typeof payload !== 'object' || typeof payload.name !== 'string') {
        return jsonResponse({ error: 'Data profil koperasi tidak valid.' }, 400);
      }
      const saved = await store.saveSettings(payload);
      return jsonResponse(saved);
    }

    const itemsMatch = pathname.match(/^\/api\/portal\/items\/([a-zA-Z0-9_-]+)(?:\/([a-zA-Z0-9_-]+))?$/);
    if (itemsMatch) {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) {
        return jsonResponse(
          { error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' },
          401
        );
      }
      const col = itemsMatch[1] as PortalCollectionName;
      const idParam = itemsMatch[2];

      if (method === 'POST' && !idParam) {
        if (!ALLOWED_PORTAL_COLLECTIONS.has(col)) {
          return jsonResponse({ error: 'Koleksi tidak valid.' }, 400);
        }
        const item = await readJsonBody<Record<string, unknown>>(request, 512 * 1024);
        const id = String(item?.id || '');
        if (!item || typeof item !== 'object' || !isSafeRecordId(id)) {
          return jsonResponse({ error: 'ID data tidak valid.' }, 400);
        }
        const saved = await store.upsertRecord(col, id, item);
        return jsonResponse(saved, 201);
      }

      if (method === 'DELETE' && idParam) {
        if (!ALLOWED_PORTAL_COLLECTIONS.has(col) || !isSafeRecordId(idParam)) {
          return jsonResponse({ error: 'Parameter hapus tidak valid.' }, 400);
        }
        await store.deleteRecord(col, idParam);
        return jsonResponse({ deleted: true });
      }
    }

    const attMatch = pathname.match(
      /^\/api\/portal\/attachments\/([a-zA-Z0-9_-]+)(?:\/([a-zA-Z0-9_-]+))?$/
    );
    if (attMatch) {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) {
        return jsonResponse(
          { error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' },
          401
        );
      }
      const meetingId = attMatch[1];
      const attIdParam = attMatch[2];

      if (method === 'POST' && !attIdParam) {
        const item = await readJsonBody<Record<string, unknown>>(request, 128 * 1024);
        const attId = String(item?.id || '');
        if (!isSafeRecordId(meetingId) || !isSafeRecordId(attId)) {
          return jsonResponse({ error: 'ID lampiran rapat tidak valid.' }, 400);
        }
        const saved = await store.upsertAttachment(meetingId, attId, item);
        return jsonResponse(saved, 201);
      }

      if (method === 'DELETE' && attIdParam) {
        if (!isSafeRecordId(meetingId) || !isSafeRecordId(attIdParam)) {
          return jsonResponse({ error: 'ID lampiran tidak valid.' }, 400);
        }
        await store.deleteAttachment(meetingId, attIdParam);
        return jsonResponse({ deleted: true });
      }
    }

    if (method === 'POST' && pathname === '/api/portal/seed') {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) {
        return jsonResponse(
          { error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' },
          401
        );
      }
      const body = await readJsonBody<{
        mail_agenda?: Record<string, unknown>[];
        meeting_minutes?: Record<string, unknown>[];
        meeting_schedules?: Record<string, unknown>[];
      }>(request, 2 * 1024 * 1024);
      await store.seedRecords(body || {});
      return jsonResponse({ seeded: true });
    }

    if (method === 'POST' && pathname === '/api/portal/import') {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) {
        return jsonResponse({ error: 'Otorisasi Admin diperlukan.' }, 401);
      }
      if (!caller.isAdmin) {
        return jsonResponse(
          { error: 'Hanya akun Admin Koperasi yang berhak mengimpor cadangan data.' },
          403
        );
      }
      const body = await readJsonBody<Record<string, unknown>>(request, 15 * 1024 * 1024);
      if (!body || typeof body !== 'object') {
        return jsonResponse({ error: 'Format file cadangan JSON tidak valid.' }, 400);
      }
      const result = await store.importPortalData(body);
      return jsonResponse({ ok: true, imported: result });
    }

    // --- File Uploads (Chunked JSON & Raw Binary) ---
    if (method === 'POST' && pathname === '/api/uploads/json') {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) {
        return jsonResponse(
          { error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' },
          401
        );
      }

      const body = await readJsonBody<{
        name?: string;
        mimeType?: string;
        uploadId?: string;
        chunkIndex?: number;
        totalChunks?: number;
        dataBase64?: string;
      }>(request, 4 * 1024 * 1024);

      const originalName = String(body.name || 'lampiran').trim();
      const ext = getExtLower(originalName);

      if (!ALLOWED_EXTENSIONS.has(ext)) {
        return jsonResponse(
          {
            error: `Format berkas (${ext || 'tanpa ekstensi'}) tidak didukung. Gunakan JPG, PNG, WebP, PDF, Word, Excel, PPT, ODT, RTF, TXT, CSV, atau ZIP.`,
          },
          400
        );
      }

      if (typeof body.dataBase64 !== 'string' || !body.dataBase64.length) {
        return jsonResponse({ error: 'Isi berkas kosong atau tidak terbaca.' }, 400);
      }

      const chunkBuf = new Uint8Array(Buffer.from(body.dataBase64, 'base64'));
      const idx = Number(body.chunkIndex ?? 0);
      const total = Math.max(1, Number(body.totalChunks ?? 1));
      const safeUploadId = String(body.uploadId || crypto.randomUUID()).replace(
        /[^a-zA-Z0-9_-]/g,
        ''
      );
      if (!safeUploadId) {
        return jsonResponse({ error: 'ID unggahan tidak valid.' }, 400);
      }

      let fullBytes: Uint8Array;
      if (total > 1) {
        await store.saveUploadChunk(safeUploadId, idx, body.dataBase64);
        if (idx < total - 1) {
          return jsonResponse({ received: idx, total }, 202);
        }
        fullBytes = await store.assembleUploadChunks(safeUploadId, total);
      } else {
        fullBytes = chunkBuf;
      }

      if (fullBytes.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse({ error: 'Ukuran berkas melebihi batas maksimal 25 MB.' }, 400);
      }

      const safeOriginal = sanitizeFileName(originalName);
      const fileId = crypto.randomUUID();
      const storedName = `${fileId}_${safeOriginal}`;
      const resolvedMime =
        String(body.mimeType || '') || MIME_BY_EXT[ext] || 'application/octet-stream';

      await store.saveUploadedFile({
        fileId,
        storedName,
        name: originalName,
        mimeType: resolvedMime,
        size: fullBytes.byteLength,
        bytes: fullBytes,
      });

      return jsonResponse(
        {
          fileId,
          storedName,
          name: originalName,
          mimeType: resolvedMime,
          size: fullBytes.byteLength,
          url: `/api/uploads/${storedName}`,
        },
        201
      );
    }

    if (method === 'POST' && pathname === '/api/uploads') {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) {
        return jsonResponse(
          { error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' },
          401
        );
      }

      const rawNameParam =
        url.searchParams.get('name') ||
        String(request.headers.get('x-file-name') || 'lampiran');
      const originalName = safeDecode(rawNameParam);
      const ext = getExtLower(originalName);

      if (!ALLOWED_EXTENSIONS.has(ext)) {
        return jsonResponse(
          {
            error: `Format berkas (${ext || 'tanpa ekstensi'}) tidak didukung. Gunakan JPG, PNG, WebP, PDF, Word, Excel, PPT, ODT, RTF, TXT, CSV, atau ZIP.`,
          },
          400
        );
      }

      const bytes = new Uint8Array(await request.arrayBuffer());
      if (!bytes.byteLength) {
        return jsonResponse({ error: 'Berkas kosong atau tidak terbaca.' }, 400);
      }
      if (bytes.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse({ error: 'Ukuran berkas melebihi batas maksimal 25 MB.' }, 400);
      }

      const safeOriginal = sanitizeFileName(originalName);
      const fileId = crypto.randomUUID();
      const storedName = `${fileId}_${safeOriginal}`;
      const mimeType =
        url.searchParams.get('mime') ||
        String(request.headers.get('x-mime-type') || '') ||
        MIME_BY_EXT[ext] ||
        'application/octet-stream';

      await store.saveUploadedFile({
        fileId,
        storedName,
        name: originalName,
        mimeType,
        size: bytes.byteLength,
        bytes,
      });

      return jsonResponse(
        {
          fileId,
          storedName,
          name: originalName,
          mimeType,
          size: bytes.byteLength,
          url: `/api/uploads/${storedName}`,
        },
        201
      );
    }

    // --- File Preview, Download & Delete ---
    const previewMatch = pathname.match(/^\/api\/uploads\/([a-zA-Z0-9._-]+)\/preview$/);
    if (method === 'GET' && previewMatch) {
      const caller = await authenticateRequest(request, env, store);
      if (!caller) {
        return jsonResponse(
          { error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' },
          401
        );
      }

      const filename = previewMatch[1];
      const file = await store.readUploadedFile(filename);
      if (!file) {
        return jsonResponse({ error: 'Berkas tidak ditemukan.' }, 404);
      }

      const ext = getExtLower(filename);
      try {
        if (ext === '.docx') {
          const result = await mammoth.extractRawText({ buffer: Buffer.from(file.bytes) });
          return jsonResponse({
            kind: 'text',
            content: (result.value || '').trim() || '(Dokumen kosong)',
          });
        }

        if (ext === '.xlsx' || ext === '.xls' || ext === '.ods' || ext === '.csv') {
          const workbook = XLSX.read(file.bytes, { type: 'array', raw: false });
          const sheets = workbook.SheetNames.slice(0, 15).map((name) => {
            const sheet = workbook.Sheets[name];
            const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
              header: 1,
              defval: '',
              blankrows: false,
            });
            const rows = rawRows.slice(0, 500).map((row) =>
              (Array.isArray(row) ? row : []).slice(0, 40).map((cell) =>
                cell === null || cell === undefined ? '' : String(cell)
              )
            );
            return {
              name,
              rows,
              truncated: rawRows.length > 500,
            };
          });
          return jsonResponse({ kind: 'sheets', sheets });
        }

        if (ext === '.txt') {
          const raw = new TextDecoder('utf-8').decode(file.bytes);
          return jsonResponse({ kind: 'text', content: raw.slice(0, 300000) });
        }

        if (ext === '.rtf') {
          const raw = new TextDecoder('utf-8').decode(file.bytes);
          const cleaned = raw
            .replace(/\\par[d]?/g, '\n')
            .replace(/\\'[0-9a-fA-F]{2}/g, ' ')
            .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
            .replace(/[{}]/g, '')
            .trim();
          return jsonResponse({
            kind: 'text',
            content: cleaned.slice(0, 300000) || '(Dokumen RTF)',
          });
        }

        return jsonResponse({ kind: 'unsupported', ext });
      } catch (err) {
        console.error('Preview parse error:', err);
        return jsonResponse({ error: 'Gagal membaca isi dokumen untuk pratinjau.' }, 500);
      }
    }

    const fileMatch = pathname.match(/^\/api\/uploads\/([a-zA-Z0-9._-]+)$/);
    if (fileMatch) {
      const filename = fileMatch[1];

      if (method === 'GET') {
        const file = await store.readUploadedFile(filename);
        if (!file) {
          return jsonResponse({ error: 'Berkas tidak ditemukan.' }, 404);
        }

        const ext = getExtLower(filename);
        const contentType = MIME_BY_EXT[ext] || file.mimeType || 'application/octet-stream';
        const isInline =
          url.searchParams.get('inline') === '1' ||
          ext === '.pdf' ||
          ext === '.jpg' ||
          ext === '.jpeg' ||
          ext === '.png' ||
          ext === '.webp' ||
          ext === '.gif' ||
          ext === '.bmp';

        const disposition = isInline
          ? `inline; filename="${filename}"`
          : `attachment; filename="${filename}"`;

        return new Response(Buffer.from(file.bytes), {
          status: 200,
          headers: {
            'Content-Type': contentType,
            'Content-Disposition': disposition,
            'Content-Length': String(file.bytes.byteLength),
          },
        });
      }

      if (method === 'DELETE') {
        const caller = await authenticateRequest(request, env, store);
        if (!caller) {
          return jsonResponse(
            { error: 'Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.' },
            401
          );
        }
        await store.deleteUploadedFile(filename);
        return jsonResponse({ deleted: true });
      }
    }

    return jsonResponse({ error: 'Endpoint API tidak ditemukan.' }, 404);
  } catch (err) {
    if (err instanceof SupabaseError) {
      return jsonResponse(
        {
          error: err.message,
          code: err.code,
          details: err.details,
        },
        err.status
      );
    }
    if (err instanceof HttpError) {
      return jsonResponse({ error: err.message }, err.status);
    }
    console.error('Backend API error:', err);
    return jsonResponse(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan pada layanan server.',
      },
      500
    );
  }
}
