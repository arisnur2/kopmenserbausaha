import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Download,
  FileSpreadsheet,
  FileText,
  FileUp,
  ImagePlus,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ASSEMBLY_MEETING_TYPES,
  CooperativeSettings,
  INTERNAL_MEETING_TYPES,
  MEETING_TYPES,
  MeetingAttachmentItem,
  MeetingMinutesItem,
  MeetingType,
  MinutesStatus,
} from '../types';
import {
  addMeetingAttachment,
  deleteMeetingAttachment,
  deleteMeetingMinutes,
  saveMeetingMinutes,
  subscribeMeetingAttachments,
} from '../services/cooperativeService';
import { formatBytes, formatDateLong, formatDateShort, todayIsoDate } from '../utils/formatters';
import { exportMinutesToPdf, exportMinutesToWord } from '../utils/exportMinutes';
import { deleteFileFromServer, uploadFileToServer } from '../utils/uploadHelper';
import { KopSuratHeader } from './KopSuratHeader';

export type MinutesScopeMode = 'internal' | 'rk_rapb' | 'assembly';

interface MeetingMinutesViewProps {
  uid: string;
  isAdmin?: boolean;
  items: MeetingMinutesItem[];
  settings: CooperativeSettings;
  scope: MinutesScopeMode;
  prefillType?: MeetingType | null;
  prefillTitle?: string;
  prefillDate?: string;
  prefillLocation?: string;
  prefillAgenda?: string;
  showCreateModal: boolean;
  selectedMeetingId: string | null;
  onSelectMeetingId: (id: string | null) => void;
  onOpenCreateModal: () => void;
  onCloseCreateModal: () => void;
}

