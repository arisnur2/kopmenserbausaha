import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  FilePlus2,
  MapPin,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CooperativeSettings,
  MEETING_TYPES,
  MeetingScheduleItem,
  MeetingType,
  SCHEDULE_FREQUENCIES,
  SCHEDULE_STATUSES,
  ScheduleFrequency,
  ScheduleStatus,
} from '../types';
import { deleteMeetingSchedule, saveMeetingSchedule } from '../services/cooperativeService';
import { formatDateLong, formatDateShort, todayIsoDate } from '../utils/formatters';
import { KopSuratHeader } from './KopSuratHeader';

interface MeetingScheduleViewProps {
  uid: string;
  items: MeetingScheduleItem[];
  settings: CooperativeSettings;
  showCreateModal: boolean;
  onOpenCreateModal: () => void;
  onCloseCreateModal: () => void;
  onCreateMinutesFromSchedule: (schedule: MeetingScheduleItem) => void;
}

const STATUS_CLASS: Record<ScheduleStatus, string> = {
  Terjadwal: 'text-sky-700',
  Berlangsung: 'text-amber-700',
  Selesai: 'text-emerald-700',
  Ditunda: 'text-rose-700',
};

export function MeetingScheduleView({
  uid,
  items,
  settings,
  showCreateModal,
  onOpenCreateModal,
  onCloseCreateModal,
  onCreateMinutesFromSchedule,
}: MeetingScheduleViewProps) {
  const [freqFilter, setFreqFilter] = useState<'all' | 'rutin' | 'tahunan'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ScheduleStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [editingItem, setEditingItem] = useState<MeetingScheduleItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [meetingType, setMeetingType] = useState<MeetingType>('Rapat Pengurus');
  const [frequency, setFrequency] = useState<ScheduleFrequency>('Bulanan');
  const [scheduledDate, setScheduledDate] = useState(todayIsoDate());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:30');
  const [location, setLocation] = useState('Ruang Rapat Utama KKSU Pacitan');
  const [participants, setParticipants] = useState('Pengurus & Dewan Pengawas');
  const [agenda, setAgenda] = useState('');
  const [picName, setPicName] = useState(settings.sekretarisName || '');
  const [status, setStatus] = useState<ScheduleStatus>('Terjadwal');

  const isModalOpen = showCreateModal || editingItem !== null;

  const resetForm = () => {
    setTitle('');
    setMeetingType('Rapat Pengurus');
    setFrequency('Bulanan');
    setScheduledDate(todayIsoDate());
    setStartTime('09:00');
    setEndTime('11:30');
    setLocation('Ruang Rapat Utama KKSU Pacitan');
    setParticipants('Pengurus, Pengawas & Karyawan');
    setAgenda('');
    setPicName(settings.sekretarisName || '');
    setStatus('Terjadwal');
    setFormError(null);
  };

  const openNew = () => {
    setEditingItem(null);
    resetForm();
    onOpenCreateModal();
  };

  const openEdit = (item: MeetingScheduleItem) => {
    setEditingItem(item);
    setTitle(item.title);
    setMeetingType(item.meetingType);
    setFrequency(item.frequency);
    setScheduledDate(item.scheduledDate);
    setStartTime(item.startTime || '09:00');
    setEndTime(item.endTime || '11:30');
    setLocation(item.location);
    setParticipants(item.participants || '');
    setAgenda(item.agenda || '');
    setPicName(item.picName || '');
    setStatus(item.status);
    setFormError(null);
  };

  const closeModal = () => {
    setEditingItem(null);
    onCloseCreateModal();
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (
        freqFilter === 'rutin' &&
        !['Mingguan', 'Bulanan', 'Triwulanan', 'Semesteran'].includes(item.frequency)
      ) {
        return false;
      }
      if (
        freqFilter === 'tahunan' &&
        !['Tahunan', 'Insidental'].includes(item.frequency)
      ) {
        return false;
      }
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.meetingType.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        (item.agenda || '').toLowerCase().includes(q)
      );
    });
  }, [items, freqFilter, statusFilter, searchQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !location.trim() || !scheduledDate) {
      setFormError('Nama agenda rapat, tanggal, dan lokasi wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await saveMeetingSchedule(
        uid,
        {
          title: title.trim(),
          meetingType,
          frequency,
          scheduledDate,
          startTime: startTime.trim() || undefined,
          endTime: endTime.trim() || undefined,
          location: location.trim(),
          participants: participants.trim() || undefined,
          agenda: agenda.trim() || undefined,
          picName: picName.trim() || undefined,
          status,
        },
        editingItem
      );
      closeModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan jadwal rapat.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setFreqFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                freqFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Jadwal ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFreqFilter('rutin')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                freqFilter === 'rutin'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Rapat Rutin
            </button>
            <button
              type="button"
              onClick={() => setFreqFilter('tahunan')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                freqFilter === 'tahunan'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              RAT / RK-RAPB / Khusus
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Jadwal</span>
            </button>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Jadwal</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-9 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama rapat, jenis rapat, lokasi, atau agenda pembahasan..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ScheduleStatus)}
              aria-label="Filter Status Jadwal"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
            >
              <option value="all">Semua Status</option>
              {SCHEDULE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Screen Schedule List */}
      <div className="no-print bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Belum ada jadwal rapat yang tercatat
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Tambahkan jadwal rapat rutin mingguan/bulanan, RK & RAPB, RAT, RALB, atau Rapat Anggota.
            </p>
            <button
              type="button"
              onClick={openNew}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Jadwal Pertama</span>
            </button>
          </div>
        ) : (
          filteredItems.map((item) => (
            <div
              key={item.id}
              className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-semibold text-emerald-800">{item.meetingType}</span>
                  <span aria-hidden="true">·</span>
                  <span>Rutin {item.frequency}</span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-semibold ${STATUS_CLASS[item.status]}`}>
                    {item.status}
                  </span>
                </div>

                <h3 className="mt-1 text-sm font-bold text-slate-900">{item.title}</h3>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1 font-mono-tabular">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {formatDateLong(item.scheduledDate)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono-tabular">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    {item.startTime || '09:00'} – {item.endTime || 'Selesai'} WIB
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {item.location}
                  </span>
                </div>

                {(item.participants || item.agenda) && (
                  <p className="mt-1.5 text-xs text-slate-500 line-clamp-2">
                    {item.participants ? `Peserta: ${item.participants}. ` : ''}
                    {item.agenda ? `Agenda: ${item.agenda}` : ''}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onCreateMinutesFromSchedule(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Buat Notulen</span>
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  title="Ubah jadwal"
                  className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteMeetingSchedule(item.id)}
                  title="Hapus jadwal"
                  className="p-2 text-slate-500 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Print-Only Schedule Table */}
      <div className="print-only">
        <KopSuratHeader settings={settings} subtitle="JADWAL RAPAT RUTIN & RAPAT ANGGOTA" />
        <table className="w-full border-collapse border border-slate-400 text-[11px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-400 px-2 py-1.5 text-center w-8">No</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">Tanggal & Waktu</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">Jenis & Frekuensi</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">Agenda & Tempat</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">Peserta</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredItems.map((item, idx) => (
              <tr key={item.id}>
                <td className="border border-slate-400 px-2 py-1.5 text-center font-mono-tabular">
                  {idx + 1}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 font-mono-tabular">
                  <div>{formatDateShort(item.scheduledDate)}</div>
                  <div className="text-[10px] text-slate-600">
                    {item.startTime || '09:00'} – {item.endTime || 'Selesai'}
                  </div>
                </td>
                <td className="border border-slate-400 px-2 py-1.5">
                  <div>{item.meetingType}</div>
                  <div className="text-[10px] text-slate-600">{item.frequency}</div>
                </td>
                <td className="border border-slate-400 px-2 py-1.5">
                  <div className="font-semibold">{item.title}</div>
                  <div className="text-[10px] text-slate-700">{item.location}</div>
                </td>
                <td className="border border-slate-400 px-2 py-1.5">{item.participants || '-'}</td>
                <td className="border border-slate-400 px-2 py-1.5">{item.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                {editingItem ? 'Ubah Jadwal Rapat' : 'Tambah Jadwal Rapat'}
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
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama / Tema Rapat
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Mis. Rapat Rutin Bulanan Pengurus & Pengawas"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori Rapat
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
                    Periode / Rutinitas
                  </label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as ScheduleFrequency)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  >
                    {SCHEDULE_FREQUENCIES.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal Pelaksanaan
                  </label>
                  <input
                    type="date"
                    required
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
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
                    Status Jadwal
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ScheduleStatus)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  >
                    {SCHEDULE_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Unsur Peserta
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={participants}
                    onChange={(e) => setParticipants(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Penanggung Jawab
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={picName}
                    onChange={(e) => setPicName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Pokok Agenda Pembahasan
                </label>
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={agenda}
                  onChange={(e) => setAgenda(e.target.value)}
                  placeholder="Rincian topik yang akan dibahas..."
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
                  {saving ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan Jadwal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
