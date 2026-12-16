export type PortalCollectionName =
  | 'mail_agenda'
  | 'meeting_minutes'
  | 'meeting_schedules'
  | 'special_notes'
  | 'cooperative_documents';

export interface BackendEnv {
  SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SESSION_SECRET?: string;
  PORTAL_LOGIN_USER_ID?: string;
  PORTAL_LOGIN_PASSWORD?: string;
  ADMIN_PASSWORD?: string;
}

export interface StoredCredentialRecord {
  userId: string;
  passwordHash: string;
  salt: string;
  credVersion: number;
  updatedAt: string;
  updatedBy: string;
}

export interface PortalDataStore {
  settings: Record<string, unknown> | null;
  mail_agenda: Record<string, Record<string, unknown>>;
  meeting_minutes: Record<string, Record<string, unknown>>;
  meeting_schedules: Record<string, Record<string, unknown>>;
  special_notes: Record<string, Record<string, unknown>>;
  cooperative_documents: Record<string, Record<string, unknown>>;
  attachments: Record<string, Record<string, Record<string, unknown>>>;
}

export interface UploadedFilePayload {
  fileId: string;
  storedName: string;
  name: string;
  mimeType: string;
  size: number;
  bytes: Uint8Array;
}

export interface HealthDiagnostics {
  ok: boolean;
  backend: 'supabase' | 'local';
  supabase: {
    configured: boolean;
    connected: boolean;
    tablesReady: boolean;
    code?: string;
    error?: string;
  };
}

export interface DataStoreAdapter {
  readonly kind: 'supabase' | 'local';
  checkHealth(): Promise<HealthDiagnostics>;
  getCredential(roleKey: 'portal' | 'admin'): Promise<StoredCredentialRecord | null>;
  saveCredential(roleKey: 'portal' | 'admin', record: StoredCredentialRecord): Promise<void>;
  getPortalData(): Promise<PortalDataStore>;
  saveSettings(settings: Record<string, unknown>): Promise<Record<string, unknown>>;
  upsertRecord(
    collection: PortalCollectionName,
    id: string,
    record: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  deleteRecord(collection: PortalCollectionName, id: string): Promise<void>;
  upsertAttachment(
    meetingId: string,
    attId: string,
    record: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
  deleteAttachment(meetingId: string, attId: string): Promise<void>;
  seedRecords(payload: {
    mail_agenda?: Record<string, unknown>[];
    meeting_minutes?: Record<string, unknown>[];
    meeting_schedules?: Record<string, unknown>[];
  }): Promise<void>;
  importPortalData(payload: Partial<PortalDataStore>): Promise<{
    settings: boolean;
    records: number;
    attachments: number;
  }>;
  saveUploadChunk(uploadId: string, chunkIndex: number, dataBase64: string): Promise<void>;
  assembleUploadChunks(uploadId: string, totalChunks: number): Promise<Uint8Array>;
  saveUploadedFile(file: UploadedFilePayload): Promise<void>;
  readUploadedFile(storedName: string): Promise<{ bytes: Uint8Array; mimeType: string } | null>;
  deleteUploadedFile(storedName: string): Promise<void>;
}
