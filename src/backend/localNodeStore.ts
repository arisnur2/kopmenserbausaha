import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DataStoreAdapter,
  HealthDiagnostics,
  PortalCollectionName,
  PortalDataStore,
  StoredCredentialRecord,
  UploadedFilePayload,
} from './types';

function resolveUploadsDir(): string {
  const primary = path.resolve(process.cwd(), 'uploads');
  try {
    if (!fs.existsSync(primary)) {
      fs.mkdirSync(primary, { recursive: true });
    }
    fs.accessSync(primary, fs.constants.W_OK);
    return primary;
  } catch {
    const fallback = path.join(os.tmpdir(), 'kksu-pacitan-uploads');
    if (!fs.existsSync(fallback)) {
      fs.mkdirSync(fallback, { recursive: true });
    }
    return fallback;
  }
}

const UPLOADS_DIR = resolveUploadsDir();
const CHUNKS_DIR = path.join(UPLOADS_DIR, '.chunks');
if (!fs.existsSync(CHUNKS_DIR)) {
  fs.mkdirSync(CHUNKS_DIR, { recursive: true });
}

const PORTAL_AUTH_PATH = path.join(UPLOADS_DIR, '.portal-auth.json');
const ADMIN_AUTH_PATH = path.join(UPLOADS_DIR, '.admin-auth.json');
const PORTAL_DATA_PATH = path.join(UPLOADS_DIR, '.portal-data.json');

function writeJsonAtomic(filePath: string, data: unknown): void {
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.renameSync(tmpPath, filePath);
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

function readPortalDataFile(): PortalDataStore {
  try {
    if (!fs.existsSync(PORTAL_DATA_PATH)) return defaultPortalData();
    const parsed = JSON.parse(fs.readFileSync(PORTAL_DATA_PATH, 'utf8')) as Partial<PortalDataStore>;
    return {
      settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : null,
      mail_agenda: parsed.mail_agenda || {},
      meeting_minutes: parsed.meeting_minutes || {},
      meeting_schedules: parsed.meeting_schedules || {},
      special_notes: parsed.special_notes || {},
      cooperative_documents: parsed.cooperative_documents || {},
      attachments: parsed.attachments || {},
    };
  } catch {
    return defaultPortalData();
  }
}

function readCredFile(filePath: string): StoredCredentialRecord | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<StoredCredentialRecord>;
    if (typeof raw.passwordHash === 'string' && typeof raw.salt === 'string') {
      return {
        userId: typeof raw.userId === 'string' ? raw.userId : 'admin',
        passwordHash: raw.passwordHash,
        salt: raw.salt,
        credVersion: Number(raw.credVersion) || 1,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
        updatedBy: typeof raw.updatedBy === 'string' ? raw.updatedBy : 'system',
      };
    }
  } catch {
    // ignore corrupt local file
  }
  return null;
}

