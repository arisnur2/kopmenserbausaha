export type MailDirection = 'masuk' | 'keluar';

export type MailCategory =
  | 'Umum'
  | 'Undangan'
  | 'Keuangan'
  | 'Keanggotaan'
  | 'Pemerintah/Dinas'
  | 'Kemitraan'
  | 'Lainnya';

export type MailStatus = 'Baru' | 'Diproses' | 'Selesai' | 'Diarsipkan';

export interface MailAgendaItem {
  id: string;
  direction: MailDirection;
  agendaNumber: string;
  letterNumber: string;
  letterDate: string;
  agendaDate: string;
  senderOrRecipient: string;
  subject: string;
  category: MailCategory;
  disposition?: string;
  status: MailStatus;
  attachmentUrl?: string;
  attachmentName?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MeetingType =
  | 'Rapat Pengurus'
  | 'Rapat Pengawas'
  | 'Rapat Karyawan'
  | 'Rapat Gabungan (Pengurus, Pengawas & Karyawan)'
  | 'Rapat RK & RAPB'
  | 'RAT'
  | 'RALB'
  | 'Rapat Anggota';

export type MinutesStatus = 'Draf' | 'Disahkan';

export interface MeetingMinutesItem {
  id: string;
  meetingType: MeetingType;
  title: string;
  minutesNumber: string;
  meetingDate: string;
  startTime?: string;
  endTime?: string;
  location: string;
  chairperson: string;
  notetaker: string;
  attendeesCount: number;
  quorumTotal?: number;
  attendeesSummary?: string;
  agendaItems?: string;
  discussionSummary?: string;
  decisions?: string;
  budgetWorkPlanSummary?: string;
  status: MinutesStatus;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MeetingAttachmentItem {
  id: string;
  meetingId: string;
  kind: 'photo' | 'file';
  name: string;
  mimeType: string;
  size: number;
  url: string;
  caption?: string;
  ownerId: string;
  createdAt?: unknown;
}

export type ScheduleFrequency =
  | 'Mingguan'
  | 'Bulanan'
  | 'Triwulanan'
  | 'Semesteran'
  | 'Tahunan'
  | 'Insidental';

export type ScheduleStatus = 'Terjadwal' | 'Berlangsung' | 'Selesai' | 'Ditunda';

export interface MeetingScheduleItem {
  id: string;
  title: string;
  meetingType: MeetingType;
  frequency: ScheduleFrequency;
  scheduledDate: string;
  startTime?: string;
  endTime?: string;
  location: string;
  participants?: string;
  agenda?: string;
  picName?: string;
  status: ScheduleStatus;
  linkedMinutesId?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CooperativeSettings {
  id: string;
  name: string;
  legalNumber?: string;
  address: string;
  phone?: string;
  email?: string;
  ketuaName?: string;
  ketua2Name?: string;
  sekretarisName?: string;
  bendaharaName?: string;
  anggotaPengurusName?: string;
  pengawasName?: string;
  anggotaPengawas1Name?: string;
  anggotaPengawas2Name?: string;
  ownerId: string;
  updatedAt?: unknown;
}

export interface SpecialNoteItem {
  id: string;
  noteDate: string;
  title: string;
  content: string;
  authorName: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CooperativeDocCategory =
  | 'AD ART'
  | 'Peraturan Khusus'
  | 'SOP'
  | 'SK'
  | 'Tupoksi'
  | 'Perjanjian Kerja'
  | 'Data Umum'
  | 'Materi Presentasi'
  | 'Data RAT'
  | 'Data RK RAPB'
  | 'Data Rapat Pengurus / Pengawas'
  | 'Rapat Anggota'
  | 'Rekruitmen Karyawan'
  | 'Data Karyawan';

export const COOPERATIVE_DOC_CATEGORIES: CooperativeDocCategory[] = [
  'AD ART',
  'Peraturan Khusus',
  'SOP',
  'SK',
  'Tupoksi',
  'Perjanjian Kerja',
  'Data Umum',
  'Materi Presentasi',
  'Data RAT',
  'Data RK RAPB',
  'Data Rapat Pengurus / Pengawas',
  'Rapat Anggota',
  'Rekruitmen Karyawan',
  'Data Karyawan',
];

export const RECRUITMENT_JOB_TYPES = [
  'Staf Administrasi & Umum',
  'Akuntansi & Keuangan',
  'Kasir / Pramuniaga',
  'Staf Simpan Pinjam',
  'Marketing / AO Lapangan',
  'Gudang & Logistik',
  'Driver / Kurir',
  'Keamanan / Kebersihan',
  'Lainnya',
] as const;

export interface CooperativeDocumentItem {
  id: string;
  category: CooperativeDocCategory;
  docYear?: number;
  docNumber?: string;
  jobType?: string;
  folderName?: string;
  title: string;
  docDate: string;
  description?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  fileUrl: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NavSection =
  | 'ringkasan'
  | 'surat'
  | 'notulen'
  | 'jadwal'
  | 'rk_rapb'
  | 'rapat_anggota'
  | 'catatan_khusus'
  | 'profil'
  | 'data_ad_art'
  | 'data_peraturan_khusus'
  | 'data_sop'
  | 'data_sk'
  | 'data_tupoksi'
  | 'data_perjanjian_kerja'
  | 'data_umum'
  | 'data_materi_presentasi'
  | 'data_rat'
  | 'data_rk_rapb'
  | 'data_rapat_pengurus_pengawas'
  | 'data_rapat_anggota'
  | 'data_rekruitmen_karyawan'
  | 'data_karyawan';

export const MEETING_TYPES: MeetingType[] = [
  'Rapat Pengurus',
  'Rapat Pengawas',
  'Rapat Karyawan',
  'Rapat Gabungan (Pengurus, Pengawas & Karyawan)',
  'Rapat RK & RAPB',
  'RAT',
  'RALB',
  'Rapat Anggota',
];

export const INTERNAL_MEETING_TYPES: MeetingType[] = [
  'Rapat Pengurus',
  'Rapat Pengawas',
  'Rapat Karyawan',
  'Rapat Gabungan (Pengurus, Pengawas & Karyawan)',
];

export const ASSEMBLY_MEETING_TYPES: MeetingType[] = [
  'RAT',
  'RALB',
  'Rapat Anggota',
];

export const MAIL_CATEGORIES: MailCategory[] = [
  'Umum',
  'Undangan',
  'Keuangan',
  'Keanggotaan',
  'Pemerintah/Dinas',
  'Kemitraan',
  'Lainnya',
];

export const MAIL_STATUSES: MailStatus[] = ['Baru', 'Diproses', 'Selesai', 'Diarsipkan'];

export const SCHEDULE_FREQUENCIES: ScheduleFrequency[] = [
  'Mingguan',
  'Bulanan',
  'Triwulanan',
  'Semesteran',
  'Tahunan',
  'Insidental',
];

export const SCHEDULE_STATUSES: ScheduleStatus[] = [
  'Terjadwal',
  'Berlangsung',
  'Selesai',
  'Ditunda',
];

