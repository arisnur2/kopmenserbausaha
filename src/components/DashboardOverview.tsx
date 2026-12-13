import { useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Database,
  FileSpreadsheet,
  FileText,
  Mail,
  Plus,
  StickyNote,
  Users,
} from 'lucide-react';
import {
  ASSEMBLY_MEETING_TYPES,
  CooperativeSettings,
  INTERNAL_MEETING_TYPES,
  MailAgendaItem,
  MeetingMinutesItem,
  MeetingScheduleItem,
  NavSection,
  SpecialNoteItem,
} from '../types';
import { seedSampleCooperativeData } from '../services/cooperativeService';
import { formatDateShort } from '../utils/formatters';

interface DashboardOverviewProps {
  uid: string;
  settings: CooperativeSettings;
  mailItems: MailAgendaItem[];
  minutesItems: MeetingMinutesItem[];
  scheduleItems: MeetingScheduleItem[];
  specialNoteItems: SpecialNoteItem[];
  onNavigate: (section: NavSection) => void;
  onQuickCreate: (section: NavSection) => void;
  onSelectMinutes: (meeting: MeetingMinutesItem) => void;
}

const BULAN_IDX_SHORT = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MEI',
  'JUN',
  'JUL',
  'AGU',
  'SEP',
  'OKT',
  'NOV',
  'DES',
];

function splitIsoMonthDay(isoDate: string): { month: string; day: string } {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return { month: '-', day: '--' };
  const [, m, d] = isoDate.split('-').map(Number);
  return {
    month: BULAN_IDX_SHORT[m - 1] ?? '-',
    day: String(d).padStart(2, '0'),
  };
}

