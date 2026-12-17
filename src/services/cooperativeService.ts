import {
  CooperativeDocumentItem,
  CooperativeSettings,
  MailAgendaItem,
  MeetingAttachmentItem,
  MeetingMinutesItem,
  MeetingScheduleItem,
  SpecialNoteItem,
} from '../types';
import { clampStr, generateRecordId } from '../utils/formatters';
import { getAuthHeaders, getPortalSession } from './portalSession';

interface PortalStoreShape {
  settings: CooperativeSettings | null;
  mail_agenda: Record<string, MailAgendaItem>;
  meeting_minutes: Record<string, MeetingMinutesItem>;
  meeting_schedules: Record<string, MeetingScheduleItem>;
  special_notes: Record<string, SpecialNoteItem>;
  cooperative_documents: Record<string, CooperativeDocumentItem>;
  attachments: Record<string, Record<string, MeetingAttachmentItem>>;
}

let portalCache: PortalStoreShape = {
  settings: null,
  mail_agenda: {},
  meeting_minutes: {},
  meeting_schedules: {},
  special_notes: {},
  cooperative_documents: {},
  attachments: {},
};
let portalLoadedForToken: string | null = null;
let portalFetchPromise: Promise<PortalStoreShape> | null = null;

const settingsListeners = new Set<(settings: CooperativeSettings) => void>();
const mailListeners = new Set<(items: MailAgendaItem[]) => void>();
const minutesListeners = new Set<(items: MeetingMinutesItem[]) => void>();
const scheduleListeners = new Set<(items: MeetingScheduleItem[]) => void>();
const noteListeners = new Set<(items: SpecialNoteItem[]) => void>();
const docListeners = new Set<(items: CooperativeDocumentItem[]) => void>();
const attachmentListeners = new Map<string, Set<(items: MeetingAttachmentItem[]) => void>>();

let lastSnapshotHashes = {
  settings: '',
  mail: '',
  minutes: '',
  schedules: '',
  notes: '',
  docs: '',
  attachments: new Map<string, string>(),
};

export function resetPortalDataCache(): void {
  portalCache = {
    settings: null,
    mail_agenda: {},
    meeting_minutes: {},
    meeting_schedules: {},
    special_notes: {},
    cooperative_documents: {},
    attachments: {},
  };
  portalLoadedForToken = null;
  portalFetchPromise = null;
  lastSnapshotHashes = {
    settings: '',
    mail: '',
    minutes: '',
    schedules: '',
    notes: '',
    docs: '',
    attachments: new Map<string, string>(),
  };
}

function sortMail(rows: MailAgendaItem[]) {
  return [...rows].sort((a, b) => (b.agendaDate || '').localeCompare(a.agendaDate || ''));
}
function sortMinutes(rows: MeetingMinutesItem[]) {
  return [...rows].sort((a, b) => (b.meetingDate || '').localeCompare(a.meetingDate || ''));
}
function sortSchedules(rows: MeetingScheduleItem[]) {
  return [...rows].sort((a, b) => (a.scheduledDate || '').localeCompare(b.scheduledDate || ''));
}
function sortNotes(rows: SpecialNoteItem[]) {
  return [...rows].sort((a, b) => (b.noteDate || '').localeCompare(a.noteDate || ''));
}
function sortDocs(rows: CooperativeDocumentItem[]) {
  return [...rows].sort((a, b) => {
    const yA = a.docYear || Number((a.docDate || '').slice(0, 4)) || 0;
    const yB = b.docYear || Number((b.docDate || '').slice(0, 4)) || 0;
    if (yB !== yA) return yB - yA;
    return (b.docDate || '').localeCompare(a.docDate || '');
  });
}

