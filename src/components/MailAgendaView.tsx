import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileUp,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import {
  CooperativeSettings,
  MAIL_CATEGORIES,
  MAIL_STATUSES,
  MailAgendaItem,
  MailCategory,
  MailDirection,
  MailStatus,
} from '../types';
import { deleteMailAgenda, saveMailAgenda } from '../services/cooperativeService';
import { getAuthHeaders } from '../services/portalSession';
import { formatDateLong, formatDateShort, todayIsoDate } from '../utils/formatters';
import { uploadFileToServer } from '../utils/uploadHelper';
import { KopSuratHeader } from './KopSuratHeader';

type AttachmentPreviewPayload =
  | { kind: 'text'; content: string }
  | { kind: 'sheets'; sheets: { name: string; rows: string[][]; truncated?: boolean }[] }
  | { kind: 'unsupported'; ext?: string };

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function isImageAttachment(name: string, url: string): boolean {
  return /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(name || url);
}

function isPdfAttachment(name: string, url: string): boolean {
  return /\.pdf$/i.test(name || url);
}

interface MailAgendaViewProps {
  uid: string;
  items: MailAgendaItem[];
  settings: CooperativeSettings;
  showCreateModal: boolean;
  onCloseCreateModal: () => void;
  onOpenCreateModal: () => void;
}

const STATUS_STYLE: Record<MailStatus, string> = {
  Baru: 'text-amber-700',
  Diproses: 'text-sky-700',
  Selesai: 'text-emerald-700',
  Diarsipkan: 'text-slate-500',
};

