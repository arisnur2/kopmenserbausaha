import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { CooperativeSettings, SpecialNoteItem } from '../types';
import { deleteSpecialNote, saveSpecialNote } from '../services/cooperativeService';
import { formatDateLong, formatDateShort, todayIsoDate } from '../utils/formatters';
import { KopSuratHeader } from './KopSuratHeader';

interface SpecialNotesViewProps {
  uid: string;
  defaultAuthorName: string;
  items: SpecialNoteItem[];
  settings: CooperativeSettings;
  showCreateModal: boolean;
  onOpenCreateModal: () => void;
  onCloseCreateModal: () => void;
}

export function SpecialNotesView({
  uid,
  defaultAuthorName,
  items,
  settings,
  showCreateModal,
  onOpenCreateModal,
  onCloseCreateModal,
}: SpecialNotesViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [editingItem, setEditingItem] = useState<SpecialNoteItem | null>(null);
  const [viewingItem, setViewingItem] = useState<SpecialNoteItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [noteDate, setNoteDate] = useState(todayIsoDate());
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [authorName, setAuthorName] = useState(defaultAuthorName);

  const isModalOpen = showCreateModal || editingItem !== null;

  const openNew = () => {
    setEditingItem(null);
    setNoteDate(todayIsoDate());
    setTitle('');
    setContent('');
    setAuthorName(defaultAuthorName || settings.sekretarisName || '');
    setFormError(null);
    onOpenCreateModal();
  };

  const openEdit = (item: SpecialNoteItem) => {
    setEditingItem(item);
    setNoteDate(item.noteDate);
    setTitle(item.title);
    setContent(item.content);
    setAuthorName(item.authorName);
    setFormError(null);
  };

  const closeModal = () => {
    setEditingItem(null);
    onCloseCreateModal();
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (dateFrom && item.noteDate < dateFrom) return false;
      if (dateTo && item.noteDate > dateTo) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, dateFrom, dateTo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteDate || !title.trim() || !content.trim() || !authorName.trim()) {
      setFormError('Tanggal, nama catatan, isi catatan, dan pembuat catatan wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await saveSpecialNote(
        uid,
        {
          noteDate,
          title: title.trim(),
          content: content.trim(),
          authorName: authorName.trim(),
        },
        editingItem
      );
      closeModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan catatan khusus.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: SpecialNoteItem) => {
    await deleteSpecialNote(item.id);
    if (viewingItem?.id === item.id) {
      setViewingItem(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Buku Catatan Khusus Koperasi ({items.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Catat memo penting, arahan pengurus/pengawas, atau catatan insidental di luar agenda rapat.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Catatan</span>
            </button>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Catatan</span>
            </button>
          </div>
        </div>

        {/* Search & Date Range Filter */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama catatan, isi catatan, atau pembuat catatan..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
            />
          </div>
          <div className="md:col-span-3">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Dari Tanggal Catatan"
              title="Dari Tanggal Catatan"
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700 font-mono-tabular"
            />
          </div>
          <div className="md:col-span-3 flex items-center gap-1.5">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Sampai Tanggal Catatan"
              title="Sampai Tanggal Catatan"
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700 font-mono-tabular"
            />
            {(searchQuery || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setDateFrom('');
                  setDateTo('');
                }}
                title="Reset filter"
                className="p-2 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Screen Notes Table / List */}
      <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Belum ada catatan khusus yang tersimpan
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Tambahkan catatan khusus untuk mendokumentasikan poin penting di luar notulen rapat rutin.
            </p>
            <button
              type="button"
              onClick={openNew}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Catatan Pertama</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredItems.map((item) => (
              <div
                key={item.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1 font-mono-tabular font-medium text-emerald-800">
                      <Calendar className="w-3.5 h-3.5" />
                      {formatDateLong(item.noteDate)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-slate-600">
                      <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                      Pembuat: {item.authorName}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setViewingItem(item)}
                    className="mt-1.5 text-left text-sm font-bold text-slate-900 hover:text-emerald-800 transition-colors cursor-pointer"
                  >
                    {item.title}
                  </button>

                  <p className="mt-1.5 text-xs text-slate-600 whitespace-pre-line line-clamp-3 leading-relaxed">
                    {item.content}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setViewingItem(item)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Baca Lengkap
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    title="Ubah catatan"
                    className="p-2 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    title="Hapus catatan"
                    className="p-2 text-slate-500 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Print-Only Kop Surat Table */}
      <div className="print-only">
        <KopSuratHeader settings={settings} subtitle="BUKU CATATAN KHUSUS KOPERASI" />
        <table className="w-full border-collapse border border-slate-400 text-[11px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-400 px-2 py-1.5 text-center w-8">No</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left w-28">Tanggal</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left w-44">Nama Catatan</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">Isi Catatan</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left w-36">Pembuat Catatan</th>
            </tr>
          </thead>
          <tbody>
            {filteredItems.map((item, idx) => (
              <tr key={item.id}>
                <td className="border border-slate-400 px-2 py-1.5 text-center font-mono-tabular align-top">
                  {idx + 1}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 font-mono-tabular align-top">
                  {formatDateShort(item.noteDate)}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 font-semibold align-top">
                  {item.title}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 whitespace-pre-line align-top">
                  {item.content}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 align-top">
                  {item.authorName}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Read Detail Modal */}
      {viewingItem && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono-tabular font-medium text-emerald-800">
                    {formatDateLong(viewingItem.noteDate)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Pembuat: {viewingItem.authorName}</span>
                </div>
                <h2 className="mt-1 text-base font-bold text-slate-900">
                  {viewingItem.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setViewingItem(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 text-sm text-slate-800 whitespace-pre-line leading-relaxed">
              {viewingItem.content}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = viewingItem;
                  setViewingItem(null);
                  openEdit(target);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Ubah</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingItem(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">
                {editingItem ? 'Ubah Catatan Khusus' : 'Tambah Catatan Khusus'}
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
                    Tanggal
                  </label>
                  <input
                    type="date"
                    required
                    value={noteDate}
                    onChange={(e) => setNoteDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Pembuat Catatan
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={authorName}
                    onChange={(e) => setAuthorName(e.target.value)}
                    placeholder="Nama pembuat catatan"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Catatan
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Judul atau topik catatan khusus"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Isi Catatan
                </label>
                <textarea
                  rows={6}
                  required
                  maxLength={6000}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Tuliskan isi catatan khusus secara lengkap..."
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
                  {saving ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan Catatan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