function notifyPortalListeners(forceAll = false) {
  if (portalCache.settings) {
    const settingsHash = JSON.stringify(portalCache.settings);
    if (forceAll || settingsHash !== lastSnapshotHashes.settings) {
      lastSnapshotHashes.settings = settingsHash;
      const nextSettings = portalCache.settings;
      settingsListeners.forEach((cb) => cb(nextSettings));
    }
  }

  const mails = sortMail(Object.values(portalCache.mail_agenda));
  const mailHash = JSON.stringify(mails);
  if (forceAll || mailHash !== lastSnapshotHashes.mail) {
    lastSnapshotHashes.mail = mailHash;
    mailListeners.forEach((cb) => cb(mails));
  }

  const mins = sortMinutes(Object.values(portalCache.meeting_minutes));
  const minHash = JSON.stringify(mins);
  if (forceAll || minHash !== lastSnapshotHashes.minutes) {
    lastSnapshotHashes.minutes = minHash;
    minutesListeners.forEach((cb) => cb(mins));
  }

  const schs = sortSchedules(Object.values(portalCache.meeting_schedules));
  const schHash = JSON.stringify(schs);
  if (forceAll || schHash !== lastSnapshotHashes.schedules) {
    lastSnapshotHashes.schedules = schHash;
    scheduleListeners.forEach((cb) => cb(schs));
  }

  const notes = sortNotes(Object.values(portalCache.special_notes));
  const noteHash = JSON.stringify(notes);
  if (forceAll || noteHash !== lastSnapshotHashes.notes) {
    lastSnapshotHashes.notes = noteHash;
    noteListeners.forEach((cb) => cb(notes));
  }

  const docs = sortDocs(Object.values(portalCache.cooperative_documents));
  const docHash = JSON.stringify(docs);
  if (forceAll || docHash !== lastSnapshotHashes.docs) {
    lastSnapshotHashes.docs = docHash;
    docListeners.forEach((cb) => cb(docs));
  }

  attachmentListeners.forEach((cbs, meetingId) => {
    const list = Object.values(portalCache.attachments[meetingId] || {});
    const attHash = JSON.stringify(list);
    if (forceAll || attHash !== lastSnapshotHashes.attachments.get(meetingId)) {
      lastSnapshotHashes.attachments.set(meetingId, attHash);
      cbs.forEach((cb) => cb(list));
    }
  });
}

async function parseApiError(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    if (text) {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed?.error) return parsed.error;
    }
  } catch {
    // ignore parse failure
  }
  return `${fallback} (HTTP ${res.status})`;
}

let lastSyncCompletedAt = 0;

async function fetchPortalStore(
  force = false
): Promise<{ store: PortalStoreShape; ok: boolean; unauthorized?: boolean }> {
  const session = getPortalSession();
  if (!session) return { store: portalCache, ok: false };
  if (!force && portalLoadedForToken === session.token) {
    return { store: portalCache, ok: true };
  }
  if (portalFetchPromise) {
    const store = await portalFetchPromise;
    return { store, ok: true };
  }

  let ok = false;
  let unauthorized = false;
  portalFetchPromise = (async () => {
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/portal/data', {
        headers,
        cache: 'no-store',
      });
      if (res.status === 401) {
        unauthorized = true;
        return portalCache;
      }
      if (res.ok) {
        const json = (await res.json()) as Partial<PortalStoreShape>;
        portalCache = {
          settings: json.settings || null,
          mail_agenda: json.mail_agenda || {},
          meeting_minutes: json.meeting_minutes || {},
          meeting_schedules: json.meeting_schedules || {},
          special_notes: json.special_notes || {},
          cooperative_documents: json.cooperative_documents || {},
          attachments: json.attachments || {},
        };
        portalLoadedForToken = session.token;
        lastSyncCompletedAt = Date.now();
        ok = true;
        notifyPortalListeners();
      }
    } catch {
      ok = false;
    } finally {
      portalFetchPromise = null;
    }
    return portalCache;
  })();

  const store = await portalFetchPromise;
  return { store, ok, unauthorized };
}

async function ensurePortalDataLoaded(force = false): Promise<PortalStoreShape> {
  const { store } = await fetchPortalStore(force);
  return store;
}

export async function syncPortalDataNow(): Promise<{ ok: boolean; unauthorized?: boolean }> {
  const { ok, unauthorized } = await fetchPortalStore(true);
  return { ok, unauthorized };
}

export function startPortalAutoSync(options?: {
  intervalMs?: number;
  onUnauthorized?: () => void;
}): () => void {
  const intervalMs = Math.max(10_000, options?.intervalMs ?? 20_000);
  let disposed = false;

  const triggerSync = async (minCooldownMs: number) => {
    if (disposed) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (Date.now() - lastSyncCompletedAt < minCooldownMs) return;

    const res = await syncPortalDataNow();
    if (!disposed && res.unauthorized) {
      options?.onUnauthorized?.();
    }
  };

  const timerId = window.setInterval(() => {
    void triggerSync(Math.floor(intervalMs * 0.75));
  }, intervalMs);

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      void triggerSync(3_000);
    }
  };
  const handleFocus = () => {
    void triggerSync(3_000);
  };
  const handleOnline = () => {
    void triggerSync(1_000);
  };

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('focus', handleFocus);
  window.addEventListener('online', handleOnline);

  return () => {
    disposed = true;
    window.clearInterval(timerId);
    document.removeEventListener('visibilitychange', handleVisibility);
    window.removeEventListener('focus', handleFocus);
    window.removeEventListener('online', handleOnline);
  };
}