export function MeetingMinutesView({
  uid,
  isAdmin = false,
  items,
  settings,
  scope,
  prefillType,
  prefillTitle,
  prefillDate,
  prefillLocation,
  prefillAgenda,
  showCreateModal,
  selectedMeetingId,
  onSelectMeetingId,
  onOpenCreateModal,
  onCloseCreateModal,
}: MeetingMinutesViewProps) {

  const allowedTypes: MeetingType[] = useMemo(() => {
    if (scope === 'rk_rapb') return ['Rapat RK & RAPB'];
    if (scope === 'assembly') return ASSEMBLY_MEETING_TYPES;
    return INTERNAL_MEETING_TYPES;
  }, [scope]);

  const [typeFilter, setTypeFilter] = useState<'all' | MeetingType>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Form modal states
  const [editingItem, setEditingItem] = useState<MeetingMinutesItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [meetingType, setMeetingType] = useState<MeetingType>(allowedTypes[0]);
  const [title, setTitle] = useState('');
  const [minutesNumber, setMinutesNumber] = useState('');
  const [meetingDate, setMeetingDate] = useState(todayIsoDate());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('12:00');
  const [location, setLocation] = useState('Ruang Rapat KKSU Pacitan');
  const [chairperson, setChairperson] = useState(settings.ketuaName || '');
  const [notetaker, setNotetaker] = useState(settings.sekretarisName || '');
  const [attendeesCount, setAttendeesCount] = useState('12');
  const [quorumTotal, setQuorumTotal] = useState('');
  const [attendeesSummary, setAttendeesSummary] = useState('');
  const [agendaItems, setAgendaItems] = useState('');
  const [discussionSummary, setDiscussionSummary] = useState('');
  const [budgetWorkPlanSummary, setBudgetWorkPlanSummary] = useState('');
  const [decisions, setDecisions] = useState('');
  const [status, setStatus] = useState<MinutesStatus>('Draf');

  // Detail & Attachment states
  const [attachments, setAttachments] = useState<MeetingAttachmentItem[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [attachmentCaption, setAttachmentCaption] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [exportingType, setExportingType] = useState<'word' | 'pdf' | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<MeetingAttachmentItem | null>(null);

  const scopedItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!allowedTypes.includes(item.meetingType)) return false;
      if (typeFilter !== 'all' && item.meetingType !== typeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.minutesNumber.toLowerCase().includes(q) ||
        item.chairperson.toLowerCase().includes(q) ||
        (item.decisions || '').toLowerCase().includes(q) ||
        (item.discussionSummary || '').toLowerCase().includes(q)
      );
    });
  }, [items, allowedTypes, typeFilter, searchQuery]);

  const selectedMeeting = useMemo(
    () => items.find((m) => m.id === selectedMeetingId) || null,
    [items, selectedMeetingId]
  );

  // Subscribe to attachments only for the active selected meeting
  useEffect(() => {
    if (!selectedMeetingId) {
      setAttachments([]);
      return;
    }
    const unsub = subscribeMeetingAttachments(
      selectedMeetingId,
      uid,
      isAdmin,
      (rows) => setAttachments(rows)
    );
    return () => unsub();
  }, [selectedMeetingId, uid, isAdmin]);

  // Pre-fill when opening create modal from schedule or navigation CTA
  useEffect(() => {
    if (showCreateModal && !editingItem) {
      const nextType =
        prefillType && allowedTypes.includes(prefillType)
          ? prefillType
          : allowedTypes[0];
      const nextNum = items.length + 1;
      const monthRoman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][
        new Date().getMonth()
      ];
      setMeetingType(nextType);
      setTitle(prefillTitle || '');
      setMinutesNumber(
        `NOT/${String(nextNum).padStart(3, '0')}/KKSU-PCT/${monthRoman}/${new Date().getFullYear()}`
      );
      setMeetingDate(prefillDate || todayIsoDate());
      setStartTime('09:00');
      setEndTime('12:00');
      setLocation(prefillLocation || 'Ruang Rapat KKSU Pacitan');
      setChairperson(settings.ketuaName || '');
      setNotetaker(settings.sekretarisName || '');
      setAttendeesCount(scope === 'assembly' ? '120' : '12');
      setQuorumTotal(scope === 'assembly' ? '150' : '');
      setAttendeesSummary('');
      setAgendaItems(prefillAgenda || '');
      setDiscussionSummary('');
      setBudgetWorkPlanSummary('');
      setDecisions('');
      setStatus('Draf');
      setFormError(null);
    }
  }, [
    showCreateModal,
    editingItem,
    allowedTypes,
    prefillType,
    prefillTitle,
    prefillDate,
    prefillLocation,
    prefillAgenda,
    items.length,
    settings.ketuaName,
    settings.sekretarisName,
    scope,
  ]);

  const isModalOpen = showCreateModal || editingItem !== null;

  const openEdit = (item: MeetingMinutesItem) => {
    setEditingItem(item);
    setMeetingType(item.meetingType);
    setTitle(item.title);
    setMinutesNumber(item.minutesNumber);
    setMeetingDate(item.meetingDate);
    setStartTime(item.startTime || '09:00');
    setEndTime(item.endTime || '12:00');
    setLocation(item.location);
    setChairperson(item.chairperson);
    setNotetaker(item.notetaker);
    setAttendeesCount(String(item.attendeesCount));
    setQuorumTotal(item.quorumTotal ? String(item.quorumTotal) : '');
    setAttendeesSummary(item.attendeesSummary || '');
    setAgendaItems(item.agendaItems || '');
    setDiscussionSummary(item.discussionSummary || '');
    setBudgetWorkPlanSummary(item.budgetWorkPlanSummary || '');
    setDecisions(item.decisions || '');
    setStatus(item.status);
    setFormError(null);
  };

  const closeModal = () => {
    setEditingItem(null);
    onCloseCreateModal();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !minutesNumber.trim() || !location.trim() || !chairperson.trim() || !notetaker.trim()) {
      setFormError('Judul rapat, nomor notulen, tempat, pimpinan rapat, dan notulis wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const savedId = await saveMeetingMinutes(
        uid,
        {
          meetingType,
          title: title.trim(),
          minutesNumber: minutesNumber.trim(),
          meetingDate,
          startTime: startTime.trim() || undefined,
          endTime: endTime.trim() || undefined,
          location: location.trim(),
          chairperson: chairperson.trim(),
          notetaker: notetaker.trim(),
          attendeesCount: Number(attendeesCount) || 0,
          quorumTotal: quorumTotal ? Number(quorumTotal) : undefined,
          attendeesSummary: attendeesSummary.trim() || undefined,
          agendaItems: agendaItems.trim() || undefined,
          discussionSummary: discussionSummary.trim() || undefined,
          budgetWorkPlanSummary: budgetWorkPlanSummary.trim() || undefined,
          decisions: decisions.trim() || undefined,
          status,
        },
        editingItem
      );
      closeModal();
      onSelectMeetingId(savedId);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan notulen rapat.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAttachments = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'photo' | 'file'
  ) => {
    if (!selectedMeeting) return;
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setUploadError(null);
    if (kind === 'photo') setUploadingPhoto(true);
    else setUploadingFile(true);

    try {
      for (const file of files) {
        const uploaded = await uploadFileToServer(file);
        await addMeetingAttachment(uid, selectedMeeting.id, {
          kind,
          name: uploaded.name,
          mimeType: uploaded.mimeType,
          size: uploaded.size,
          url: uploaded.url,
          caption: attachmentCaption.trim() || undefined,
        });
      }
      setAttachmentCaption('');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengunggah lampiran.');
    } finally {
      setUploadingPhoto(false);
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleDeleteAttachment = async (att: MeetingAttachmentItem) => {
    if (!selectedMeeting) return;
    await deleteMeetingAttachment(selectedMeeting.id, att.id);
    await deleteFileFromServer(att.url);
  };

  const handleDeleteMeeting = async (item: MeetingMinutesItem) => {
    await deleteMeetingMinutes(item.id);
    if (selectedMeetingId === item.id) {
      onSelectMeetingId(null);
    }
  };

  const handleExportWord = async () => {
    if (!selectedMeeting) return;
    setExportingType('word');
    try {
      await exportMinutesToWord(selectedMeeting, attachments, settings);
    } finally {
      setExportingType(null);
    }
  };

  const handleExportPdf = async () => {
    if (!selectedMeeting) return;
    setExportingType('pdf');
    try {
      await exportMinutesToPdf(selectedMeeting, attachments, settings);
    } finally {
      setExportingType(null);
    }
  };

  const photos = attachments.filter((a) => a.kind === 'photo');
  const docFiles = attachments.filter((a) => a.kind === 'file');

  // --- DETAIL VIEW (with Upload Foto/File, Ekspor Word, Ekspor PDF, Cetak) ---
  if (selectedMeeting) {
    const canEdit = isAdmin || selectedMeeting.status !== 'Disahkan';
    const quorumPercent =
      selectedMeeting.quorumTotal && selectedMeeting.quorumTotal > 0
        ? Math.round((selectedMeeting.attendeesCount / selectedMeeting.quorumTotal) * 100)
        : null;

    return (
      <div className="space-y-5">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
          <button
            type="button"
            onClick={() => onSelectMeetingId(null)}
            className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Daftar Notulen</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportWord}
              disabled={exportingType !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{exportingType === 'word' ? 'Menyiapkan Word...' : 'Ekspor Word (.docx)'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={exportingType !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-900 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{exportingType === 'pdf' ? 'Menyiapkan PDF...' : 'Ekspor PDF (.pdf)'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => openEdit(selectedMeeting)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Ubah Notulen</span>
              </button>
            )}
          </div>
        </div>

        {/* Formal Printable Document Body */}
        <div className="bg-white border border-slate-200/90 shadow-sm rounded-xl p-6 lg:p-10 print-reset">
          <KopSuratHeader settings={settings} subtitle="NOTULEN & BERITA ACARA RAPAT" />

          <div className="mb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-emerald-800">{selectedMeeting.meetingType}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{selectedMeeting.minutesNumber}</span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  selectedMeeting.status === 'Disahkan'
                    ? 'font-semibold text-emerald-700'
                    : 'font-semibold text-amber-700'
                }
              >
                {selectedMeeting.status}
              </span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-bold text-slate-900">
              {selectedMeeting.title}
            </h2>
          </div>

          {/* Metadata Table */}
          <div className="border border-slate-200 rounded-lg overflow-hidden mb-6">
            <table className="w-full text-xs border-collapse">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-700 w-44">
                    Hari / Tanggal
                  </td>
                  <td className="py-2.5 px-4 text-slate-900">
                    {formatDateLong(selectedMeeting.meetingDate)}
                  </td>
                  <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-700 w-36">
                    Waktu
                  </td>
                  <td className="py-2.5 px-4 text-slate-900 font-mono-tabular">
                    {selectedMeeting.startTime || '09:00'} – {selectedMeeting.endTime || 'Selesai'} WIB
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-700">Tempat</td>
                  <td className="py-2.5 px-4 text-slate-900">{selectedMeeting.location}</td>
                  <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-700">
                    Kehadiran / Kuorum
                  </td>
                  <td className="py-2.5 px-4 text-slate-900 font-mono-tabular">
                    {selectedMeeting.attendeesCount} peserta
                    {quorumPercent !== null &&
                      ` dari ${selectedMeeting.quorumTotal} (${quorumPercent}%)`}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-700">
                    Pimpinan Rapat
                  </td>
                  <td className="py-2.5 px-4 text-slate-900">{selectedMeeting.chairperson}</td>
                  <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-700">Notulis</td>
                  <td className="py-2.5 px-4 text-slate-900">{selectedMeeting.notetaker}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="space-y-6 text-sm text-slate-800 leading-relaxed">
            {selectedMeeting.attendeesSummary && (
              <section>
                <h3 className="text-xs font-bold text-emerald-900 uppercase tracking-wide mb-1.5">
                  I. Unsur Peserta & Daftar Hadir
                </h3>
                <p className="whitespace-pre-line">{selectedMeeting.attendeesSummary}</p>
              </section>
            )}

            {selectedMeeting.agendaItems && (
              <section>
                <h3 className="text-xs font-bold text-emerald-900 uppercase tracking-wide mb-1.5">
                  II. Susunan Acara / Pokok Bahasan
                </h3>
                <p className="whitespace-pre-line">{selectedMeeting.agendaItems}</p>
              </section>
            )}

            {selectedMeeting.discussionSummary && (
              <section>
                <h3 className="text-xs font-bold text-emerald-900 uppercase tracking-wide mb-1.5">
                  III. Jalannya Rapat & Pembahasan
                </h3>
                <p className="whitespace-pre-line">{selectedMeeting.discussionSummary}</p>
              </section>
            )}

            {selectedMeeting.budgetWorkPlanSummary && (
              <section className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                <h3 className="text-xs font-bold text-emerald-900 uppercase tracking-wide mb-1.5">
                  IV. Rencana Kerja & Anggaran (RK / RAPB / SHU)
                </h3>
                <p className="whitespace-pre-line">{selectedMeeting.budgetWorkPlanSummary}</p>
              </section>
            )}

            {selectedMeeting.decisions && (
              <section>
                <h3 className="text-xs font-bold text-emerald-900 uppercase tracking-wide mb-1.5">
                  V. Keputusan & Kesepakatan Rapat
                </h3>
                <p className="whitespace-pre-line">{selectedMeeting.decisions}</p>
              </section>
            )}
          </div>

          {/* Photo Documentation inside Print & View */}
          {photos.length > 0 && (
            <section className="mt-8 pt-6 border-t border-slate-200">
              <h3 className="text-xs font-bold text-emerald-900 uppercase tracking-wide mb-3">
                Dokumentasi Foto Rapat ({photos.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {photos.map((photo) => (
                  <figure
                    key={photo.id}
                    className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50 group"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxPhoto(photo)}
                      className="block w-full aspect-video bg-slate-100 relative overflow-hidden cursor-pointer"
                    >
                      <img
                        src={photo.url}
                        alt={photo.caption || photo.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                    </button>
                    <figcaption className="p-2.5 flex items-center justify-between gap-2 text-xs bg-white border-t border-slate-100">
                      <span className="text-slate-700 truncate">
                        {photo.caption || photo.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteAttachment(photo)}
                        title="Hapus foto"
                        className="no-print p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}

          {/* File Attachments */}
          {docFiles.length > 0 && (
            <section className="mt-6 pt-6 border-t border-slate-200">
              <h3 className="text-xs font-bold text-emerald-900 uppercase tracking-wide mb-3">
                Lampiran Berkas Rapat ({docFiles.length})
              </h3>
              <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                {docFiles.map((file) => (
                  <div
                    key={file.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <a
                        href={file.url}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-emerald-800 hover:underline block truncate"
                      >
                        {file.name}
                      </a>
                      <p className="text-slate-500 mt-0.5 font-mono-tabular">
                        {formatBytes(file.size)}
                        {file.caption ? ` · ${file.caption}` : ''}
                      </p>
                    </div>
                    <div className="no-print flex items-center gap-2 shrink-0">
                      <a
                        href={file.url}
                        download={file.name}
                        className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50"
                      >
                        Unduh
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteAttachment(file)}
                        title="Hapus berkas"
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Print Signature Block */}
          <div className="print-only mt-12">
            <div className="grid grid-cols-2 gap-8 text-xs text-center">
              <div>
                <p>Mengetahui,</p>
                <p>Pimpinan Rapat</p>
                <div className="h-16" />
                <p className="font-bold underline">{selectedMeeting.chairperson}</p>
              </div>
              <div>
                <p>Pacitan, {formatDateLong(selectedMeeting.meetingDate)}</p>
                <p>Notulis</p>
                <div className="h-16" />
                <p className="font-bold underline">{selectedMeeting.notetaker}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Upload Foto & Berkas Panel (Screen only) */}
        <div className="no-print bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            Unggah Foto Dokumentasi & Berkas Pendukung
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Foto dokumentasi akan ikut disematkan secara otomatis saat mengekspor ke Word (.docx) maupun PDF (.pdf).
          </p>

          <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <input
              type="text"
              maxLength={200}
              value={attachmentCaption}
              onChange={(e) => setAttachmentCaption(e.target.value)}
              placeholder="Keterangan foto atau berkas (opsional, mis. Daftar Hadir / Penyerahan LPJ)"
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
            />
            <label className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
              <ImagePlus className="w-4 h-4" />
              <span>{uploadingPhoto ? 'Mengunggah Foto...' : 'Upload Foto'}</span>
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => handleUploadAttachments(e, 'photo')}
                disabled={uploadingPhoto || uploadingFile}
                className="hidden"
              />
            </label>
            <label className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap shrink-0">
              <FileUp className="w-4 h-4" />
              <span>{uploadingFile ? 'Mengunggah Berkas...' : 'Upload File'}</span>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.zip,.jpg,.jpeg,.png"
                onChange={(e) => handleUploadAttachments(e, 'file')}
                disabled={uploadingPhoto || uploadingFile}
                className="hidden"
              />
            </label>
          </div>
          {uploadError && <p className="mt-2 text-xs text-red-600 font-medium">{uploadError}</p>}
        </div>

        {/* Photo Lightbox Modal */}
        {lightboxPhoto && (
          <div
            className="no-print fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
            onClick={() => setLightboxPhoto(null)}
          >
            <div
              className="bg-white rounded-xl max-w-4xl w-full overflow-hidden border border-slate-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-4">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {lightboxPhoto.caption || lightboxPhoto.name}
                </p>
                <button
                  type="button"
                  onClick={() => setLightboxPhoto(null)}
                  className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="bg-slate-900 flex items-center justify-center max-h-[75vh]">
                <img
                  src={lightboxPhoto.url}
                  alt={lightboxPhoto.caption || lightboxPhoto.name}
                  referrerPolicy="no-referrer"
                  className="max-h-[75vh] w-auto object-contain"
                />
              </div>
            </div>
          </div>
        )}

        {/* Edit Modal if opened from Detail view */}
        {isModalOpen && renderFormModal()}
      </div>
    );
  }

  function renderFormModal() {
    return (
      <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              {editingItem ? 'Ubah Notulen Rapat' : 'Buat Notulen Rapat Baru'}
            </h2>
            <button
              type="button"
              onClick={closeModal}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jenis Rapat
                </label>
                <select
                  value={meetingType}
                  onChange={(e) => setMeetingType(e.target.value as MeetingType)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                >
                  {MEETING_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nomor Notulen / Berita Acara
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={minutesNumber}
                  onChange={(e) => setMinutesNumber(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Judul / Nama Rapat
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Mis. Rapat Evaluasi Bulanan Pengurus & Pengawas"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tanggal Rapat
                </label>
                <input
                  type="date"
                  required
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jam Mulai
                </label>
                <input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jam Selesai
                </label>
                <input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tempat Pelaksanaan
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Status Pengesahan
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as MinutesStatus)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                >
                  <option value="Draf">Draf</option>
                  <option value="Disahkan">Disahkan</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Jumlah Hadir
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  required
                  value={attendeesCount}
                  onChange={(e) => setAttendeesCount(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                />
              </div>
              <div className="sm:col-span-1">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Total Undangan / Kuorum
                </label>
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={quorumTotal}
                  onChange={(e) => setQuorumTotal(e.target.value)}
                  placeholder="Opsional"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pimpinan Rapat
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={chairperson}
                  onChange={(e) => setChairperson(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notulis
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={notetaker}
                  onChange={(e) => setNotetaker(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Unsur Peserta & Daftar Hadir Ringkas
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={attendeesSummary}
                onChange={(e) => setAttendeesSummary(e.target.value)}
                placeholder="Mis. 3 Pengurus, 3 Pengawas, 10 Karyawan..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Susunan Acara / Pokok Bahasan
              </label>
              <textarea
                rows={3}
                maxLength={2000}
                value={agendaItems}
                onChange={(e) => setAgendaItems(e.target.value)}
                placeholder="1. Pembukaan..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jalannya Rapat & Pembahasan
              </label>
              <textarea
                rows={4}
                maxLength={6000}
                value={discussionSummary}
                onChange={(e) => setDiscussionSummary(e.target.value)}
                placeholder="Ringkasan dinamika pembahasan rapat..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>

            {(meetingType === 'Rapat RK & RAPB' ||
              meetingType === 'RAT' ||
              meetingType === 'RALB' ||
              meetingType === 'Rapat Anggota' ||
              budgetWorkPlanSummary) && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Ringkasan Rencana Kerja, RAPB / Pembagian SHU
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={budgetWorkPlanSummary}
                  onChange={(e) => setBudgetWorkPlanSummary(e.target.value)}
                  placeholder="Proyeksi pendapatan, pagu belanja operasional, alokasi SHU..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Keputusan & Kesepakatan Rapat
              </label>
              <textarea
                rows={3}
                maxLength={4000}
                value={decisions}
                onChange={(e) => setDecisions(e.target.value)}
                placeholder="Butir-butir keputusan resmi hasil rapat..."
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>

            {formError && <p className="text-xs text-red-600 font-medium">{formError}</p>}

            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={closeModal}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {saving ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan & Buka Lampiran'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // --- LIST VIEW ---
  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {allowedTypes.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setTypeFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  typeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua
              </button>
              {allowedTypes.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    typeFilter === t
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t === 'Rapat Gabungan (Pengurus, Pengawas & Karyawan)' ? 'Gabungan' : t}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <FileSpreadsheet className="w-4 h-4 text-emerald-800" />
              <span>Arsip Notulen {allowedTypes[0]}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              onOpenCreateModal();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Notulen</span>
          </button>
        </div>

        <div className="relative pt-2 border-t border-slate-100">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-[calc(50%+4px)] -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul rapat, nomor notulen, pimpinan, atau keputusan..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
          />
        </div>
      </div>

      {/* Minutes List */}
      {scopedItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <p className="text-sm font-semibold text-slate-900">
            Belum ada notulen rapat pada kategori ini
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Buat notulen baru untuk mencatat pembahasan, keputusan, mengunggah foto & berkas, serta mengekspor Word/PDF.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              onOpenCreateModal();
            }}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Notulen Pertama</span>
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
          {scopedItems.map((item) => {
            const quorumPct =
              item.quorumTotal && item.quorumTotal > 0
                ? Math.round((item.attendeesCount / item.quorumTotal) * 100)
                : null;
            const canDelete = isAdmin || item.status !== 'Disahkan';

            return (
              <div
                key={item.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-emerald-800">{item.meetingType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{item.minutesNumber}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        item.status === 'Disahkan'
                          ? 'font-semibold text-emerald-700'
                          : 'font-semibold text-amber-700'
                      }
                    >
                      {item.status}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectMeetingId(item.id)}
                    className="mt-1 text-left text-sm font-bold text-slate-900 hover:text-emerald-800 transition-colors cursor-pointer"
                  >
                    {item.title}
                  </button>

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 font-mono-tabular">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      {formatDateShort(item.meetingDate)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono-tabular">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      {item.attendeesCount} hadir
                      {quorumPct !== null ? ` (${quorumPct}% kuorum)` : ''}
                    </span>
                    <span>Pimpinan: {item.chairperson}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectMeetingId(item.id)}
                    className="px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Buka & Lampiran / Ekspor
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => handleDeleteMeeting(item)}
                      title="Hapus notulen"
                      className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && renderFormModal()}
    </div>
  );
}
