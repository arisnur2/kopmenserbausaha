import React, { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Briefcase,
  Building2,
  CalendarClock,
  ClipboardList,
  FileBadge,
  FileSignature,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  KeyRound,
  Landmark,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Mail,
  Menu,
  Plus,
  Presentation,
  RefreshCw,
  Scale,
  StickyNote,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  ASSEMBLY_MEETING_TYPES,
  CooperativeDocCategory,
  CooperativeDocumentItem,
  CooperativeSettings,
  MailAgendaItem,
  MeetingMinutesItem,
  MeetingScheduleItem,
  MeetingType,
  NavSection,
  SpecialNoteItem,
} from './types';
import {
  DEFAULT_SETTINGS,
  resetPortalDataCache,
  startPortalAutoSync,
  subscribeCooperativeDocuments,
  subscribeCooperativeSettings,
  subscribeMailAgenda,
  subscribeMeetingMinutes,
  subscribeMeetingSchedules,
  subscribeSpecialNotes,
  syncPortalDataNow,
} from './services/cooperativeService';
import { PortalSessionInfo, setPortalSession } from './services/portalSession';
import { CooperativeLogo } from './components/CooperativeLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { DashboardOverview } from './components/DashboardOverview';
import { MailAgendaView } from './components/MailAgendaView';
import { MeetingMinutesView } from './components/MeetingMinutesView';
import { MeetingScheduleView } from './components/MeetingScheduleView';
import { SpecialNotesView } from './components/SpecialNotesView';
import { ProfileSettingsView } from './components/ProfileSettingsView';
import { CooperativeDataView } from './components/CooperativeDataView';
import { formatDateLong, todayIsoDate } from './utils/formatters';

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'ringkasan', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'surat', label: 'Agenda Surat', icon: Mail },
  { id: 'notulen', label: 'Notulen Rapat', icon: FileText },
  { id: 'jadwal', label: 'Jadwal Rapat Rutin', icon: CalendarClock },
  { id: 'rk_rapb', label: 'RK & RAPB', icon: FileSpreadsheet },
  { id: 'rapat_anggota', label: 'RAT, RALB & Anggota', icon: Users },
  { id: 'catatan_khusus', label: 'Catatan Khusus', icon: StickyNote },
  { id: 'profil', label: 'Profil Koperasi', icon: Building2 },
];

type DataNavSection =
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

const DATA_NAV_ITEMS: {
  id: DataNavSection;
  label: string;
  category: CooperativeDocCategory;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'data_ad_art', label: 'AD ART', category: 'AD ART', icon: BookOpen },
  {
    id: 'data_peraturan_khusus',
    label: 'Peraturan Khusus',
    category: 'Peraturan Khusus',
    icon: Scale,
  },
  { id: 'data_sop', label: 'SOP', category: 'SOP', icon: ClipboardList },
  { id: 'data_sk', label: 'SK', category: 'SK', icon: FileBadge },
  { id: 'data_tupoksi', label: 'Tupoksi', category: 'Tupoksi', icon: ListChecks },
  {
    id: 'data_perjanjian_kerja',
    label: 'Perjanjian Kerja',
    category: 'Perjanjian Kerja',
    icon: FileSignature,
  },
  { id: 'data_umum', label: 'Data Umum', category: 'Data Umum', icon: FolderOpen },
  {
    id: 'data_materi_presentasi',
    label: 'Materi Presentasi',
    category: 'Materi Presentasi',
    icon: Presentation,
  },
  { id: 'data_rat', label: 'Data RAT', category: 'Data RAT', icon: Award },
  {
    id: 'data_rk_rapb',
    label: 'Data RK RAPB',
    category: 'Data RK RAPB',
    icon: BarChart3,
  },
  {
    id: 'data_rapat_pengurus_pengawas',
    label: 'Data Rapat Pengurus / Pengawas',
    category: 'Data Rapat Pengurus / Pengawas',
    icon: Briefcase,
  },
  {
    id: 'data_rapat_anggota',
    label: 'Rapat Anggota',
    category: 'Rapat Anggota',
    icon: Users,
  },
  {
    id: 'data_rekruitmen_karyawan',
    label: 'Rekruitmen Karyawan',
    category: 'Rekruitmen Karyawan',
    icon: UserPlus,
  },
  {
    id: 'data_karyawan',
    label: 'Data Karyawan',
    category: 'Data Karyawan',
    icon: UserCheck,
  },
];