export function MailAgendaView({
  uid,
  items,
  settings,
  showCreateModal,
  onCloseCreateModal,
  onOpenCreateModal,
}: MailAgendaViewProps) {
  const [directionFilter, setDirectionFilter] = useState<'all' | MailDirection>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MailCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | MailStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [editingItem, setEditingItem] = useState<MailAgendaItem | null>(null);
  const [attachmentModal, setAttachmentModal] = useState<{
    item: MailAgendaItem;
    mode: 'view' | 'print';
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewPayload, setPreviewPayload] = useState<AttachmentPreviewPayload | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const pdfFrameRef = useRef<HTMLIFrameElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form states
  const [direction, setDirection] = useState<MailDirection>('masuk');
  const [agendaNumber, setAgendaNumber] = useState('');
  const [letterNumber, setLetterNumber] = useState('');
  const [letterDate, setLetterDate] = useState(todayIsoDate());
  const [agendaDate, setAgendaDate] = useState(todayIsoDate());
  const [senderOrRecipient, setSenderOrRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<MailCategory>('Umum');
  const [disposition, setDisposition] = useState('');
  const [status, setStatus] = useState<MailStatus>('Baru');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [attachmentName, setAttachmentName] = useState('');

  const isModalOpen = showCreateModal || editingItem !== null;

  const resetForm = (nextDir: MailDirection = 'masuk') => {
    const count = items.filter((i) => i.direction === nextDir).length + 1;
    const prefix = nextDir === 'masuk' ? 'SM' : 'SK';
    const monthRoman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][
      new Date().getMonth()
    ];
    setDirection(nextDir);
    setAgendaNumber(`${String(count).padStart(3, '0')}/${prefix}/${monthRoman}/${new Date().getFullYear()}`);
    setLetterNumber('');
    setLetterDate(todayIsoDate());
    setAgendaDate(todayIsoDate());
    setSenderOrRecipient('');
    setSubject('');
    setCategory('Umum');
    setDisposition('');
    setStatus('Baru');
    setAttachmentUrl('');
    setAttachmentName('');
    setFormError(null);
  };

  const openEdit = (item: MailAgendaItem) => {
    setEditingItem(item);
    setDirection(item.direction);
    setAgendaNumber(item.agendaNumber);
    setLetterNumber(item.letterNumber);
    setLetterDate(item.letterDate);
    setAgendaDate(item.agendaDate);
    setSenderOrRecipient(item.senderOrRecipient);
    setSubject(item.subject);
    setCategory(item.category);
    setDisposition(item.disposition || '');
    setStatus(item.status);
    setAttachmentUrl(item.attachmentUrl || '');
    setAttachmentName(item.attachmentName || '');
    setFormError(null);
  };

  const openNew = () => {
    setEditingItem(null);
    resetForm('masuk');
    onOpenCreateModal();
  };

  const closeModal = () => {
    setEditingItem(null);
    onCloseCreateModal();
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (directionFilter !== 'all' && item.direction !== directionFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (dateFrom && item.agendaDate < dateFrom) return false;
      if (dateTo && item.agendaDate > dateTo) return false;
      if (!q) return true;
      return (
        item.agendaNumber.toLowerCase().includes(q) ||
        item.letterNumber.toLowerCase().includes(q) ||
        item.senderOrRecipient.toLowerCase().includes(q) ||
        item.subject.toLowerCase().includes(q) ||
        (item.disposition || '').toLowerCase().includes(q)
      );
    });
  }, [items, directionFilter, categoryFilter, statusFilter, dateFrom, dateTo, searchQuery]);

  const counts = useMemo(() => {
    const masuk = items.filter((i) => i.direction === 'masuk').length;
    const keluar = items.filter((i) => i.direction === 'keluar').length;
    return { all: items.length, masuk, keluar };
  }, [items]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFile(true);
    setFormError(null);
    try {
      const uploaded = await uploadFileToServer(file);
      setAttachmentUrl(uploaded.url);
      setAttachmentName(uploaded.name);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunggah berkas surat.');
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agendaNumber.trim() || !letterNumber.trim() || !senderOrRecipient.trim() || !subject.trim()) {
      setFormError('Nomor agenda, nomor surat, asal/tujuan, dan perihal wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await saveMailAgenda(
        uid,
        {
          direction,
          agendaNumber: agendaNumber.trim(),
          letterNumber: letterNumber.trim(),
          letterDate,
          agendaDate,
          senderOrRecipient: senderOrRecipient.trim(),
          subject: subject.trim(),
          category,
          disposition: disposition.trim() || undefined,
          status,
          attachmentUrl: attachmentUrl.trim() || undefined,
          attachmentName: attachmentName.trim() || undefined,
        },
        editingItem
      );
      closeModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan agenda surat.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: MailAgendaItem) => {
    await deleteMailAgenda(item.id);
    if (attachmentModal?.item.id === item.id) {
      setAttachmentModal(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setPreviewError(null);
    setPreviewPayload(null);
    setActiveSheetIdx(0);

    const targetItem = attachmentModal?.item;
    if (!targetItem || !targetItem.attachmentUrl) {
      setPreviewLoading(false);
      return;
    }

    const fileName = targetItem.attachmentName || targetItem.attachmentUrl;
    if (
      isImageAttachment(fileName, targetItem.attachmentUrl) ||
      isPdfAttachment(fileName, targetItem.attachmentUrl)
    ) {
      setPreviewLoading(false);
      return;
    }

    if (!targetItem.attachmentUrl.startsWith('/api/uploads/')) {
      setPreviewLoading(false);
      setPreviewPayload({
        kind: 'unsupported',
        ext: getFileExtension(fileName),
      });
      return;
    }

    const storedName = targetItem.attachmentUrl.replace('/api/uploads/', '').split('?')[0];
    setPreviewLoading(true);
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/uploads/${encodeURIComponent(storedName)}/preview`, {
          headers,
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'Gagal memuat pratinjau lampiran surat.');
        }
        const payload = (await res.json()) as AttachmentPreviewPayload;
        if (!cancelled) {
          setPreviewPayload(payload);
        }
      } catch (err) {
        if (!cancelled) {
          setPreviewError(
            err instanceof Error ? err.message : 'Gagal membaca isi lampiran surat.'
          );
        }
      } finally {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [attachmentModal]);

  const handlePrint = () => {
    setAttachmentModal(null);
    setTimeout(() => window.print(), 50);
  };

  const handlePrintAttachmentModal = () => {
    const targetItem = attachmentModal?.item;
    if (!targetItem || !targetItem.attachmentUrl) return;
    const isPdf = isPdfAttachment(
      targetItem.attachmentName || '',
      targetItem.attachmentUrl
    );
    if (isPdf && pdfFrameRef.current?.contentWindow) {
      try {
        pdfFrameRef.current.contentWindow.focus();
        pdfFrameRef.current.contentWindow.print();
        return;
      } catch {
        // fallback to window.print()
      }
    }
    window.print();
  };

  return (
    <div className="space-y-5">
      {/* Screen Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Segmented Direction Filter */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setDirectionFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                directionFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua Surat ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setDirectionFilter('masuk')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                directionFilter === 'masuk'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Surat Masuk ({counts.masuk})
            </button>
            <button
              type="button"
              onClick={() => setDirectionFilter('keluar')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                directionFilter === 'keluar'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Surat Keluar ({counts.keluar})
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Buku Agenda</span>
            </button>
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Catat Surat</span>
            </button>
          </div>
        </div>

        {/* Search & Multi-Facet Filter Bar */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari no. agenda, no. surat, asal/tujuan, perihal..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
            />
          </div>
          <div className="md:col-span-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | MailCategory)}
              aria-label="Filter Kategori Surat"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
            >
              <option value="all">Semua Kategori</option>
              {MAIL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | MailStatus)}
              aria-label="Filter Status Surat"
              className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
            >
              <option value="all">Semua Status</option>
              {MAIL_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Dari Tanggal Agenda"
              title="Dari Tanggal Agenda"
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700 font-mono-tabular"
            />
          </div>
          <div className="md:col-span-2 flex items-center gap-1.5">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Sampai Tanggal Agenda"
              title="Sampai Tanggal Agenda"
              className="w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700 font-mono-tabular"
            />
            {(searchQuery || categoryFilter !== 'all' || statusFilter !== 'all' || dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setCategoryFilter('all');
                  setStatusFilter('all');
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

      {/* Screen Table */}
      <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-semibold text-slate-900">
              Belum ada data agenda surat yang sesuai
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Catat surat masuk atau surat keluar baru untuk memulai arsip persuratan koperasi.
            </p>
            <button
              type="button"
              onClick={openNew}
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Catat Surat Pertama</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">No. Agenda</th>
                  <th className="py-3 px-3 whitespace-nowrap">Jenis</th>
                  <th className="py-3 px-3 whitespace-nowrap">Nomor & Tgl Surat</th>
                  <th className="py-3 px-3">Asal / Tujuan & Perihal</th>
                  <th className="py-3 px-3 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <p className="font-mono-tabular font-medium text-slate-900">
                        {item.agendaNumber}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">
                        {formatDateShort(item.agendaDate)}
                      </p>
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                        {item.direction === 'masuk' ? (
                          <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5 text-sky-700" />
                        )}
                        {item.direction === 'masuk' ? 'Surat Masuk' : 'Surat Keluar'}
                      </span>
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">
                      <p className="font-mono-tabular text-slate-900">{item.letterNumber}</p>
                      <p className="font-mono-tabular text-[11px] text-slate-500 mt-0.5">
                        Tgl Surat: {formatDateShort(item.letterDate)}
                      </p>
                    </td>
                    <td className="py-3 px-3 align-top max-w-md">
                      <p className="font-semibold text-slate-900">{item.subject}</p>
                      <p className="text-slate-600 mt-0.5">
                        {item.direction === 'masuk' ? 'Dari: ' : 'Kepada: '}
                        {item.senderOrRecipient}
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span>{item.category}</span>
                      </p>
                      {item.disposition && (
                        <p className="text-[11px] text-slate-500 mt-1">
                          Disposisi: {item.disposition}
                        </p>
                      )}
                      {item.attachmentUrl && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded max-w-[200px]">
                            <Paperclip className="w-3 h-3 shrink-0 text-emerald-700" />
                            <span className="truncate">
                              {item.attachmentName || 'Lampiran Surat'}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setAttachmentModal({ item, mode: 'view' })}
                            title="Lihat isi dokumen tanpa download"
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setAttachmentModal({ item, mode: 'print' })}
                            title="Cetak lampiran dokumen"
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Print</span>
                          </button>
                          <a
                            href={item.attachmentUrl}
                            download={item.attachmentName || 'lampiran-surat'}
                            title="Unduh lampiran dokumen"
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download</span>
                          </a>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 align-top whitespace-nowrap">
                      <span className={`font-semibold ${STATUS_STYLE[item.status]}`}>
                        {item.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          title="Ubah surat"
                          className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          title="Hapus surat"
                          className="p-1.5 text-slate-500 hover:text-red-600 rounded hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Print-Only Official Area: Single Attachment Print or Buku Agenda Surat */}
      <div className="print-only">
        {attachmentModal?.mode === 'print' && attachmentModal.item.attachmentUrl ? (
          <div>
            <KopSuratHeader
              settings={settings}
              subtitle={`LAMPIRAN ${
                attachmentModal.item.direction === 'masuk' ? 'SURAT MASUK' : 'SURAT KELUAR'
              }`}
            />
            <div className="mb-4 text-xs space-y-1">
              <p className="font-bold text-sm text-slate-900">{attachmentModal.item.subject}</p>
              <p className="text-slate-700 font-mono-tabular">
                No. Agenda: {attachmentModal.item.agendaNumber} · No. Surat:{' '}
                {attachmentModal.item.letterNumber} · Tgl Surat:{' '}
                {formatDateLong(attachmentModal.item.letterDate)}
              </p>
              <p className="text-slate-700">
                {attachmentModal.item.direction === 'masuk' ? 'Dari: ' : 'Kepada: '}
                {attachmentModal.item.senderOrRecipient} · Kategori:{' '}
                {attachmentModal.item.category}
              </p>
              {attachmentModal.item.disposition && (
                <p className="text-slate-600">Disposisi: {attachmentModal.item.disposition}</p>
              )}
            </div>
            {isImageAttachment(
              attachmentModal.item.attachmentName || '',
              attachmentModal.item.attachmentUrl
            ) ? (
              <div className="mt-4">
                <img
                  src={attachmentModal.item.attachmentUrl}
                  alt={attachmentModal.item.subject}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[850px] object-contain"
                />
              </div>
            ) : previewPayload?.kind === 'text' ? (
              <div className="mt-4 p-4 border border-slate-300 rounded text-xs">
                <pre className="whitespace-pre-wrap break-words font-sans leading-relaxed">
                  {previewPayload.content}
                </pre>
              </div>
            ) : previewPayload?.kind === 'sheets' ? (
              <div className="mt-4">
                {(() => {
                  const currentSheet =
                    previewPayload.sheets[activeSheetIdx] || previewPayload.sheets[0];
                  if (!currentSheet || currentSheet.rows.length === 0) {
                    return <p className="text-xs text-slate-500">Lembar kerja kosong.</p>;
                  }
                  return (
                    <table className="w-full border-collapse border border-slate-400 text-[10px]">
                      <tbody>
                        {currentSheet.rows.map((row, rIdx) => (
                          <tr key={rIdx} className={rIdx === 0 ? 'bg-slate-100 font-semibold' : ''}>
                            {row.map((cell, cIdx) => (
                              <td key={cIdx} className="border border-slate-400 px-1.5 py-1">
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  );
                })()}
              </div>
            ) : (
              <div className="mt-4 p-4 border border-slate-300 rounded text-xs">
                <p className="font-semibold">Lampiran Berkas:</p>
                <p className="mt-1 font-mono-tabular">
                  {attachmentModal.item.attachmentName || 'Lampiran Surat'}
                </p>
              </div>
            )}
          </div>
        ) : (
          <>
            <KopSuratHeader
              settings={settings}
              subtitle={`BUKU AGENDA ${
                directionFilter === 'masuk'
                  ? 'SURAT MASUK'
                  : directionFilter === 'keluar'
                    ? 'SURAT KELUAR'
                    : 'SURAT MASUK & SURAT KELUAR'
              }`}
            />
        <div className="flex justify-between text-xs text-slate-700 mb-3">
          <span>
            Filter:{' '}
            {directionFilter === 'all'
              ? 'Semua Surat'
              : directionFilter === 'masuk'
                ? 'Surat Masuk'
                : 'Surat Keluar'}
            {categoryFilter !== 'all' ? ` · Kategori: ${categoryFilter}` : ''}
            {statusFilter !== 'all' ? ` · Status: ${statusFilter}` : ''}
            {dateFrom || dateTo ? ` · Periode: ${dateFrom || '...'} s/d ${dateTo || '...'}` : ''}
          </span>
          <span className="font-mono-tabular">Total: {filteredItems.length} berkas</span>
        </div>

        <table className="w-full border-collapse border border-slate-400 text-[11px]">
          <thead>
            <tr className="bg-slate-100">
              <th className="border border-slate-400 px-2 py-1.5 text-center w-8">No</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">No. Agenda & Tgl</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">Jenis</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">No. & Tgl Surat</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">Asal / Tujuan</th>
              <th className="border border-slate-400 px-2 py-1.5 text-left">Perihal & Disposisi</th>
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
                  <div>{item.agendaNumber}</div>
                  <div className="text-[10px] text-slate-600">{formatDateShort(item.agendaDate)}</div>
                </td>
                <td className="border border-slate-400 px-2 py-1.5">
                  {item.direction === 'masuk' ? 'Masuk' : 'Keluar'}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 font-mono-tabular">
                  <div>{item.letterNumber}</div>
                  <div className="text-[10px] text-slate-600">{formatDateShort(item.letterDate)}</div>
                </td>
                <td className="border border-slate-400 px-2 py-1.5">{item.senderOrRecipient}</td>
                <td className="border border-slate-400 px-2 py-1.5">
                  <div className="font-semibold">{item.subject}</div>
                  {item.disposition && (
                    <div className="text-[10px] text-slate-700 mt-0.5">
                      Ket: {item.disposition}
                    </div>
                  )}
                </td>
                <td className="border border-slate-400 px-2 py-1.5">{item.status}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-10 grid grid-cols-2 gap-8 text-xs text-center">
          <div>
            <p>Mengetahui,</p>
            <p>Ketua Pengurus</p>
            <div className="h-16" />
            <p className="font-bold underline">{settings.ketuaName || '________________'}</p>
          </div>
          <div>
            <p>Pacitan, {formatDateLong(todayIsoDate())}</p>
            <p>Sekretaris</p>
            <div className="h-16" />
            <p className="font-bold underline">{settings.sekretarisName || '________________'}</p>
          </div>
        </div>
          </>
        )}
      </div>

      {/* Attachment View / Print Preview Modal */}
      {attachmentModal && attachmentModal.item.attachmentUrl && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4"
          onContextMenu={
            attachmentModal.mode === 'view' ? (e) => e.preventDefault() : undefined
          }
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {attachmentModal.mode === 'view' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded">
                      <Eye className="w-3 h-3" />
                      <span>View (Tanpa Download)</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded">
                      <Printer className="w-3 h-3" />
                      <span>Pratinjau Cetak</span>
                    </span>
                  )}
                  <p className="text-[11px] font-semibold text-emerald-800">
                    {attachmentModal.item.direction === 'masuk' ? 'Surat Masuk' : 'Surat Keluar'} ·{' '}
                    <span className="font-mono-tabular">{attachmentModal.item.letterNumber}</span> ·{' '}
                    <span className="font-mono-tabular">
                      {formatDateLong(attachmentModal.item.letterDate)}
                    </span>
                  </p>
                </div>
                <h3 className="text-sm font-bold text-slate-900 truncate mt-1">
                  {attachmentModal.item.subject} —{' '}
                  <span className="font-medium text-slate-600">
                    {attachmentModal.item.attachmentName || 'Lampiran Surat'}
                  </span>
                </h3>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {attachmentModal.mode === 'print' && (
                  <>
                    <a
                      href={attachmentModal.item.attachmentUrl}
                      download={attachmentModal.item.attachmentName || 'lampiran-surat'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>
                    <button
                      type="button"
                      onClick={handlePrintAttachmentModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] rounded-lg cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Cetak Dokumen</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setAttachmentModal(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Tutup</span>
                </button>
              </div>
            </div>

            <div
              className={`flex-1 bg-slate-100 overflow-auto p-4 ${
                attachmentModal.mode === 'view' ? 'select-none' : ''
              }`}
            >
              {isPdfAttachment(
                attachmentModal.item.attachmentName || '',
                attachmentModal.item.attachmentUrl
              ) ? (
                <iframe
                  ref={attachmentModal.mode === 'print' ? pdfFrameRef : undefined}
                  src={
                    attachmentModal.mode === 'view'
                      ? `${attachmentModal.item.attachmentUrl}#toolbar=0&navpanes=0&view=FitH`
                      : attachmentModal.item.attachmentUrl
                  }
                  title={attachmentModal.item.attachmentName || attachmentModal.item.subject}
                  className="w-full h-[74vh] bg-white border border-slate-200 rounded-lg"
                />
              ) : isImageAttachment(
                  attachmentModal.item.attachmentName || '',
                  attachmentModal.item.attachmentUrl
                ) ? (
                <div className="bg-white border border-slate-200 rounded-lg p-5 max-w-4xl mx-auto">
                  {attachmentModal.mode === 'print' && (
                    <KopSuratHeader
                      settings={settings}
                      subtitle={`LAMPIRAN ${
                        attachmentModal.item.direction === 'masuk' ? 'SURAT MASUK' : 'SURAT KELUAR'
                      }`}
                    />
                  )}
                  <img
                    src={attachmentModal.item.attachmentUrl}
                    alt={attachmentModal.item.attachmentName || attachmentModal.item.subject}
                    referrerPolicy="no-referrer"
                    draggable={attachmentModal.mode !== 'view'}
                    className={`w-full max-h-[68vh] object-contain mx-auto ${
                      attachmentModal.mode === 'view' ? 'pointer-events-none' : ''
                    }`}
                  />
                </div>
              ) : previewLoading ? (
                <div className="bg-white border border-slate-200 rounded-lg p-12 max-w-2xl mx-auto text-center">
                  <Loader2 className="w-6 h-6 text-emerald-700 animate-spin mx-auto mb-2.5" />
                  <p className="text-xs font-medium text-slate-600">
                    Memuat isi lampiran dokumen...
                  </p>
                </div>
              ) : previewError ? (
                <div className="bg-white border border-red-200 rounded-lg p-8 max-w-2xl mx-auto text-center">
                  <p className="text-xs font-semibold text-red-700">{previewError}</p>
                </div>
              ) : previewPayload?.kind === 'text' ? (
                <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 max-w-4xl mx-auto space-y-4 select-text">
                  {attachmentModal.mode === 'print' && (
                    <KopSuratHeader
                      settings={settings}
                      subtitle={`LAMPIRAN ${
                        attachmentModal.item.direction === 'masuk' ? 'SURAT MASUK' : 'SURAT KELUAR'
                      }`}
                    />
                  )}
                  <div className="pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      No. Surat:{' '}
                      <strong className="text-slate-800">{attachmentModal.item.letterNumber}</strong>
                    </span>
                    <span className="font-mono-tabular">
                      {attachmentModal.item.attachmentName || 'Lampiran Surat'}
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-sans text-xs sm:text-[13px] leading-relaxed text-slate-800">
                    {previewPayload.content}
                  </pre>
                </div>
              ) : previewPayload?.kind === 'sheets' ? (
                <div className="bg-white border border-slate-200 rounded-lg p-4 max-w-full mx-auto space-y-3 select-text">
                  {previewPayload.sheets.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-200">
                      {previewPayload.sheets.map((sheet, idx) => (
                        <button
                          key={`${sheet.name}_${idx}`}
                          type="button"
                          onClick={() => setActiveSheetIdx(idx)}
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                            activeSheetIdx === idx
                              ? 'bg-emerald-900 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {sheet.name}
                        </button>
                      ))}
                    </div>
                  )}
                  {(() => {
                    const currentSheet =
                      previewPayload.sheets[activeSheetIdx] || previewPayload.sheets[0];
                    if (!currentSheet || currentSheet.rows.length === 0) {
                      return (
                        <p className="py-8 text-center text-xs text-slate-500">
                          Lembar kerja ini kosong.
                        </p>
                      );
                    }
                    return (
                      <div className="overflow-auto max-h-[65vh] border border-slate-200 rounded-lg">
                        <table className="min-w-full border-collapse text-xs">
                          <tbody>
                            {currentSheet.rows.map((row, rIdx) => (
                              <tr
                                key={rIdx}
                                className={
                                  rIdx === 0
                                    ? 'bg-slate-100 font-semibold text-slate-900'
                                    : 'hover:bg-slate-50'
                                }
                              >
                                <td className="border border-slate-200 px-2 py-1.5 text-[10px] font-mono-tabular text-slate-400 bg-slate-50 text-center w-9">
                                  {rIdx + 1}
                                </td>
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="border border-slate-200 px-2.5 py-1.5 text-slate-800 whitespace-pre-wrap max-w-[260px]"
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-2xl mx-auto space-y-4">
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                    Format berkas{' '}
                    <span className="font-mono-tabular font-semibold">
                      {previewPayload?.ext ||
                        getFileExtension(attachmentModal.item.attachmentName || '') ||
                        'ini'}
                    </span>{' '}
                    tidak mendukung pratinjau langsung di peramban. Berikut ringkasan surat &
                    lampiran:
                  </div>
                  <dl className="grid grid-cols-3 gap-3 text-xs">
                    <dt className="font-semibold text-slate-600">Perihal Surat</dt>
                    <dd className="col-span-2 font-semibold text-slate-900">
                      {attachmentModal.item.subject}
                    </dd>
                    <dt className="font-semibold text-slate-600">
                      {attachmentModal.item.direction === 'masuk' ? 'Asal Surat' : 'Tujuan Surat'}
                    </dt>
                    <dd className="col-span-2 text-slate-800">
                      {attachmentModal.item.senderOrRecipient}
                    </dd>
                    <dt className="font-semibold text-slate-600">No. Agenda / Surat</dt>
                    <dd className="col-span-2 font-mono-tabular text-slate-800">
                      {attachmentModal.item.agendaNumber} / {attachmentModal.item.letterNumber}
                    </dd>
                    <dt className="font-semibold text-slate-600">Tanggal Surat</dt>
                    <dd className="col-span-2 font-mono-tabular text-slate-800">
                      {formatDateLong(attachmentModal.item.letterDate)}
                    </dd>
                    <dt className="font-semibold text-slate-600">Nama Lampiran</dt>
                    <dd className="col-span-2 text-slate-800">
                      {attachmentModal.item.attachmentName || 'Lampiran Surat'}
                    </dd>
                  </dl>
                </div>
              )}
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
                {editingItem ? 'Ubah Agenda Surat' : 'Catat Agenda Surat Baru'}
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
              {/* Direction Toggle */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Jenis Surat
                </label>
                <div className="inline-flex gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setDirection('masuk')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      direction === 'masuk'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Surat Masuk
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirection('keluar')}
                    className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      direction === 'keluar'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    Surat Keluar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor Agenda
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={agendaNumber}
                    onChange={(e) => setAgendaNumber(e.target.value)}
                    placeholder="001/SM/XII/2026"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nomor Surat
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={letterNumber}
                    onChange={(e) => setLetterNumber(e.target.value)}
                    placeholder="518/142/408.42/2026"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal Surat
                  </label>
                  <input
                    type="date"
                    required
                    value={letterDate}
                    onChange={(e) => setLetterDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {direction === 'masuk' ? 'Tanggal Diterima' : 'Tanggal Dikirim'}
                  </label>
                  <input
                    type="date"
                    required
                    value={agendaDate}
                    onChange={(e) => setAgendaDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {direction === 'masuk'
                    ? 'Asal Surat / Pengirim'
                    : 'Tujuan Surat / Penerima'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={senderOrRecipient}
                  onChange={(e) => setSenderOrRecipient(e.target.value)}
                  placeholder={
                    direction === 'masuk'
                      ? 'Dinas Koperasi Kab. Pacitan'
                      : 'Seluruh Anggota Koperasi'
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Perihal Surat
                </label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Ringkasan pokok isi surat"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MailCategory)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  >
                    {MAIL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Tindak Lanjut
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as MailStatus)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  >
                    {MAIL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Disposisi / Keterangan
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={disposition}
                  onChange={(e) => setDisposition(e.target.value)}
                  placeholder="Instruksi pengurus atau catatan pengiriman..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                />
              </div>

              {/* Optional Scan / File Upload */}
              <div className="pt-2 border-t border-slate-100">
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Lampiran Scan / Berkas Surat (Opsional)
                </label>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer">
                    <FileUp className="w-3.5 h-3.5" />
                    <span>{uploadingFile ? 'Mengunggah...' : 'Pilih Foto / PDF Surat'}</span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.txt,.csv"
                      onChange={handleFileUpload}
                      disabled={uploadingFile}
                      className="hidden"
                    />
                  </label>
                  {attachmentUrl && (
                    <div className="inline-flex items-center gap-2 text-xs text-emerald-800">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{attachmentName || 'Berkas terlampir'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setAttachmentUrl('');
                          setAttachmentName('');
                        }}
                        className="text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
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
                  disabled={saving || uploadingFile}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : editingItem ? 'Simpan Perubahan' : 'Simpan Agenda'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