export const DEFAULT_SETTINGS: CooperativeSettings = {
  id: 'default_pacitan',
  name: 'Koperasi Konsumen Serba Usaha Pacitan',
  legalNumber: '518/BH/XVI.17/DISPERINDAGKOP/2018',
  address: 'Jl. Jenderal Sudirman No. 48, Kel. Ploso, Kec. Pacitan, Kab. Pacitan, Jawa Timur',
  phone: '(0357) 881-492',
  email: 'sekretariat@kksupacitan.id',
  ketuaName: 'H. Bambang Sutrisno, S.E.',
  sekretarisName: 'Aris Nurhidayanto, S.Kom.',
  pengawasName: 'Drs. Hartono Widodo',
  ownerId: '',
};

function sanitizeMailPayload(
  input: Omit<MailAgendaItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  ownerId: string
) {
  const payload: Record<string, unknown> = {
    direction: input.direction,
    agendaNumber: clampStr(input.agendaNumber, 40),
    letterNumber: clampStr(input.letterNumber, 80),
    letterDate: clampStr(input.letterDate, 20),
    agendaDate: clampStr(input.agendaDate, 20),
    senderOrRecipient: clampStr(input.senderOrRecipient, 160),
    subject: clampStr(input.subject, 240),
    category: input.category,
    status: input.status,
    ownerId,
  };
  if (input.disposition?.trim()) {
    payload.disposition = clampStr(input.disposition, 500);
  }
  if (input.attachmentUrl?.trim()) {
    payload.attachmentUrl = clampStr(input.attachmentUrl, 400);
  }
  if (input.attachmentName?.trim()) {
    payload.attachmentName = clampStr(input.attachmentName, 160);
  }
  return payload;
}

function sanitizeMinutesPayload(
  input: Omit<MeetingMinutesItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  ownerId: string
) {
  const payload: Record<string, unknown> = {
    meetingType: input.meetingType,
    title: clampStr(input.title, 200),
    minutesNumber: clampStr(input.minutesNumber, 60),
    meetingDate: clampStr(input.meetingDate, 20),
    location: clampStr(input.location, 160),
    chairperson: clampStr(input.chairperson, 120),
    notetaker: clampStr(input.notetaker, 120),
    attendeesCount: Math.max(0, Math.min(100000, Number(input.attendeesCount) || 0)),
    status: input.status,
    ownerId,
  };
  if (input.startTime?.trim()) payload.startTime = clampStr(input.startTime, 10);
  if (input.endTime?.trim()) payload.endTime = clampStr(input.endTime, 10);
  if (input.quorumTotal !== undefined && Number(input.quorumTotal) > 0) {
    payload.quorumTotal = Math.max(0, Math.min(100000, Number(input.quorumTotal)));
  }
  if (input.attendeesSummary?.trim()) {
    payload.attendeesSummary = clampStr(input.attendeesSummary, 1000);
  }
  if (input.agendaItems?.trim()) {
    payload.agendaItems = clampStr(input.agendaItems, 2000);
  }
  if (input.discussionSummary?.trim()) {
    payload.discussionSummary = clampStr(input.discussionSummary, 6000);
  }
  if (input.decisions?.trim()) {
    payload.decisions = clampStr(input.decisions, 4000);
  }
  if (input.budgetWorkPlanSummary?.trim()) {
    payload.budgetWorkPlanSummary = clampStr(input.budgetWorkPlanSummary, 2000);
  }
  return payload;
}

function sanitizeSchedulePayload(
  input: Omit<MeetingScheduleItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  ownerId: string
) {
  const payload: Record<string, unknown> = {
    title: clampStr(input.title, 200),
    meetingType: input.meetingType,
    frequency: input.frequency,
    scheduledDate: clampStr(input.scheduledDate, 20),
    location: clampStr(input.location, 160),
    status: input.status,
    ownerId,
  };
  if (input.startTime?.trim()) payload.startTime = clampStr(input.startTime, 10);
  if (input.endTime?.trim()) payload.endTime = clampStr(input.endTime, 10);
  if (input.participants?.trim()) payload.participants = clampStr(input.participants, 240);
  if (input.agenda?.trim()) payload.agenda = clampStr(input.agenda, 1500);
  if (input.picName?.trim()) payload.picName = clampStr(input.picName, 120);
  if (input.linkedMinutesId?.trim()) payload.linkedMinutesId = clampStr(input.linkedMinutesId, 128);
  return payload;
}

function sanitizeSpecialNotePayload(
  input: Omit<SpecialNoteItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  ownerId: string
) {
  return {
    noteDate: clampStr(input.noteDate, 20),
    title: clampStr(input.title, 200),
    content: clampStr(input.content, 6000),
    authorName: clampStr(input.authorName, 120),
    ownerId,
  };
}