const DATA_CATEGORY_BY_SECTION: Record<DataNavSection, CooperativeDocCategory> = {
  data_ad_art: 'AD ART',
  data_peraturan_khusus: 'Peraturan Khusus',
  data_sop: 'SOP',
  data_sk: 'SK',
  data_tupoksi: 'Tupoksi',
  data_perjanjian_kerja: 'Perjanjian Kerja',
  data_umum: 'Data Umum',
  data_materi_presentasi: 'Materi Presentasi',
  data_rat: 'Data RAT',
  data_rk_rapb: 'Data RK RAPB',
  data_rapat_pengurus_pengawas: 'Data Rapat Pengurus / Pengawas',
  data_rapat_anggota: 'Rapat Anggota',
  data_rekruitmen_karyawan: 'Rekruitmen Karyawan',
  data_karyawan: 'Data Karyawan',
};

const isDataSection = (section: NavSection): section is DataNavSection =>
  section in DATA_CATEGORY_BY_SECTION;

const SECTION_TITLES: Record<NavSection, string> = {
  ringkasan: 'Ringkasan Sekretariat',
  surat: 'Agenda Surat Masuk & Keluar',
  notulen: 'Notulen Rapat Pengurus, Pengawas & Karyawan',
  jadwal: 'Jadwal Rapat Rutin & Agenda Koperasi',
  rk_rapb: 'Rapat Rencana Kerja & RAPB',
  rapat_anggota: 'Rapat Anggota (RAT, RALB & Rapat Anggota)',
  catatan_khusus: 'Catatan Khusus Koperasi',
  profil: 'Profil & Kop Surat Koperasi',
  data_ad_art: 'Data Koperasi — AD ART',
  data_peraturan_khusus: 'Data Koperasi — Peraturan Khusus',
  data_sop: 'Data Koperasi — Standar Operasional Prosedur (SOP)',
  data_sk: 'Data Koperasi — Surat Keputusan (SK)',
  data_tupoksi: 'Data Koperasi — Tugas Pokok dan Fungsi (Tupoksi)',
  data_perjanjian_kerja: 'Data Koperasi — Perjanjian Kerja',
  data_umum: 'Data Koperasi — Data Umum',
  data_materi_presentasi: 'Data Koperasi — Materi Presentasi',
  data_rat: 'Data Koperasi — Data RAT',
  data_rk_rapb: 'Data Koperasi — Data RK RAPB',
  data_rapat_pengurus_pengawas: 'Data Koperasi — Data Rapat Pengurus / Pengawas',
  data_rapat_anggota: 'Data Koperasi — Rapat Anggota',
  data_rekruitmen_karyawan: 'Data Koperasi — Rekruitmen Karyawan',
  data_karyawan: 'Data Koperasi — Data Karyawan',
};