export function createLocalNodeStore(): DataStoreAdapter {
  return {
    kind: 'local',

    async checkHealth(): Promise<HealthDiagnostics> {
      return {
        ok: true,
        backend: 'local',
        supabase: {
          configured: false,
          connected: false,
          tablesReady: false,
          error:
            'Mode lokal Node aktif karena SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diatur.',
        },
      };
    },

    async getCredential(roleKey: 'portal' | 'admin'): Promise<StoredCredentialRecord | null> {
      return readCredFile(roleKey === 'portal' ? PORTAL_AUTH_PATH : ADMIN_AUTH_PATH);
    },

    async saveCredential(
      roleKey: 'portal' | 'admin',
      record: StoredCredentialRecord
    ): Promise<void> {
      writeJsonAtomic(roleKey === 'portal' ? PORTAL_AUTH_PATH : ADMIN_AUTH_PATH, record);
    },

    async getPortalData(): Promise<PortalDataStore> {
      return readPortalDataFile();
    },

    async saveSettings(settings: Record<string, unknown>): Promise<Record<string, unknown>> {
      const data = readPortalDataFile();
      data.settings = {
        ...settings,
        updatedAt: new Date().toISOString(),
      };
      writeJsonAtomic(PORTAL_DATA_PATH, data);
      return data.settings;
    },

    async upsertRecord(
      collection: PortalCollectionName,
      id: string,
      record: Record<string, unknown>
    ): Promise<Record<string, unknown>> {
      const data = readPortalDataFile();
      const nowIso = new Date().toISOString();
      const saved = {
        ...record,
        id,
        updatedAt: nowIso,
        createdAt: record.createdAt || nowIso,
      };
      data[collection][id] = saved;
      writeJsonAtomic(PORTAL_DATA_PATH, data);
      return saved;
    },

    async deleteRecord(collection: PortalCollectionName, id: string): Promise<void> {
      const data = readPortalDataFile();
      delete data[collection][id];
      if (collection === 'meeting_minutes') {
        delete data.attachments[id];
      }
      writeJsonAtomic(PORTAL_DATA_PATH, data);
    },

    async upsertAttachment(
      meetingId: string,
      attId: string,
      record: Record<string, unknown>
    ): Promise<Record<string, unknown>> {
      const data = readPortalDataFile();
      if (!data.attachments[meetingId]) {
        data.attachments[meetingId] = {};
      }
      const saved = {
        ...record,
        id: attId,
        meetingId,
        createdAt: record.createdAt || new Date().toISOString(),
      };
      data.attachments[meetingId][attId] = saved;
      writeJsonAtomic(PORTAL_DATA_PATH, data);
      return saved;
    },

    async deleteAttachment(meetingId: string, attId: string): Promise<void> {
      const data = readPortalDataFile();
      if (data.attachments[meetingId]) {
        delete data.attachments[meetingId][attId];
      }
      writeJsonAtomic(PORTAL_DATA_PATH, data);
    },

    async seedRecords(payload): Promise<void> {
      const data = readPortalDataFile();
      const putAll = (
        colName: 'mail_agenda' | 'meeting_minutes' | 'meeting_schedules',
        rows?: Record<string, unknown>[]
      ) => {
        if (!Array.isArray(rows)) return;
        for (const row of rows) {
          const id = String(row?.id || '');
          if (/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
            data[colName][id] = row;
          }
        }
      };
      putAll('mail_agenda', payload.mail_agenda);
      putAll('meeting_minutes', payload.meeting_minutes);
      putAll('meeting_schedules', payload.meeting_schedules);
      writeJsonAtomic(PORTAL_DATA_PATH, data);
    },

    async importPortalData(payload): Promise<{
      settings: boolean;
      records: number;
      attachments: number;
    }> {
      const data = readPortalDataFile();
      let importedSettings = false;
      if (
        payload.settings &&
        typeof payload.settings === 'object' &&
        typeof payload.settings.name === 'string'
      ) {
        data.settings = payload.settings;
        importedSettings = true;
      }

      let records = 0;
      const cols: PortalCollectionName[] = [
        'mail_agenda',
        'meeting_minutes',
        'meeting_schedules',
        'special_notes',
        'cooperative_documents',
      ];
      for (const col of cols) {
        const group = (payload as Record<string, unknown>)[col];
        if (!group || typeof group !== 'object') continue;
        const entries: [string, Record<string, unknown>][] = Array.isArray(group)
          ? group
              .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
              .map((r) => [String(r.id || ''), r])
          : Object.entries(group as Record<string, Record<string, unknown>>);
        for (const [keyId, row] of entries) {
          const id = String(row?.id || keyId || '').trim();
          if (/^[a-zA-Z0-9_-]{1,128}$/.test(id)) {
            data[col][id] = { ...row, id };
            records += 1;
          }
        }
      }

      let attachments = 0;
      if (payload.attachments && typeof payload.attachments === 'object') {
        for (const [meetingId, attMap] of Object.entries(payload.attachments)) {
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(meetingId)) continue;
          if (!attMap || typeof attMap !== 'object') continue;
          if (!data.attachments[meetingId]) data.attachments[meetingId] = {};
          for (const [keyAttId, att] of Object.entries(attMap)) {
            const attId = String(att?.id || keyAttId || '').trim();
            if (/^[a-zA-Z0-9_-]{1,128}$/.test(attId)) {
              data.attachments[meetingId][attId] = { ...att, id: attId, meetingId };
              attachments += 1;
            }
          }
        }
      }

      writeJsonAtomic(PORTAL_DATA_PATH, data);
      return { settings: importedSettings, records, attachments };
    },

    async saveUploadChunk(
      uploadId: string,
      chunkIndex: number,
      dataBase64: string
    ): Promise<void> {
      const tempDir = path.resolve(CHUNKS_DIR, uploadId);
      if (!tempDir.startsWith(CHUNKS_DIR + path.sep)) {
        throw new Error('ID unggahan tidak valid.');
      }
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }
      const chunkBuf = Buffer.from(dataBase64, 'base64');
      fs.writeFileSync(path.join(tempDir, `${String(chunkIndex).padStart(5, '0')}.part`), chunkBuf);
    },

    async assembleUploadChunks(uploadId: string, totalChunks: number): Promise<Uint8Array> {
      const tempDir = path.resolve(CHUNKS_DIR, uploadId);
      if (!tempDir.startsWith(CHUNKS_DIR + path.sep)) {
        throw new Error('ID unggahan tidak valid.');
      }
      const parts: Buffer[] = [];
      for (let i = 0; i < totalChunks; i++) {
        const partPath = path.join(tempDir, `${String(i).padStart(5, '0')}.part`);
        if (!fs.existsSync(partPath)) {
          throw new Error(`Bagian unggahan ke-${i + 1} hilang. Silakan coba ulang.`);
        }
        parts.push(fs.readFileSync(partPath));
      }
      const fullBuffer = Buffer.concat(parts);
      fs.rmSync(tempDir, { recursive: true, force: true });
      return new Uint8Array(fullBuffer);
    },

    async saveUploadedFile(file: UploadedFilePayload): Promise<void> {
      const targetPath = path.resolve(UPLOADS_DIR, file.storedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        throw new Error('Nama berkas tidak valid.');
      }
      fs.writeFileSync(targetPath, Buffer.from(file.bytes));
    },

    async readUploadedFile(
      storedName: string
    ): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
      const filePath = path.resolve(UPLOADS_DIR, storedName);
      if (!filePath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(filePath)) {
        return null;
      }
      const buf = fs.readFileSync(filePath);
      return {
        bytes: new Uint8Array(buf),
        mimeType: 'application/octet-stream',
      };
    },

    async deleteUploadedFile(storedName: string): Promise<void> {
      const filePath = path.resolve(UPLOADS_DIR, storedName);
      if (!filePath.startsWith(UPLOADS_DIR + path.sep)) {
        throw new Error('Nama berkas tidak valid.');
      }
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    },
  };
}