function sanitizeCooperativeDocumentPayload(
  input: Omit<CooperativeDocumentItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  ownerId: string,
  clearEmptyJobType = false,
  clearEmptyFolderName = false
) {
  const fallbackYear =
    Number(input.docDate?.slice(0, 4)) || new Date().getFullYear();
  const rawYear = Number(input.docYear ?? fallbackYear);
  const safeYear = Math.max(1950, Math.min(2100, Math.trunc(rawYear) || fallbackYear));

  const payload: Record<string, unknown> = {
    category: input.category,
    docYear: safeYear,
    title: clampStr(input.title, 200),
    docDate: clampStr(input.docDate, 20),
    fileName: clampStr(input.fileName, 180),
    mimeType: clampStr(input.mimeType, 120),
    fileSize: Math.max(0, Math.min(25000000, Number(input.fileSize) || 0)),
    fileUrl: clampStr(input.fileUrl, 400),
    ownerId,
  };
  if (input.docNumber?.trim()) {
    payload.docNumber = clampStr(input.docNumber, 80);
  }
  if (input.jobType?.trim()) {
    payload.jobType = clampStr(input.jobType, 100);
  } else if (clearEmptyJobType) {
    payload.jobType = '';
  }
  if (input.folderName?.trim()) {
    payload.folderName = clampStr(input.folderName.trim(), 160);
  } else if (clearEmptyFolderName) {
    payload.folderName = '';
  }
  if (input.description?.trim()) {
    payload.description = clampStr(input.description, 1500);
  }
  return payload;
}

// --- Subscriptions ---
export function subscribeMailAgenda(
  _uid: string,
  _isAdmin: boolean,
  onData: (items: MailAgendaItem[]) => void
) {
  mailListeners.add(onData);
  onData(sortMail(Object.values(portalCache.mail_agenda)));
  ensurePortalDataLoaded();
  return () => {
    mailListeners.delete(onData);
  };
}

export function subscribeMeetingMinutes(
  _uid: string,
  _isAdmin: boolean,
  onData: (items: MeetingMinutesItem[]) => void
) {
  minutesListeners.add(onData);
  onData(sortMinutes(Object.values(portalCache.meeting_minutes)));
  ensurePortalDataLoaded();
  return () => {
    minutesListeners.delete(onData);
  };
}

export function subscribeMeetingSchedules(
  _uid: string,
  _isAdmin: boolean,
  onData: (items: MeetingScheduleItem[]) => void
) {
  scheduleListeners.add(onData);
  onData(sortSchedules(Object.values(portalCache.meeting_schedules)));
  ensurePortalDataLoaded();
  return () => {
    scheduleListeners.delete(onData);
  };
}

export function subscribeMeetingAttachments(
  meetingId: string,
  _uid: string,
  _isAdmin: boolean,
  onData: (items: MeetingAttachmentItem[]) => void
) {
  let set = attachmentListeners.get(meetingId);
  if (!set) {
    set = new Set();
    attachmentListeners.set(meetingId, set);
  }
  set.add(onData);
  onData(Object.values(portalCache.attachments[meetingId] || {}));
  ensurePortalDataLoaded();
  return () => {
    set?.delete(onData);
  };
}

export function subscribeCooperativeSettings(
  uid: string,
  onData: (settings: CooperativeSettings) => void
) {
  settingsListeners.add(onData);
  onData(portalCache.settings || { ...DEFAULT_SETTINGS, id: 'default_pacitan', ownerId: uid });
  ensurePortalDataLoaded();
  return () => {
    settingsListeners.delete(onData);
  };
}

export async function loadCooperativeSettings(
  uid: string,
  _isAdmin: boolean
): Promise<CooperativeSettings> {
  const store = await ensurePortalDataLoaded();
  if (store.settings) return store.settings;
  return { ...DEFAULT_SETTINGS, id: 'default_pacitan', ownerId: uid };
}