export function DashboardOverview({
  uid,
  settings,
  mailItems,
  minutesItems,
  scheduleItems,
  specialNoteItems,
  onNavigate,
  onQuickCreate,
  onSelectMinutes,
}: DashboardOverviewProps) {
  const [seeding, setSeeding] = useState(false);

  const masukCount = mailItems.filter((m) => m.direction === 'masuk').length;
  const keluarCount = mailItems.filter((m) => m.direction === 'keluar').length;
  const disahkanCount = minutesItems.filter((m) => m.status === 'Disahkan').length;
  const upcomingSchedules = scheduleItems.filter(
    (s) => s.status === 'Terjadwal' || s.status === 'Berlangsung'
  );
  const internalMinutesCount = minutesItems.filter((m) =>
    INTERNAL_MEETING_TYPES.includes(m.meetingType)
  ).length;
  const rkRapbCount = minutesItems.filter((m) => m.meetingType === 'Rapat RK & RAPB').length;
  const assemblyCount = minutesItems.filter((m) =>
    ASSEMBLY_MEETING_TYPES.includes(m.meetingType)
  ).length;

  const isAllEmpty =
    mailItems.length === 0 &&
    minutesItems.length === 0 &&
    scheduleItems.length === 0 &&
    specialNoteItems.length === 0;

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedSampleCooperativeData(uid);
    } finally {
      setSeeding(false);
    }
  };

  const mailTotal = Math.max(1, mailItems.length);
  const minutesTotal = Math.max(1, minutesItems.length);

  return (
    <div className="space-y-6">
      {/* Institutional Welcome Banner */}
      <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-semibold text-emerald-800 tracking-wide">
              Sekretariat & Tata Kelola Organisasi
            </p>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-slate-900 leading-tight text-balance">
              {settings.name}
            </h2>
            <p className="mt-2 text-xs text-slate-500 leading-relaxed">
              {settings.legalNumber ? `Badan Hukum ${settings.legalNumber} · ` : ''}
              {settings.address}
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onQuickCreate('surat')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Catat Surat</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickCreate('notulen')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-800" />
              <span>Buat Notulen</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickCreate('jadwal')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-800" />
              <span>Tambah Jadwal</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickCreate('catatan_khusus')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-800" />
              <span>Catatan Khusus</span>
            </button>
          </div>
        </div>
      </section>

      {/* Empty Workspace Helper */}
      {isAllEmpty && (
        <div className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Arsip Digital Koperasi Belum Terisi
            </h3>
            <p className="mt-1 text-xs text-slate-600">
              Mulai catat surat, notulen, atau muat contoh data operasional Koperasi Pacitan untuk langsung meninjau format tabel, lampiran, dan cetak.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Database className="w-3.5 h-3.5" />
            <span>{seeding ? 'Memuat Contoh Data...' : 'Isi Data Contoh Koperasi'}</span>
          </button>
        </div>
      )}

      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('surat')}
          className="text-left bg-white border border-slate-200/90 hover:border-emerald-700/40 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Agenda Surat</span>
            <Mail className="w-4 h-4 text-emerald-800 group-hover:scale-105 transition-transform" />
          </div>
          <p className="mt-2.5 text-3xl font-bold text-slate-900 font-mono-tabular">
            {mailItems.length}
          </p>
          <div className="mt-3 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden flex">
            <div
              className="bg-emerald-700 h-full"
              style={{ width: `${Math.round((masukCount / mailTotal) * 100)}%` }}
            />
            <div
              className="bg-amber-500 h-full"
              style={{ width: `${Math.round((keluarCount / mailTotal) * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 font-mono-tabular">
            {masukCount} masuk · {keluarCount} keluar
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notulen')}
          className="text-left bg-white border border-slate-200/90 hover:border-emerald-700/40 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Notulen Rapat</span>
            <FileText className="w-4 h-4 text-emerald-800 group-hover:scale-105 transition-transform" />
          </div>
          <p className="mt-2.5 text-3xl font-bold text-slate-900 font-mono-tabular">
            {minutesItems.length}
          </p>
          <div className="mt-3 h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className="bg-emerald-700 h-full"
              style={{ width: `${Math.round((disahkanCount / minutesTotal) * 100)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 font-mono-tabular">
            {disahkanCount} disahkan · {minutesItems.length - disahkanCount} draf
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('jadwal')}
          className="text-left bg-white border border-slate-200/90 hover:border-emerald-700/40 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Jadwal Rapat Rutin</span>
            <CalendarClock className="w-4 h-4 text-emerald-800 group-hover:scale-105 transition-transform" />
          </div>
          <p className="mt-2.5 text-3xl font-bold text-slate-900 font-mono-tabular">
            {upcomingSchedules.length}
          </p>
          <p className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-500 font-mono-tabular">
            {scheduleItems.length} total jadwal terdaftar
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('catatan_khusus')}
          className="text-left bg-white border border-slate-200/90 hover:border-emerald-700/40 rounded-xl p-5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Catatan Khusus</span>
            <StickyNote className="w-4 h-4 text-amber-600 group-hover:scale-105 transition-transform" />
          </div>
          <p className="mt-2.5 text-3xl font-bold text-slate-900 font-mono-tabular">
            {specialNoteItems.length}
          </p>
          <p className="mt-3 pt-2.5 border-t border-slate-100 text-xs text-slate-500">
            Memo & arahan sekretariat
          </p>
        </button>
      </div>

      {/* 2-Column Workspace Summary + Forum Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Upcoming Schedules with Calendar Leaf */}
        <div className="lg:col-span-6 bg-white border border-slate-200/90 rounded-xl flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Jadwal Rapat Terdekat
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('jadwal')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950 cursor-pointer"
            >
              <span>Semua Jadwal</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {upcomingSchedules.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                Belum ada jadwal rapat mendatang.
              </div>
            ) : (
              upcomingSchedules.slice(0, 5).map((sch) => {
                const { month, day } = splitIsoMonthDay(sch.scheduledDate);
                return (
                  <div
                    key={sch.id}
                    className="px-5 py-3.5 flex items-center gap-4 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="w-12 h-12 rounded-lg bg-[#EFF5F2] border border-emerald-900/10 flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] font-bold text-emerald-800 leading-none">
                        {month}
                      </span>
                      <span className="text-base font-bold text-slate-900 font-mono-tabular leading-tight mt-0.5">
                        {day}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-emerald-800 truncate">
                        {sch.meetingType} · {sch.frequency}
                      </p>
                      <p className="text-xs font-bold text-slate-900 truncate mt-0.5">
                        {sch.title}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {sch.startTime || '09:00'} WIB · {sch.location}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Recent Activity + Forum Distribution */}
        <div className="lg:col-span-6 flex flex-col gap-5">
          <div className="bg-white border border-slate-200/90 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-slate-900">
                Rekap Forum & Rapat Koperasi
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('rapat_anggota')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950 cursor-pointer"
              >
                <span>RAT & Anggota</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between text-slate-700 mb-1">
                  <span className="font-medium">Rapat Pengurus, Pengawas & Karyawan</span>
                  <span className="font-mono-tabular font-semibold">{internalMinutesCount}</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0B4F3B] rounded-full transition-all"
                    style={{
                      width: `${minutesItems.length ? Math.max(6, Math.round((internalMinutesCount / minutesTotal) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-slate-700 mb-1">
                  <span className="font-medium">Rapat RK & RAPB</span>
                  <span className="font-mono-tabular font-semibold">{rkRapbCount}</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-amber-600 rounded-full transition-all"
                    style={{
                      width: `${minutesItems.length && rkRapbCount ? Math.max(6, Math.round((rkRapbCount / minutesTotal) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-slate-700 mb-1">
                  <span className="font-medium flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-emerald-800" />
                    RAT, RALB & Rapat Anggota
                  </span>
                  <span className="font-mono-tabular font-semibold">{assemblyCount}</span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-700 rounded-full transition-all"
                    style={{
                      width: `${minutesItems.length && assemblyCount ? Math.max(6, Math.round((assemblyCount / minutesTotal) * 100)) : 0}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200/90 rounded-xl flex-1 flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Arsip & Catatan Terbaru
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('notulen')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950 cursor-pointer"
              >
                <span>Semua Notulen</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-slate-100 flex-1">
              {minutesItems.length === 0 && mailItems.length === 0 && specialNoteItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Belum ada arsip notulen, surat, atau catatan khusus.
                </div>
              ) : (
                <>
                  {minutesItems.slice(0, 2).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSelectMinutes(m)}
                      className="w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors cursor-pointer block"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          {m.meetingType}
                        </span>
                        <span className="font-mono-tabular">{formatDateShort(m.meetingDate)}</span>
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-slate-900 truncate">
                        {m.title}
                      </p>
                    </button>
                  ))}
                  {mailItems.slice(0, 1).map((mail) => (
                    <button
                      key={mail.id}
                      type="button"
                      onClick={() => onNavigate('surat')}
                      className="w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors cursor-pointer block"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">
                          {mail.direction === 'masuk' ? 'Surat Masuk' : 'Surat Keluar'} ·{' '}
                          <span className="font-mono-tabular">{mail.agendaNumber}</span>
                        </span>
                        <span className="font-mono-tabular">{formatDateShort(mail.agendaDate)}</span>
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-slate-900 truncate">
                        {mail.subject}
                      </p>
                    </button>
                  ))}
                  {specialNoteItems.slice(0, 1).map((note) => (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => onNavigate('catatan_khusus')}
                      className="w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors cursor-pointer block"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-semibold text-amber-700">
                          Catatan Khusus · {note.authorName}
                        </span>
                        <span className="font-mono-tabular">{formatDateShort(note.noteDate)}</span>
                      </div>
                      <p className="mt-0.5 text-xs font-semibold text-slate-900 truncate">
                        {note.title}
                      </p>
                    </button>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