function WorkspaceApp() {
  const [session, setSession] = useState<PortalSessionInfo | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>('ringkasan');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Server synchronized cooperative data
  const [settings, setSettings] = useState<CooperativeSettings>(DEFAULT_SETTINGS);
  const [mailItems, setMailItems] = useState<MailAgendaItem[]>([]);
  const [minutesItems, setMinutesItems] = useState<MeetingMinutesItem[]>([]);
  const [scheduleItems, setScheduleItems] = useState<MeetingScheduleItem[]>([]);
  const [specialNoteItems, setSpecialNoteItems] = useState<SpecialNoteItem[]>([]);
  const [docItems, setDocItems] = useState<CooperativeDocumentItem[]>([]);

  // Modal & detail navigation triggers
  const [openCreateMail, setOpenCreateMail] = useState(false);
  const [openCreateMinutes, setOpenCreateMinutes] = useState(false);
  const [openCreateSchedule, setOpenCreateSchedule] = useState(false);
  const [openCreateNote, setOpenCreateNote] = useState(false);
  const [openCreateDoc, setOpenCreateDoc] = useState(false);
  const [selectedMinutesId, setSelectedMinutesId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState(false);

  // Prefill from Schedule -> Convert to Minutes
  const [prefillMinutes, setPrefillMinutes] = useState<{
    type?: MeetingType | null;
    title?: string;
    date?: string;
    location?: string;
    agenda?: string;
  }>({});

  const uid = session
    ? session.role === 'admin'
      ? 'admin_koperasi'
      : `portal_${session.userId}`
    : '';
  const isAdmin = session?.role === 'admin';
  const sessionToken = session?.token || '';

  useEffect(() => {
    if (!uid || !sessionToken) return;

    const unsubSettings = subscribeCooperativeSettings(uid, setSettings);
    const unsubMail = subscribeMailAgenda(uid, isAdmin, setMailItems);
    const unsubMinutes = subscribeMeetingMinutes(uid, isAdmin, setMinutesItems);
    const unsubSchedules = subscribeMeetingSchedules(uid, isAdmin, setScheduleItems);
    const unsubNotes = subscribeSpecialNotes(uid, isAdmin, setSpecialNoteItems);
    const unsubDocs = subscribeCooperativeDocuments(uid, isAdmin, setDocItems);
    const stopAutoSync = startPortalAutoSync({
      intervalMs: 20_000,
      onUnauthorized: () => {
        resetPortalDataCache();
        setPortalSession(null);
        setSession(null);
      },
    });

    return () => {
      unsubSettings();
      unsubMail();
      unsubMinutes();
      unsubSchedules();
      unsubNotes();
      unsubDocs();
      stopAutoSync();
    };
  }, [uid, isAdmin, sessionToken]);

  if (!session) {
    return (
      <AuthGate
        onPortalSignedIn={(nextSession) => {
          setPortalSession(nextSession);
          setSession(nextSession);
        }}
      />
    );
  }

  const handleSignOut = () => {
    resetPortalDataCache();
    setPortalSession(null);
    setSession(null);
  };

  const activeAccountLabel =
    session.role === 'admin' ? 'Admin Koperasi' : session.userId || 'Koperasi';

  const navigateTo = (section: NavSection) => {
    setActiveSection(section);
    setSelectedMinutesId(null);
    setPrefillMinutes({});
    setOpenCreateDoc(false);
    setMobileMenuOpen(false);
  };

  const handleOpenMinutesFromOverview = (meeting: MeetingMinutesItem) => {
    if (meeting.meetingType === 'Rapat RK & RAPB') {
      setActiveSection('rk_rapb');
    } else if (ASSEMBLY_MEETING_TYPES.includes(meeting.meetingType)) {
      setActiveSection('rapat_anggota');
    } else {
      setActiveSection('notulen');
    }
    setSelectedMinutesId(meeting.id);
  };

  const handleCreateMinutesFromSchedule = (schedule: MeetingScheduleItem) => {
    if (schedule.meetingType === 'Rapat RK & RAPB') {
      setActiveSection('rk_rapb');
    } else if (ASSEMBLY_MEETING_TYPES.includes(schedule.meetingType)) {
      setActiveSection('rapat_anggota');
    } else {
      setActiveSection('notulen');
    }
    setSelectedMinutesId(null);
    setPrefillMinutes({
      type: schedule.meetingType,
      title: schedule.title,
      date: schedule.scheduledDate,
      location: schedule.location,
      agenda: schedule.agenda,
    });
    setOpenCreateMinutes(true);
  };

  const handleQuickCreateFromDashboard = (section: NavSection) => {
    setActiveSection(section);
    setSelectedMinutesId(null);
    setPrefillMinutes({});
    if (section === 'surat') setOpenCreateMail(true);
    else if (section === 'jadwal') setOpenCreateSchedule(true);
    else if (section === 'catatan_khusus') setOpenCreateNote(true);
    else if (isDataSection(section)) setOpenCreateDoc(true);
    else if (section === 'notulen' || section === 'rk_rapb' || section === 'rapat_anggota') {
      setOpenCreateMinutes(true);
    }
  };

  const handleHeaderPrimaryAction = () => {
    if (activeSection === 'surat') {
      setOpenCreateMail(true);
      return;
    }
    if (activeSection === 'jadwal') {
      setOpenCreateSchedule(true);
      return;
    }
    if (activeSection === 'catatan_khusus') {
      setOpenCreateNote(true);
      return;
    }
    if (isDataSection(activeSection)) {
      setOpenCreateDoc(true);
      return;
    }
    if (
      activeSection === 'notulen' ||
      activeSection === 'rk_rapb' ||
      activeSection === 'rapat_anggota'
    ) {
      setPrefillMinutes({});
      setOpenCreateMinutes(true);
      return;
    }
    setActiveSection('surat');
    setOpenCreateMail(true);
  };

  const headerCtaLabel = isDataSection(activeSection)
    ? 'Upload Dokumen'
    : activeSection === 'jadwal'
      ? 'Tambah Jadwal'
      : activeSection === 'catatan_khusus'
        ? 'Tambah Catatan'
        : activeSection === 'notulen' ||
            activeSection === 'rk_rapb' ||
            activeSection === 'rapat_anggota'
          ? 'Buat Notulen'
          : 'Catat Surat';

  return (
    <div className="min-h-screen bg-[#F5F7F6] flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#0B2E24] text-emerald-50 border-r border-[#08221A]">
        <div className="h-16 px-5 border-b border-white/10 flex items-center gap-3 shrink-0">
          <CooperativeLogo className="w-8 h-8 shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-white tracking-tight truncate">
              KKSU Pacitan
            </p>
            <p className="text-[10px] text-emerald-200/75 truncate">
              Koperasi Serba Usaha
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTo(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-emerald-700/80 text-white font-semibold shadow-sm'
                    : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-300' : 'text-emerald-200/75'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}

          <div className="pt-3 mt-3 border-t border-white/10">
            <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/75">
              Data
            </p>
            <div className="space-y-1">
              {DATA_NAV_ITEMS.map((item, idx) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-emerald-700/80 text-white font-semibold shadow-sm'
                        : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-300' : 'text-emerald-200/75'}`} />
                    <span className="truncate">
                      {idx + 1}. {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="p-4 border-t border-white/10 bg-[#08221A]/60 space-y-2">
          <div className="flex items-center gap-2 text-xs text-emerald-100/90">
            <Landmark className="w-4 h-4 text-amber-300 shrink-0" />
            <div className="min-w-0">
              <p className="truncate font-medium">{activeAccountLabel}</p>
              <p className="text-[10px] text-emerald-300/75">
                {isAdmin ? 'Admin Koperasi' : 'Akun Koperasi'}
              </p>
            </div>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigateTo('profil')}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-amber-200 bg-white/5 hover:bg-white/15 border border-white/15 rounded-lg transition-colors cursor-pointer"
            >
              <KeyRound className="w-3 h-3" />
              <span>Ubah User ID & Password</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-emerald-100 bg-white/5 hover:bg-white/15 border border-white/15 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar Akun</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0B2E24] text-emerald-50 h-full flex flex-col border-r border-[#08221A] z-10">
            <div className="h-16 px-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CooperativeLogo className="w-8 h-8 shrink-0" />
                <span className="text-sm font-bold text-white">KKSU Pacitan</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-emerald-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-700/80 text-white font-semibold'
                        : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-300' : 'text-emerald-200/75'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}

              <div className="pt-3 mt-3 border-t border-white/10">
                <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/75">
                  Data
                </p>
                <div className="space-y-1">
                  {DATA_NAV_ITEMS.map((item, idx) => {
                    const Icon = item.icon;
                    const active = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigateTo(item.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-emerald-700/80 text-white font-semibold'
                            : 'text-emerald-100/80 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-amber-300' : 'text-emerald-200/75'}`} />
                        <span>
                          {idx + 1}. {item.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </nav>
            <div className="p-4 border-t border-white/10 bg-[#08221A]/60 space-y-2">
              <p className="text-xs text-emerald-100/90 truncate">
                {activeAccountLabel}
              </p>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => navigateTo('profil')}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-amber-200 bg-white/5 border border-white/15 rounded-lg"
                >
                  <KeyRound className="w-3 h-3" />
                  <span>Ubah User ID & Password</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-emerald-100 bg-white/5 border border-white/15 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Akun</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="no-print h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200/90 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 truncate hidden sm:block">
                Koperasi Konsumen Serba Usaha Pacitan · {formatDateLong(todayIsoDate())}
              </p>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 truncate">
                {SECTION_TITLES[activeSection]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={syncing}
              onClick={async () => {
                setSyncing(true);
                setSyncFeedback(false);
                try {
                  const res = await syncPortalDataNow();
                  if (res.unauthorized) {
                    handleSignOut();
                    return;
                  }
                  if (res.ok) {
                    setSyncFeedback(true);
                    setTimeout(() => setSyncFeedback(false), 2000);
                  }
                } finally {
                  setSyncing(false);
                }
              }}
              title="Sinkronkan data terbaru dari server"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-emerald-800 ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {syncing ? 'Menyinkronkan...' : syncFeedback ? 'Tersinkron' : 'Sinkronkan'}
              </span>
            </button>

            {activeSection !== 'profil' && (
              <button
                type="button"
                onClick={handleHeaderPrimaryAction}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{headerCtaLabel}</span>
              </button>
            )}
          </div>
        </header>

        {/* Viewport Container */}
        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeSection === 'ringkasan' && (
            <DashboardOverview
              uid={uid}
              settings={settings}
              mailItems={mailItems}
              minutesItems={minutesItems}
              scheduleItems={scheduleItems}
              specialNoteItems={specialNoteItems}
              onNavigate={navigateTo}
              onQuickCreate={handleQuickCreateFromDashboard}
              onSelectMinutes={handleOpenMinutesFromOverview}
            />
          )}

          {activeSection === 'surat' && (
            <MailAgendaView
              uid={uid}
              items={mailItems}
              settings={settings}
              showCreateModal={openCreateMail}
              onOpenCreateModal={() => setOpenCreateMail(true)}
              onCloseCreateModal={() => setOpenCreateMail(false)}
            />
          )}

          {activeSection === 'notulen' && (
            <MeetingMinutesView
              uid={uid}
              isAdmin={isAdmin}
              items={minutesItems}
              settings={settings}
              scope="internal"
              prefillType={prefillMinutes.type}
              prefillTitle={prefillMinutes.title}
              prefillDate={prefillMinutes.date}
              prefillLocation={prefillMinutes.location}
              prefillAgenda={prefillMinutes.agenda}
              showCreateModal={openCreateMinutes}
              selectedMeetingId={selectedMinutesId}
              onSelectMeetingId={setSelectedMinutesId}
              onOpenCreateModal={() => setOpenCreateMinutes(true)}
              onCloseCreateModal={() => {
                setOpenCreateMinutes(false);
                setPrefillMinutes({});
              }}
            />
          )}

          {activeSection === 'jadwal' && (
            <MeetingScheduleView
              uid={uid}
              items={scheduleItems}
              settings={settings}
              showCreateModal={openCreateSchedule}
              onOpenCreateModal={() => setOpenCreateSchedule(true)}
              onCloseCreateModal={() => setOpenCreateSchedule(false)}
              onCreateMinutesFromSchedule={handleCreateMinutesFromSchedule}
            />
          )}

          {activeSection === 'rk_rapb' && (
            <MeetingMinutesView
              uid={uid}
              isAdmin={isAdmin}
              items={minutesItems}
              settings={settings}
              scope="rk_rapb"
              prefillType={prefillMinutes.type}
              prefillTitle={prefillMinutes.title}
              prefillDate={prefillMinutes.date}
              prefillLocation={prefillMinutes.location}
              prefillAgenda={prefillMinutes.agenda}
              showCreateModal={openCreateMinutes}
              selectedMeetingId={selectedMinutesId}
              onSelectMeetingId={setSelectedMinutesId}
              onOpenCreateModal={() => setOpenCreateMinutes(true)}
              onCloseCreateModal={() => {
                setOpenCreateMinutes(false);
                setPrefillMinutes({});
              }}
            />
          )}

          {activeSection === 'rapat_anggota' && (
            <MeetingMinutesView
              uid={uid}
              isAdmin={isAdmin}
              items={minutesItems}
              settings={settings}
              scope="assembly"
              prefillType={prefillMinutes.type}
              prefillTitle={prefillMinutes.title}
              prefillDate={prefillMinutes.date}
              prefillLocation={prefillMinutes.location}
              prefillAgenda={prefillMinutes.agenda}
              showCreateModal={openCreateMinutes}
              selectedMeetingId={selectedMinutesId}
              onSelectMeetingId={setSelectedMinutesId}
              onOpenCreateModal={() => setOpenCreateMinutes(true)}
              onCloseCreateModal={() => {
                setOpenCreateMinutes(false);
                setPrefillMinutes({});
              }}
            />
          )}

          {activeSection === 'catatan_khusus' && (
            <SpecialNotesView
              uid={uid}
              defaultAuthorName={
                settings.sekretarisName ||
                (isAdmin ? 'Admin Koperasi' : session.userId) ||
                ''
              }
              items={specialNoteItems}
              settings={settings}
              showCreateModal={openCreateNote}
              onOpenCreateModal={() => setOpenCreateNote(true)}
              onCloseCreateModal={() => setOpenCreateNote(false)}
            />
          )}

          {activeSection === 'profil' && (
            <ProfileSettingsView
              uid={uid}
              isAdmin={isAdmin}
              settings={settings}
              onUpdated={setSettings}
              onSessionUpdated={(nextSession) => {
                setPortalSession(nextSession);
                setSession(nextSession);
              }}
            />
          )}

          {isDataSection(activeSection) && (
            <CooperativeDataView
              key={activeSection}
              uid={uid}
              category={DATA_CATEGORY_BY_SECTION[activeSection]}
              items={docItems}
              settings={settings}
              showCreateModal={openCreateDoc}
              onOpenCreateModal={() => setOpenCreateDoc(true)}
              onCloseCreateModal={() => setOpenCreateDoc(false)}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