export async function saveCooperativeSettings(
  uid: string,
  settings: Omit<CooperativeSettings, 'updatedAt' | 'ownerId'> & { ownerId?: string }
): Promise<CooperativeSettings> {
  const id = settings.id || 'default_pacitan';
  const docOwner = settings.ownerId || uid;
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const cleanOpt = (val?: string, maxLen = 120) =>
    val?.trim() ? clampStr(val.trim(), maxLen) : undefined;
  const body: CooperativeSettings = {
    ...settings,
    id,
    ownerId: docOwner,
    name: clampStr(settings.name, 160),
    legalNumber: cleanOpt(settings.legalNumber, 120),
    address: clampStr(settings.address, 250),
    phone: cleanOpt(settings.phone, 50),
    email: cleanOpt(settings.email, 120),
    ketuaName: cleanOpt(settings.ketuaName, 120),
    ketua2Name: cleanOpt(settings.ketua2Name, 120),
    sekretarisName: cleanOpt(settings.sekretarisName, 120),
    bendaharaName: cleanOpt(settings.bendaharaName, 120),
    anggotaPengurusName: cleanOpt(settings.anggotaPengurusName, 160),
    pengawasName: cleanOpt(settings.pengawasName, 120),
    anggotaPengawas1Name: cleanOpt(settings.anggotaPengawas1Name, 120),
    anggotaPengawas2Name: cleanOpt(settings.anggotaPengawas2Name, 120),
  };
  const res = await fetch('/api/portal/settings', {
    method: 'PUT',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Gagal menyimpan profil koperasi.'));
  const saved = (await res.json()) as CooperativeSettings;
  portalCache.settings = saved;
  notifyPortalListeners();
  return saved;
}

async function portalSaveItem<T extends { id: string }>(
  collectionName: keyof Omit<PortalStoreShape, 'settings' | 'attachments'>,
  item: T
): Promise<T> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch(`/api/portal/items/${collectionName}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(item),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Gagal menyimpan data ke server koperasi.'));
  const saved = (await res.json()) as T;
  (portalCache[collectionName] as unknown as Record<string, T>)[saved.id] = saved;
  notifyPortalListeners();
  return saved;
}

async function portalDeleteItem(
  collectionName: keyof Omit<PortalStoreShape, 'settings' | 'attachments'>,
  id: string
): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/portal/items/${collectionName}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Gagal menghapus data dari server koperasi.'));
  delete (portalCache[collectionName] as Record<string, unknown>)[id];
  if (collectionName === 'meeting_minutes') {
    delete portalCache.attachments[id];
  }
  notifyPortalListeners();
}

// --- Mail Agenda Mutations ---
export async function saveMailAgenda(
  uid: string,
  data: Omit<MailAgendaItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  existingItem?: MailAgendaItem | null
): Promise<void> {
  const id = existingItem?.id || generateRecordId('surat');
  const payload = sanitizeMailPayload(data, existingItem?.ownerId || uid);
  await portalSaveItem('mail_agenda', { id, ...payload } as MailAgendaItem);
}

export async function deleteMailAgenda(id: string): Promise<void> {
  await portalDeleteItem('mail_agenda', id);
}

// --- Meeting Minutes Mutations ---
export async function saveMeetingMinutes(
  uid: string,
  data: Omit<MeetingMinutesItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  existingItem?: MeetingMinutesItem | null
): Promise<string> {
  const id = existingItem?.id || generateRecordId('notulen');
  const payload = sanitizeMinutesPayload(data, existingItem?.ownerId || uid);
  await portalSaveItem('meeting_minutes', { id, ...payload } as MeetingMinutesItem);
  return id;
}

export async function deleteMeetingMinutes(id: string): Promise<void> {
  await portalDeleteItem('meeting_minutes', id);
}

// --- Meeting Attachments Mutations ---
export async function addMeetingAttachment(
  uid: string,
  meetingId: string,
  attachment: {
    kind: 'photo' | 'file';
    name: string;
    mimeType: string;
    size: number;
    url: string;
    caption?: string;
  }
): Promise<void> {
  const id = generateRecordId('lamp');
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const item: MeetingAttachmentItem = {
    id,
    meetingId,
    kind: attachment.kind,
    name: clampStr(attachment.name, 180),
    mimeType: clampStr(attachment.mimeType, 120),
    size: Math.max(0, Number(attachment.size) || 0),
    url: clampStr(attachment.url, 400),
    caption: attachment.caption?.trim() ? clampStr(attachment.caption, 200) : undefined,
    ownerId: uid,
  };
  const res = await fetch(`/api/portal/attachments/${encodeURIComponent(meetingId)}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(item),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Gagal menyimpan lampiran rapat.'));
  const saved = (await res.json()) as MeetingAttachmentItem;
  if (!portalCache.attachments[meetingId]) portalCache.attachments[meetingId] = {};
  portalCache.attachments[meetingId][saved.id] = saved;
  notifyPortalListeners();
}

export async function deleteMeetingAttachment(
  meetingId: string,
  attachmentId: string
): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/portal/attachments/${encodeURIComponent(meetingId)}/${encodeURIComponent(attachmentId)}`,
    { method: 'DELETE', headers }
  );
  if (!res.ok) throw new Error(await parseApiError(res, 'Gagal menghapus lampiran rapat.'));
  if (portalCache.attachments[meetingId]) {
    delete portalCache.attachments[meetingId][attachmentId];
  }
  notifyPortalListeners();
}

// --- Meeting Schedules Mutations ---
export async function saveMeetingSchedule(
  uid: string,
  data: Omit<MeetingScheduleItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  existingItem?: MeetingScheduleItem | null
): Promise<void> {
  const id = existingItem?.id || generateRecordId('jadwal');
  const payload = sanitizeSchedulePayload(data, existingItem?.ownerId || uid);
  await portalSaveItem('meeting_schedules', { id, ...payload } as MeetingScheduleItem);
}

export async function deleteMeetingSchedule(id: string): Promise<void> {
  await portalDeleteItem('meeting_schedules', id);
}

// --- Special Notes (Catatan Khusus) ---
export function subscribeSpecialNotes(
  _uid: string,
  _isAdmin: boolean,
  onData: (items: SpecialNoteItem[]) => void
) {
  noteListeners.add(onData);
  onData(sortNotes(Object.values(portalCache.special_notes)));
  ensurePortalDataLoaded();
  return () => {
    noteListeners.delete(onData);
  };
}

export async function saveSpecialNote(
  uid: string,
  data: Omit<SpecialNoteItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  existingItem?: SpecialNoteItem | null
): Promise<void> {
  const id = existingItem?.id || generateRecordId('catatan');
  const payload = sanitizeSpecialNotePayload(data, existingItem?.ownerId || uid);
  await portalSaveItem('special_notes', { id, ...payload } as SpecialNoteItem);
}

export async function deleteSpecialNote(id: string): Promise<void> {
  await portalDeleteItem('special_notes', id);
}

// --- Cooperative Data Documents (Items 1-13) ---
export function subscribeCooperativeDocuments(
  _uid: string,
  _isAdmin: boolean,
  onData: (items: CooperativeDocumentItem[]) => void
) {
  docListeners.add(onData);
  onData(sortDocs(Object.values(portalCache.cooperative_documents)));
  ensurePortalDataLoaded();
  return () => {
    docListeners.delete(onData);
  };
}

export async function saveCooperativeDocument(
  uid: string,
  data: Omit<CooperativeDocumentItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>,
  existingItem?: CooperativeDocumentItem | null
): Promise<void> {
  const id = existingItem?.id || generateRecordId('dok');
  const payload = sanitizeCooperativeDocumentPayload(
    data,
    existingItem?.ownerId || uid,
    Boolean(existingItem?.jobType),
    Boolean(existingItem?.folderName)
  );
  await portalSaveItem('cooperative_documents', { id, ...payload } as CooperativeDocumentItem);
}

export async function deleteCooperativeDocument(id: string): Promise<void> {
  await portalDeleteItem('cooperative_documents', id);
}

// --- Explicit User-Triggered Sample Seeder (<= 10 docs) ---
export async function seedSampleCooperativeData(uid: string): Promise<void> {
  const mailSamples: Omit<MailAgendaItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>[] = [
    {
      direction: 'masuk',
      agendaNumber: '001/SM/XII/2026',
      letterNumber: '518/142/408.42/2026',
      letterDate: '2026-12-01',
      agendaDate: '2026-12-02',
      senderOrRecipient: 'Dinas Koperasi Usaha Mikro dan Perdagangan Kab. Pacitan',
      subject: 'Undangan Sosialisasi Pelaporan RAT Tahun Buku 2026 & Digitalisasi Koperasi',
      category: 'Pemerintah/Dinas',
      disposition: 'Diteruskan ke Ketua & Sekretaris untuk dihadiri pada 14 Desember 2026.',
      status: 'Diproses',
    },
    {
      direction: 'keluar',
      agendaNumber: '001/SK/XII/2026',
      letterNumber: '024/KKSU-PCT/XII/2026',
      letterDate: '2026-12-04',
      agendaDate: '2026-12-04',
      senderOrRecipient: 'Seluruh Pengurus, Pengawas & Karyawan KKSU Pacitan',
      subject: 'Undangan Rapat Pleno Persiapan Penyusunan RK & RAPB Tahun Buku 2027',
      category: 'Undangan',
      disposition: 'Terkirim via sekretariat dan grup resmi pengurus.',
      status: 'Selesai',
    },
    {
      direction: 'masuk',
      agendaNumber: '002/SM/XII/2026',
      letterNumber: '089/BPD-PCT/XI/2026',
      letterDate: '2026-11-28',
      agendaDate: '2026-12-01',
      senderOrRecipient: 'Bank Jatim Cabang Pacitan',
      subject: 'Konfirmasi Penawaran Fasilitas Modal Kerja Unit Usaha Perdagangan Sembako',
      category: 'Kemitraan',
      disposition: 'Diarsipkan sebagai bahan pembahasan Rapat Pengurus.',
      status: 'Baru',
    },
  ];

  const minutesSamples: Omit<MeetingMinutesItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>[] = [
    {
      meetingType: 'Rapat Gabungan (Pengurus, Pengawas & Karyawan)',
      title: 'Evaluasi Kinerja Usaha Triwulan IV & Persiapan Tutup Buku 2026',
      minutesNumber: 'NOT/014/KKSU-PCT/XII/2026',
      meetingDate: '2026-12-05',
      startTime: '09:00',
      endTime: '11:45',
      location: 'Ruang Rapat Utama KKSU Pacitan',
      chairperson: 'H. Bambang Sutrisno, S.E.',
      notetaker: 'Aris Nurhidayanto, S.Kom.',
      attendeesCount: 16,
      quorumTotal: 18,
      attendeesSummary: '3 Pengurus, 3 Pengawas, 10 Karyawan Unit Toko & Simpan Pinjam.',
      agendaItems:
        '1. Pembukaan & Pengesahan Kuorum\n2. Laporan Omzet Unit Perdagangan & Simpan Pinjam\n3. Evaluasi Pengawasan Kas & Piutang Anggota\n4. Penetapan Jadwal Inventarisasi Akhir Tahun',
      discussionSummary:
        'Unit usaha pertokoan mencatat pertumbuhan pendapatan 11,4% dibanding kuartal sebelumnya. Pengawas merekomendasikan percepatan rekonsiliasi piutang anggota sebelum 22 Desember 2026 serta digitalisasi bukti kas keluar.',
      decisions:
        '1. Stock opname gudang sembako dilaksanakan 28–29 Desember 2026.\n2. Batas akhir penutupan kas harian ditetapkan pukul 16.00 WIB.\n3. Draft awal RK & RAPB 2027 disiapkan paling lambat 18 Desember 2026.',
      status: 'Disahkan',
    },
    {
      meetingType: 'Rapat RK & RAPB',
      title: 'Pembahasan Rancangan Rencana Kerja & RAPB Tahun Buku 2027',
      minutesNumber: 'NOT/015/KKSU-PCT/XII/2026',
      meetingDate: '2026-12-08',
      startTime: '13:00',
      endTime: '15:30',
      location: 'Aula Koperasi Konsumen Serba Usaha Pacitan',
      chairperson: 'H. Bambang Sutrisno, S.E.',
      notetaker: 'Aris Nurhidayanto, S.Kom.',
      attendeesCount: 11,
      quorumTotal: 12,
      attendeesSummary: 'Pengurus Lengkap, Dewan Pengawas, dan Manajer Unit Usaha.',
      agendaItems:
        '1. Proyeksi Pendapatan Unit Toko & Jasa 2027\n2. Pagu Belanja Operasional & Pengembangan SDM\n3. Rencana Penambahan Modal Usaha Anggota',
      discussionSummary:
        'Disepakati target kenaikan partisipasi transaksi anggota sebesar 15% melalui program paket sembako rutin dan efisiensi biaya logistik armada distribusi di wilayah Pacitan.',
      budgetWorkPlanSummary:
        'Target Pendapatan Usaha: Rp 2.450.000.000 | Estimasi Biaya Operasional: Rp 1.890.000.000 | Proyeksi SHU Bersih: Rp 560.000.000 | Alokasi Pendidikan Perkoperasian: 5%.',
      decisions:
        '1. Rancangan RK & RAPB 2027 disetujui untuk dibawa ke Rapat Anggota Pengesahan RK/RAPB.\n2. Pengawas melakukan telaah kelayakan anggaran sebelum 20 Desember 2026.',
      status: 'Draf',
    },
    {
      meetingType: 'RAT',
      title: 'Rapat Anggota Tahunan (RAT) Tahun Buku 2025',
      minutesNumber: 'BA-RAT/001/KKSU-PCT/II/2026',
      meetingDate: '2026-02-21',
      startTime: '08:30',
      endTime: '13:15',
      location: 'Pendopo Pertemuan Graha Karya Pacitan',
      chairperson: 'H. Bambang Sutrisno, S.E.',
      notetaker: 'Aris Nurhidayanto, S.Kom.',
      attendeesCount: 142,
      quorumTotal: 168,
      attendeesSummary: '142 Anggota Aktif (84,5% Kuorum), Pengurus, Pengawas, serta Perwakilan Dinas Koperasi Pacitan.',
      agendaItems:
        '1. Laporan Pertanggungjawaban Pengurus Tahun Buku 2025\n2. Laporan Hasil Pengawasan Pengawas\n3. Pengesahan Laporan Keuangan & Pembagian SHU\n4. Pengesahan RK & RAPB Tahun Buku 2026',
      discussionSummary:
        'Seluruh anggota peserta RAT menerima laporan pertanggungjawaban pengurus dan pengawas setelah sesi tanya jawab mengenai perluasan layanan keanggotaan di Kecamatan Arjosari dan Punung.',
      budgetWorkPlanSummary:
        'SHU Tahun Buku 2025: Rp 482.500.000 (Jasa Modal Anggota 25%, Jasa Transaksi 25%, Cadangan Koperasi 25%, Pengurus/Pengawas/Karyawan 15%, Sosial & Pendidikan 10%).',
      decisions:
        '1. Mengesahkan LPJ Pengurus dan Pengawas Tahun Buku 2025 secara aklamasi.\n2. Menyetujui pembagian SHU dan pencairan mulai 1 Maret 2026.',
      status: 'Disahkan',
    },
  ];

  const scheduleSamples: Omit<MeetingScheduleItem, 'id' | 'createdAt' | 'updatedAt' | 'ownerId'>[] = [
    {
      title: 'Rapat Evaluasi Mingguan Karyawan & Kepala Unit',
      meetingType: 'Rapat Karyawan',
      frequency: 'Mingguan',
      scheduledDate: '2026-12-14',
      startTime: '08:00',
      endTime: '09:30',
      location: 'Ruang Rapat Lt. 1 KKSU Pacitan',
      participants: 'Seluruh Karyawan & Manajer Unit',
      agenda: 'Review stok barang fast-moving, kedisiplinan pelayanan kasir, dan laporan kas mingguan.',
      picName: 'Aris Nurhidayanto, S.Kom.',
      status: 'Terjadwal',
    },
    {
      title: 'Rapat Rutin Bulanan Pengurus & Pengawas',
      meetingType: 'Rapat Pengurus',
      frequency: 'Bulanan',
      scheduledDate: '2026-12-20',
      startTime: '09:30',
      endTime: '12:00',
      location: 'Ruang Rapat Utama KKSU Pacitan',
      participants: 'Pengurus & Dewan Pengawas',
      agenda: 'Audit internal kas akhir tahun, finalisasi materi RK & RAPB 2027, dan verifikasi calon anggota baru.',
      picName: 'H. Bambang Sutrisno, S.E.',
      status: 'Terjadwal',
    },
    {
      title: 'Rapat Anggota Pengesahan RK & RAPB Tahun Buku 2027',
      meetingType: 'Rapat RK & RAPB',
      frequency: 'Tahunan',
      scheduledDate: '2026-12-27',
      startTime: '09:00',
      endTime: '12:30',
      location: 'Aula Utama KKSU Pacitan',
      participants: 'Perwakilan Anggota, Pengurus, Pengawas',
      agenda: 'Pemaparan dan pengesahan Rencana Kerja serta Rencana Anggaran Pendapatan dan Belanja Tahun 2027.',
      picName: 'H. Bambang Sutrisno, S.E.',
      status: 'Terjadwal',
    },
    {
      title: 'Pra-Persiapan Rapat Anggota Tahunan (RAT) Tahun Buku 2026',
      meetingType: 'RAT',
      frequency: 'Tahunan',
      scheduledDate: '2027-01-24',
      startTime: '08:30',
      endTime: '13:00',
      location: 'Pendopo Pertemuan Graha Karya Pacitan',
      participants: 'Seluruh Anggota Aktif, Pengurus, Pengawas, Dinas Koperasi',
      agenda: 'Penyusunan panitia RAT, verifikasi daftar hadir anggota, dan jadwal distribusi buku laporan RAT.',
      picName: 'Drs. Hartono Widodo',
      status: 'Terjadwal',
    },
  ];

  const mail_agenda = mailSamples.map((item, i) => ({
    id: `seed_surat_${i + 1}_${uid.slice(0, 8)}`,
    ...sanitizeMailPayload(item, uid),
  }));
  const meeting_minutes = minutesSamples.map((item, i) => ({
    id: `seed_notulen_${i + 1}_${uid.slice(0, 8)}`,
    ...sanitizeMinutesPayload(item, uid),
  }));
  const meeting_schedules = scheduleSamples.map((item, i) => ({
    id: `seed_jadwal_${i + 1}_${uid.slice(0, 8)}`,
    ...sanitizeSchedulePayload(item, uid),
  }));

  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/portal/seed', {
    method: 'POST',
    headers,
    body: JSON.stringify({ mail_agenda, meeting_minutes, meeting_schedules }),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Gagal mengisi contoh data koperasi.'));
  await ensurePortalDataLoaded(true);
}

export async function exportPortalBackup(): Promise<Record<string, unknown>> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/portal/data', { headers });
  if (!res.ok) throw new Error(await parseApiError(res, 'Gagal mengunduh cadangan data.'));
  return (await res.json()) as Record<string, unknown>;
}

export async function importPortalBackup(payload: Record<string, unknown>): Promise<{
  settings: boolean;
  records: number;
  attachments: number;
}> {
  const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
  const res = await fetch('/api/portal/import', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseApiError(res, 'Gagal memulihkan cadangan data.'));
  const json = (await res.json()) as {
    imported: { settings: boolean; records: number; attachments: number };
  };
  const loaded = await ensurePortalDataLoaded(true);
  return {
    settings: json.imported?.settings ?? Boolean(loaded.settings),
    records: json.imported?.records ?? 0,
    attachments: json.imported?.attachments ?? 0,
  };
}

