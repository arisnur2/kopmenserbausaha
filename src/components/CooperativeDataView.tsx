import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Download,
  Eye,
  FileText,
  FileUp,
  Files,
  Folder,
  FolderOpen,
  FolderUp,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  COOPERATIVE_DOC_CATEGORIES,
  CooperativeDocCategory,
  CooperativeDocumentItem,
  CooperativeSettings,
  RECRUITMENT_JOB_TYPES,
} from '../types';
import {
  deleteCooperativeDocument,
  saveCooperativeDocument,
} from '../services/cooperativeService';
import { getAuthHeaders } from '../services/portalSession';
import { formatBytes, formatDateLong, formatDateShort, todayIsoDate } from '../utils/formatters';
import { deleteFileFromServer, uploadFileToServer } from '../utils/uploadHelper';
import { KopSuratHeader } from './KopSuratHeader';

type DocumentPreviewPayload =
  | { kind: 'text'; content: string }
  | { kind: 'sheets'; sheets: { name: string; rows: string[][]; truncated?: boolean }[] }
  | { kind: 'unsupported'; ext?: string };

interface CooperativeDataViewProps {
  uid: string;
  category: CooperativeDocCategory;
  items: CooperativeDocumentItem[];
  settings: CooperativeSettings;
  showCreateModal: boolean;
  onOpenCreateModal: () => void;
  onCloseCreateModal: () => void;
}

interface BatchUploadItem {
  localId: string;
  file: File;
  relativePath?: string;
  folderName: string;
  title: string;
  docNumber: string;
  docYear: number;
  docDate: string;
  jobType: string;
  description: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  error?: string;
}

const SUPPORTED_UPLOAD_EXTS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.heic',
  '.heif',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.odt',
  '.ods',
  '.odp',
  '.rtf',
  '.txt',
  '.csv',
  '.zip',
]);

interface WebkitEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  fullPath?: string;
  file?: (success: (file: File) => void, error?: () => void) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: WebkitEntryLike[]) => void,
      error?: () => void
    ) => void;
  };
}

async function readAllDirectoryEntries(entry: WebkitEntryLike): Promise<WebkitEntryLike[]> {
  const reader = entry.createReader?.();
  if (!reader) return [];
  const all: WebkitEntryLike[] = [];
  while (true) {
    const batch = await new Promise<WebkitEntryLike[]>((resolve) => {
      reader.readEntries(
        (entries) => resolve(entries || []),
        () => resolve([])
      );
    });
    if (batch.length === 0) break;
    all.push(...batch);
  }
  return all;
}

async function collectFilesFromEntry(
  entry: WebkitEntryLike,
  prefix = ''
): Promise<{ file: File; relativePath: string }[]> {
  if (entry.isFile && entry.file) {
    const file = await new Promise<File | null>((resolve) => {
      entry.file?.(
        (f) => resolve(f),
        () => resolve(null)
      );
    });
    if (!file) return [];
    const rel = prefix ? `${prefix}/${file.name}` : file.name;
    return [{ file, relativePath: rel }];
  }
  if (entry.isDirectory) {
    const subEntries = await readAllDirectoryEntries(entry);
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const nested = await Promise.all(
      subEntries.map((child) => collectFilesFromEntry(child, nextPrefix))
    );
    return nested.flat();
  }
  return [];
}

async function extractFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<{ file: File; relativePath: string }[]> {
  const items = dataTransfer.items ? Array.from(dataTransfer.items) : [];
  const entries = items
    .map((item) =>
      typeof item.webkitGetAsEntry === 'function'
        ? (item.webkitGetAsEntry() as unknown as WebkitEntryLike | null)
        : null
    )
    .filter((entry): entry is WebkitEntryLike => entry !== null);

  if (entries.length > 0) {
    const collected = await Promise.all(entries.map((entry) => collectFilesFromEntry(entry)));
    return collected.flat();
  }

  return Array.from(dataTransfer.files || []).map((file) => ({
    file,
    relativePath: file.webkitRelativePath || file.name,
  }));
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function isIgnoredSystemFile(name: string): boolean {
  const lower = name.toLowerCase();
  return name.startsWith('.') || lower === 'thumbs.db' || lower === 'desktop.ini';
}

const CATEGORY_DESCRIPTIONS: Record<CooperativeDocCategory, string> = {
  'AD ART': 'Arsip Anggaran Dasar dan Anggaran Rumah Tangga Koperasi Konsumen Serba Usaha Pacitan.',
  'Peraturan Khusus': 'Kumpulan Peraturan Khusus Pengurus, Ketentuan Usaha, dan Kebijakan Internal Koperasi.',
  SOP: 'Standar Operasional Prosedur layanan simpan pinjam, pertokoan, keuangan, dan administrasi.',
  SK: 'Surat Keputusan Pengurus, Pengawas, penetapan panitia, dan pengangkatan karyawan.',
  Tupoksi: 'Dokumen Tugas Pokok dan Fungsi (Tupoksi) pengurus, pengawas, unit usaha, dan karyawan koperasi.',
  'Perjanjian Kerja': 'Kontrak kerja, kesepakatan kerja bersama, dan dokumen perjanjian kerja karyawan koperasi.',
  'Data Umum': 'Dokumen legalitas, perizinan, sertifikat, NIB, NPWP, dan arsip data umum koperasi (mendukung upload satuan, banyak berkas, maupun folder).',
  'Materi Presentasi': 'Bahan paparan rapat pengurus, sosialisasi anggota, presentasi RAT, dan pelatihan koperasi.',
  'Data RAT': 'Laporan pertanggungjawaban pengurus, laporan pengawas, berita acara, dan arsip Rapat Anggota Tahunan per tahun buku.',
  'Data RK RAPB': 'Dokumen Rencana Kerja dan Rencana Anggaran Pendapatan & Belanja Koperasi per tahun buku.',
  'Data Rapat Pengurus / Pengawas': 'Arsip berkas, materi, dan dokumen hasil Rapat Pengurus serta Dewan Pengawas per tahun.',
  'Rapat Anggota': 'Dokumen penyelenggaraan, undangan, daftar hadir, dan keputusan Rapat Anggota koperasi per tahun.',
  'Rekruitmen Karyawan': 'Arsip berkas lamaran, CV, dan dokumen rekruitmen karyawan berdasarkan tanggal, tahun, dan jenis pekerjaan (mendukung upload satuan maupun banyak berkas sekaligus).',
  'Data Karyawan': 'Arsip data kepegawaian, biodata karyawan, KTP/KK, kontrak kerja, sertifikat, dan dokumen administrasi SDM koperasi (mendukung upload satuan, banyak berkas, maupun folder).',
};

function getEffectiveDocYear(item: CooperativeDocumentItem): number {
  if (item.docYear && Number.isFinite(item.docYear)) return item.docYear;
  const fromDate = Number((item.docDate || '').slice(0, 4));
  return fromDate >= 1950 && fromDate <= 2100 ? fromDate : new Date().getFullYear();
}

function cleanFileTitle(name: string): string {
  const base = name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return (base || name).slice(0, 200);
}

function extractFolderPath(relativePath?: string): string {
  if (!relativePath) return '';
  const normalized = relativePath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const lastSlash = normalized.lastIndexOf('/');
  if (lastSlash <= 0) return '';
  return normalized.slice(0, lastSlash).slice(0, 160);
}

export function CooperativeDataView({
  uid,
  category,
  items,
  settings,
  showCreateModal,
  onOpenCreateModal,
  onCloseCreateModal,
}: CooperativeDataViewProps) {
  const currentYear = new Date().getFullYear();
  const isRecruitment = category === 'Rekruitmen Karyawan';
  const isEmployeeData = category === 'Data Karyawan';
  const isFolderBrowserCategory = category === 'Data Karyawan' || category === 'Data Umum';

  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [jobTypeFilter, setJobTypeFilter] = useState<string>('ALL');
  const [activeFolderPath, setActiveFolderPath] = useState<string>('');

  const [editingItem, setEditingItem] = useState<CooperativeDocumentItem | null>(null);
  const [previewDoc, setPreviewDoc] = useState<CooperativeDocumentItem | null>(null);
  const [viewOnlyDoc, setViewOnlyDoc] = useState<CooperativeDocumentItem | null>(null);
  const [viewOnlyLoading, setViewOnlyLoading] = useState(false);
  const [viewOnlyError, setViewOnlyError] = useState<string | null>(null);
  const [viewOnlyPayload, setViewOnlyPayload] = useState<DocumentPreviewPayload | null>(null);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const pdfFrameRef = useRef<HTMLIFrameElement | null>(null);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [folderNotice, setFolderNotice] = useState<string | null>(null);
  const [uploadMode, setUploadMode] = useState<'single' | 'batch' | 'folder'>('single');

  // Form states (shared defaults & single-upload mode)
  const [docCategory, setDocCategory] = useState<CooperativeDocCategory>(category);
  const [docYear, setDocYear] = useState<number>(currentYear);
  const [docDate, setDocDate] = useState(todayIsoDate());
  const [selectedJobPreset, setSelectedJobPreset] = useState<string>(RECRUITMENT_JOB_TYPES[0]);
  const [customJobType, setCustomJobType] = useState('');
  const [folderName, setFolderName] = useState('');
  const [docNumber, setDocNumber] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [fileUrl, setFileUrl] = useState('');

  // Batch multi-upload & folder queue
  const [batchQueue, setBatchQueue] = useState<BatchUploadItem[]>([]);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const isModalOpen = showCreateModal || editingItem !== null;
  const effectiveModalIsRecruitment = docCategory === 'Rekruitmen Karyawan';
  const effectiveModalIsFolderEnabled = docCategory === 'Data Karyawan' || docCategory === 'Data Umum';
  const resolvedDefaultJobType =
    selectedJobPreset === 'Lainnya'
      ? customJobType.trim() || 'Lainnya'
      : selectedJobPreset;

  const yearOptions = useMemo(() => {
    const years = new Set<number>();
    for (let y = currentYear + 2; y >= 2015; y--) {
      years.add(y);
    }
    items.forEach((item) => {
      if (item.category === category) {
        years.add(getEffectiveDocYear(item));
      }
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [items, category, currentYear]);

  const availableJobTypes = useMemo(() => {
    const set = new Set<string>(RECRUITMENT_JOB_TYPES);
    items.forEach((item) => {
      if (item.category === 'Rekruitmen Karyawan' && item.jobType?.trim()) {
        set.add(item.jobType.trim());
      }
    });
    return Array.from(set);
  }, [items]);

  const existingFolders = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      if (item.category === docCategory && item.folderName?.trim()) {
        set.add(item.folderName.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [items, docCategory]);

  const resetFormDefaults = (preferredMode: 'single' | 'batch' | 'folder' = 'single') => {
    setUploadMode(preferredMode);
    setDocCategory(category);
    setDocYear(yearFilter !== 'ALL' ? Number(yearFilter) : currentYear);
    setDocDate(dateFilter || todayIsoDate());
    setSelectedJobPreset(
      jobTypeFilter !== 'ALL' && RECRUITMENT_JOB_TYPES.includes(jobTypeFilter as (typeof RECRUITMENT_JOB_TYPES)[number])
        ? jobTypeFilter
        : jobTypeFilter !== 'ALL'
          ? 'Lainnya'
          : RECRUITMENT_JOB_TYPES[0]
    );
    setCustomJobType(
      jobTypeFilter !== 'ALL' && !RECRUITMENT_JOB_TYPES.includes(jobTypeFilter as (typeof RECRUITMENT_JOB_TYPES)[number])
        ? jobTypeFilter
        : ''
    );
    setFolderName(isFolderBrowserCategory ? activeFolderPath : '');
    setDocNumber('');
    setTitle('');
    setDescription('');
    setFileName('');
    setMimeType('');
    setFileSize(0);
    setFileUrl('');
    setBatchQueue([]);
    setBatchProgress(null);
    setFolderNotice(null);
    setFormError(null);
  };

  useEffect(() => {
    setActiveFolderPath('');
  }, [category]);

  useEffect(() => {
    if (showCreateModal && !editingItem) {
      setDocCategory(category);
      setDocYear(yearFilter !== 'ALL' ? Number(yearFilter) : currentYear);
      setDocDate(dateFilter || todayIsoDate());
      setFolderName(isFolderBrowserCategory ? activeFolderPath : '');
      setDocNumber('');
      setTitle('');
      setDescription('');
      setFileName('');
      setMimeType('');
      setFileSize(0);
      setFileUrl('');
      setBatchQueue([]);
      setBatchProgress(null);
      setFolderNotice(null);
      setFormError(null);
    }
  }, [
    showCreateModal,
    editingItem,
    category,
    yearFilter,
    dateFilter,
    currentYear,
    isFolderBrowserCategory,
    activeFolderPath,
  ]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (item.category !== category) return false;
      const itemYear = getEffectiveDocYear(item);
      if (yearFilter !== 'ALL' && itemYear !== Number(yearFilter)) return false;
      if (isRecruitment && dateFilter && item.docDate !== dateFilter) return false;
      if (isRecruitment && jobTypeFilter !== 'ALL') {
        const itemJob = (item.jobType || '').trim();
        if (itemJob !== jobTypeFilter) return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        String(itemYear).includes(q) ||
        (item.folderName || '').toLowerCase().includes(q) ||
        (item.jobType || '').toLowerCase().includes(q) ||
        (item.docNumber || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q)
      );
    });
  }, [items, category, yearFilter, dateFilter, jobTypeFilter, isRecruitment, searchQuery]);

  const isSearching = searchQuery.trim() !== '';

  const folderBrowserData = useMemo(() => {
    if (!isFolderBrowserCategory || isSearching) {
      return {
        subfolders: [] as {
          name: string;
          fullPath: string;
          fileCount: number;
          subfolderCount: number;
          latestDate: string;
        }[],
        directFiles: filteredItems,
      };
    }

    const folderMap = new Map<
      string,
      {
        name: string;
        fullPath: string;
        fileCount: number;
        nestedFolders: Set<string>;
        latestDate: string;
      }
    >();
    const directFiles: CooperativeDocumentItem[] = [];

    for (const item of filteredItems) {
      const itemFolder = (item.folderName || '').trim();
      if (itemFolder === activeFolderPath) {
        directFiles.push(item);
        continue;
      }

      if (activeFolderPath === '') {
        if (!itemFolder) {
          directFiles.push(item);
          continue;
        }
        const segments = itemFolder.split('/').filter(Boolean);
        const topSeg = segments[0];
        if (!topSeg) continue;
        const entry = folderMap.get(topSeg) || {
          name: topSeg,
          fullPath: topSeg,
          fileCount: 0,
          nestedFolders: new Set<string>(),
          latestDate: item.docDate || '',
        };
        entry.fileCount += 1;
        if (segments.length > 1) {
          entry.nestedFolders.add(segments.slice(0, 2).join('/'));
        }
        if ((item.docDate || '') > entry.latestDate) {
          entry.latestDate = item.docDate || '';
        }
        folderMap.set(topSeg, entry);
      } else if (itemFolder.startsWith(`${activeFolderPath}/`)) {
        const rest = itemFolder.slice(activeFolderPath.length + 1);
        const segments = rest.split('/').filter(Boolean);
        const nextSeg = segments[0];
        if (!nextSeg) continue;
        const fullPath = `${activeFolderPath}/${nextSeg}`;
        const entry = folderMap.get(nextSeg) || {
          name: nextSeg,
          fullPath,
          fileCount: 0,
          nestedFolders: new Set<string>(),
          latestDate: item.docDate || '',
        };
        entry.fileCount += 1;
        if (segments.length > 1) {
          entry.nestedFolders.add(`${fullPath}/${segments[1]}`);
        }
        if ((item.docDate || '') > entry.latestDate) {
          entry.latestDate = item.docDate || '';
        }
        folderMap.set(nextSeg, entry);
      }
    }

    const subfolders = Array.from(folderMap.values())
      .map((f) => ({
        name: f.name,
        fullPath: f.fullPath,
        fileCount: f.fileCount,
        subfolderCount: f.nestedFolders.size,
        latestDate: f.latestDate,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));

    return { subfolders, directFiles };
  }, [isFolderBrowserCategory, isSearching, filteredItems, activeFolderPath]);

  const printItems = useMemo(() => {
    if (isFolderBrowserCategory && !isSearching && activeFolderPath) {
      return filteredItems.filter((item) => {
        const f = (item.folderName || '').trim();
        return f === activeFolderPath || f.startsWith(`${activeFolderPath}/`);
      });
    }
    return filteredItems;
  }, [isFolderBrowserCategory, isSearching, activeFolderPath, filteredItems]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    yearFilter !== 'ALL' ||
    (isRecruitment && (dateFilter !== '' || jobTypeFilter !== 'ALL'));

  const clearAllFilters = () => {
    setSearchQuery('');
    setYearFilter('ALL');
    setDateFilter('');
    setJobTypeFilter('ALL');
  };

  const openNew = (mode: 'single' | 'batch' | 'folder' = 'single') => {
    setEditingItem(null);
    resetFormDefaults(mode);
    onOpenCreateModal();
  };

  const openEdit = (item: CooperativeDocumentItem) => {
    setEditingItem(item);
    setUploadMode('single');
    setDocCategory(item.category);
    setDocYear(getEffectiveDocYear(item));
    setDocDate(item.docDate);
    const existingJob = (item.jobType || '').trim();
    if (!existingJob) {
      setSelectedJobPreset(RECRUITMENT_JOB_TYPES[0]);
      setCustomJobType('');
    } else if (RECRUITMENT_JOB_TYPES.includes(existingJob as (typeof RECRUITMENT_JOB_TYPES)[number])) {
      setSelectedJobPreset(existingJob);
      setCustomJobType('');
    } else {
      setSelectedJobPreset('Lainnya');
      setCustomJobType(existingJob);
    }
    setFolderName(item.folderName || '');
    setDocNumber(item.docNumber || '');
    setTitle(item.title);
    setDescription(item.description || '');
    setFileName(item.fileName);
    setMimeType(item.mimeType);
    setFileSize(item.fileSize);
    setFileUrl(item.fileUrl);
    setBatchQueue([]);
    setBatchProgress(null);
    setFolderNotice(null);
    setFormError(null);
  };

  const closeModal = () => {
    if (saving) return;
    setEditingItem(null);
    setBatchQueue([]);
    setBatchProgress(null);
    setFolderNotice(null);
    onCloseCreateModal();
  };

  const enqueueFilesForBatch = (
    input: FileList | File[] | { file: File; relativePath?: string }[],
    targetMode: 'batch' | 'folder' = uploadMode === 'folder' ? 'folder' : 'batch'
  ) => {
    const entries: { file: File; relativePath?: string }[] = Array.from(input as ArrayLike<File | { file: File; relativePath?: string }>).map(
      (entry) =>
        entry instanceof File
          ? { file: entry, relativePath: entry.webkitRelativePath || entry.name }
          : entry
    );

    if (entries.length === 0) return;

    const validEntries: { file: File; relativePath?: string }[] = [];
    let skippedCount = 0;

    for (const entry of entries) {
      const { file } = entry;
      if (isIgnoredSystemFile(file.name) || file.size === 0) {
        skippedCount += 1;
        continue;
      }
      const ext = getFileExtension(file.name);
      if (!SUPPORTED_UPLOAD_EXTS.has(ext)) {
        skippedCount += 1;
        continue;
      }
      validEntries.push(entry);
    }

    if (validEntries.length === 0) {
      setUploadMode(targetMode);
      setFolderNotice(null);
      setFormError(
        'Tidak ada berkas berformat valid yang ditemukan (gunakan PDF, Word, Excel, PowerPoint, Gambar, TXT, CSV, atau ZIP).'
      );
      return;
    }

    const baseFolder = folderName.trim();
    const detectedTopFolders = new Set<string>();

    const newRows: BatchUploadItem[] = validEntries.map(({ file, relativePath }, idx) => {
      const detectedFolder = extractFolderPath(relativePath);
      const resolvedRowFolder = detectedFolder
        ? baseFolder &&
          detectedFolder !== baseFolder &&
          !detectedFolder.startsWith(`${baseFolder}/`)
          ? `${baseFolder}/${detectedFolder}`.slice(0, 160)
          : detectedFolder
        : baseFolder;

      if (resolvedRowFolder) {
        detectedTopFolders.add(resolvedRowFolder.split('/')[0]);
      }

      return {
        localId: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        relativePath,
        folderName: resolvedRowFolder,
        title: cleanFileTitle(file.name),
        docNumber: docNumber.trim()
          ? validEntries.length > 1
            ? `${docNumber.trim()}-${batchQueue.length + idx + 1}`
            : docNumber.trim()
          : '',
        docYear,
        docDate,
        jobType: effectiveModalIsRecruitment ? resolvedDefaultJobType : '',
        description: description.trim(),
        status: 'pending',
      };
    });

    setBatchQueue((prev) => [...prev, ...newRows]);
    setUploadMode(targetMode);
    setFormError(null);

    const folderLabel =
      detectedTopFolders.size === 1
        ? `Folder "${Array.from(detectedTopFolders)[0]}"`
        : detectedTopFolders.size > 1
          ? `${detectedTopFolders.size} folder`
          : '';

    setFolderNotice(
      skippedCount > 0
        ? `${validEntries.length} berkas dimasukkan ke antrean${folderLabel ? ` (${folderLabel} akan dibuat otomatis)` : ''} — ${skippedCount} file sistem/kosong/format tidak didukung dilewati.`
        : targetMode === 'folder' || folderLabel
          ? `${validEntries.length} berkas berhasil dimasukkan ke antrean${folderLabel ? ` · ${folderLabel} akan dibuat otomatis saat disimpan` : ''}.`
          : null
    );
  };

  const handleSingleOrAutoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    if (!editingItem && files.length > 1) {
      enqueueFilesForBatch(files, 'batch');
      return;
    }

    const file = files[0];
    setUploading(true);
    setFormError(null);
    try {
      const uploaded = await uploadFileToServer(file);
      setFileName(uploaded.name);
      setMimeType(uploaded.mimeType);
      setFileSize(uploaded.size);
      setFileUrl(uploaded.url);
      if (!title.trim()) {
        setTitle(cleanFileTitle(uploaded.name));
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunggah dokumen.');
    } finally {
      setUploading(false);
    }
  };

  const handleBatchFilePicker = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      enqueueFilesForBatch(e.target.files, 'batch');
    }
    e.target.value = '';
  };

  const handleFolderPicker = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      enqueueFilesForBatch(e.target.files, 'folder');
    }
    e.target.value = '';
  };

  const handleDropFiles = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    if (editingItem) return;
    const dropped = await extractFilesFromDataTransfer(e.dataTransfer);
    if (dropped.length > 0) {
      const hasNestedFolder = dropped.some(
        (d) => d.relativePath && d.relativePath.includes('/')
      );
      enqueueFilesForBatch(
        dropped,
        hasNestedFolder || uploadMode === 'folder' ? 'folder' : 'batch'
      );
    }
  };

  const updateBatchRow = (localId: string, patch: Partial<BatchUploadItem>) => {
    setBatchQueue((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row))
    );
  };

  const removeBatchRow = (localId: string) => {
    setBatchQueue((prev) => prev.filter((row) => row.localId !== localId));
  };

  const applyDefaultsToPendingQueue = () => {
    setBatchQueue((prev) =>
      prev.map((row) =>
        row.status === 'done'
          ? row
          : {
              ...row,
              docYear,
              docDate,
              jobType: effectiveModalIsRecruitment ? resolvedDefaultJobType : '',
              folderName: row.folderName || folderName.trim(),
              description: description.trim() || row.description,
            }
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if ((uploadMode === 'batch' || uploadMode === 'folder') && !editingItem) {
      const pendingRows = batchQueue.filter((row) => row.status !== 'done');
      if (pendingRows.length === 0) {
        setFormError('Pilih minimal 1 berkas atau folder dokumen untuk diunggah.');
        return;
      }
      const invalidRow = pendingRows.find((r) => !r.title.trim() || !r.docDate);
      if (invalidRow) {
        setFormError('Pastikan semua berkas di antrean memiliki judul dan tanggal.');
        return;
      }

      setSaving(true);
      setFormError(null);
      setBatchProgress({ done: 0, total: pendingRows.length });

      let successCount = 0;
      let failCount = 0;
      const createdFolders: string[] = [];

      for (let i = 0; i < pendingRows.length; i++) {
        const row = pendingRows[i];
        updateBatchRow(row.localId, { status: 'uploading', error: undefined });
        try {
          const uploaded = await uploadFileToServer(row.file);
          const effectiveRowFolder = (row.folderName || folderName).trim();
          await saveCooperativeDocument(
            uid,
            {
              category: docCategory,
              docYear: row.docYear,
              docNumber: row.docNumber.trim() || undefined,
              jobType: effectiveModalIsRecruitment
                ? row.jobType.trim() || resolvedDefaultJobType
                : undefined,
              folderName: effectiveRowFolder || undefined,
              title: row.title.trim(),
              docDate: row.docDate,
              description: row.description.trim() || undefined,
              fileName: uploaded.name,
              mimeType: uploaded.mimeType,
              fileSize: uploaded.size,
              fileUrl: uploaded.url,
            },
            null
          );
          if (effectiveRowFolder) {
            createdFolders.push(effectiveRowFolder.split('/')[0]);
          }
          updateBatchRow(row.localId, { status: 'done' });
          successCount += 1;
        } catch (err) {
          failCount += 1;
          updateBatchRow(row.localId, {
            status: 'error',
            error: err instanceof Error ? err.message : 'Gagal mengunggah berkas.',
          });
        }
        setBatchProgress({ done: i + 1, total: pendingRows.length });
      }

      setSaving(false);
      if (failCount === 0 && successCount > 0) {
        if (isFolderBrowserCategory && createdFolders.length > 0 && !activeFolderPath) {
          // Stay at root so newly created folder card(s) are immediately visible
          setActiveFolderPath('');
        }
        setEditingItem(null);
        setBatchQueue([]);
        setBatchProgress(null);
        setFolderNotice(null);
        onCloseCreateModal();
      } else if (failCount > 0) {
        setFormError(
          `${successCount} berkas berhasil disimpan, ${failCount} berkas gagal. Silakan periksa dan coba ulang.`
        );
      }
      return;
    }

    // Single upload / Edit flow
    if (!title.trim() || !docDate || !fileUrl) {
      setFormError('Judul dokumen, tanggal, dan berkas unggahan wajib diisi.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await saveCooperativeDocument(
        uid,
        {
          category: docCategory,
          docYear,
          docNumber: docNumber.trim() || undefined,
          jobType: effectiveModalIsRecruitment ? resolvedDefaultJobType : undefined,
          folderName: folderName.trim() || undefined,
          title: title.trim(),
          docDate,
          description: description.trim() || undefined,
          fileName,
          mimeType,
          fileSize,
          fileUrl,
        },
        editingItem
      );
      setEditingItem(null);
      onCloseCreateModal();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan dokumen.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: CooperativeDocumentItem) => {
    await deleteCooperativeDocument(item.id);
    await deleteFileFromServer(item.fileUrl);
    if (previewDoc?.id === item.id) {
      setPreviewDoc(null);
    }
    if (viewOnlyDoc?.id === item.id) {
      setViewOnlyDoc(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setViewOnlyError(null);
    setViewOnlyPayload(null);
    setActiveSheetIdx(0);

    if (!viewOnlyDoc) {
      setViewOnlyLoading(false);
      return;
    }

    const isImg =
      viewOnlyDoc.mimeType.toLowerCase().startsWith('image/') ||
      /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(viewOnlyDoc.fileName);
    const isPdf =
      viewOnlyDoc.mimeType.toLowerCase().includes('pdf') ||
      viewOnlyDoc.fileName.toLowerCase().endsWith('.pdf');

    if (isImg || isPdf) {
      setViewOnlyLoading(false);
      return;
    }

    if (!viewOnlyDoc.fileUrl.startsWith('/api/uploads/')) {
      setViewOnlyLoading(false);
      setViewOnlyPayload({
        kind: 'unsupported',
        ext: getFileExtension(viewOnlyDoc.fileName),
      });
      return;
    }

    const storedName = viewOnlyDoc.fileUrl.replace('/api/uploads/', '').split('?')[0];
    setViewOnlyLoading(true);
    (async () => {
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/uploads/${encodeURIComponent(storedName)}/preview`, {
          headers,
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'Gagal memuat pratinjau dokumen.');
        }
        const payload = (await res.json()) as DocumentPreviewPayload;
        if (!cancelled) {
          setViewOnlyPayload(payload);
        }
      } catch (err) {
        if (!cancelled) {
          setViewOnlyError(
            err instanceof Error ? err.message : 'Gagal membaca isi dokumen.'
          );
        }
      } finally {
        if (!cancelled) {
          setViewOnlyLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [viewOnlyDoc]);

  const handlePrintPreviewDoc = () => {
    if (!previewDoc) return;
    const isPdf =
      previewDoc.mimeType.toLowerCase().includes('pdf') ||
      previewDoc.fileName.toLowerCase().endsWith('.pdf');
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

  const isPreviewImage = (doc: CooperativeDocumentItem) =>
    doc.mimeType.toLowerCase().startsWith('image/') ||
    /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(doc.fileName);

  const isPreviewPdf = (doc: CooperativeDocumentItem) =>
    doc.mimeType.toLowerCase().includes('pdf') || doc.fileName.toLowerCase().endsWith('.pdf');

  const printSubtitle = useMemo(() => {
    const parts = [`DAFTAR ARSIP DOKUMEN ${category.toUpperCase()}`];
    if (yearFilter !== 'ALL') parts.push(`TAHUN ${yearFilter}`);
    if (isFolderBrowserCategory && activeFolderPath && !isSearching) {
      parts.push(`FOLDER: ${activeFolderPath.toUpperCase()}`);
    }
    if (isRecruitment && jobTypeFilter !== 'ALL') {
      parts.push(`PEKERJAAN: ${jobTypeFilter.toUpperCase()}`);
    }
    if (isRecruitment && dateFilter) {
      parts.push(`TANGGAL ${formatDateShort(dateFilter)}`);
    }
    return parts.join(' · ');
  }, [
    category,
    yearFilter,
    isFolderBrowserCategory,
    activeFolderPath,
    isSearching,
    isRecruitment,
    jobTypeFilter,
    dateFilter,
  ]);

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="no-print bg-white border border-slate-200/90 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Dokumen {category} ({filteredItems.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{CATEGORY_DESCRIPTIONS[category]}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPreviewDoc(null);
                setViewOnlyDoc(null);
                setTimeout(() => window.print(), 50);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Daftar {category}</span>
            </button>
            <button
              type="button"
              onClick={() => openNew('folder')}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B4F3B] bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderUp className="w-3.5 h-3.5" />
              <span>Upload Folder</span>
            </button>
            <button
              type="button"
              onClick={() => openNew('batch')}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B4F3B] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Files className="w-3.5 h-3.5" />
              <span>Upload Banyak Sekaligus</span>
            </button>
            <button
              type="button"
              onClick={() => openNew('single')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Upload Satu Data</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row flex-wrap gap-3 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isRecruitment
                  ? 'Cari nama pelamar, judul, jenis pekerjaan, tahun, atau nama berkas...'
                  : isEmployeeData
                    ? 'Cari nama karyawan, nama folder, judul, tahun, atau nama berkas...'
                    : isFolderBrowserCategory
                      ? `Cari nama folder, judul, nomor dokumen, tahun, atau nama berkas ${category}...`
                      : `Cari judul, tahun, nomor dokumen, atau nama berkas ${category}...`
              }
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isRecruitment && (
              <>
                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="filter-tanggal-data"
                    className="text-xs font-semibold text-slate-600 whitespace-nowrap"
                  >
                    Tanggal:
                  </label>
                  <input
                    id="filter-tanggal-data"
                    type="date"
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value)}
                    className="px-2.5 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <label
                    htmlFor="filter-pekerjaan-data"
                    className="text-xs font-semibold text-slate-600 whitespace-nowrap"
                  >
                    Jenis Pekerjaan:
                  </label>
                  <select
                    id="filter-pekerjaan-data"
                    value={jobTypeFilter}
                    onChange={(e) => setJobTypeFilter(e.target.value)}
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700 max-w-[200px]"
                  >
                    <option value="ALL">Semua Pekerjaan</option>
                    {availableJobTypes.map((job) => (
                      <option key={job} value={job}>
                        {job}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div className="flex items-center gap-1.5">
              <label
                htmlFor="filter-tahun-data"
                className="text-xs font-semibold text-slate-600 whitespace-nowrap"
              >
                Tahun:
              </label>
              <select
                id="filter-tahun-data"
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="px-3 py-2 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-700"
              >
                <option value="ALL">Semua Tahun</option>
                {yearOptions.map((yr) => (
                  <option key={yr} value={String(yr)}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                title="Reset semua filter"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Folder Browser for Data Umum & Data Karyawan */}
      {isFolderBrowserCategory &&
        !isSearching &&
        (activeFolderPath !== '' || folderBrowserData.subfolders.length > 0) && (
          <div className="no-print bg-white border border-slate-200/90 rounded-xl p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveFolderPath('')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    activeFolderPath === ''
                      ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                  <span>Semua Folder</span>
                </button>
                {activeFolderPath
                  .split('/')
                  .filter(Boolean)
                  .map((segment, idx, arr) => {
                    const segPath = arr.slice(0, idx + 1).join('/');
                    const isLast = idx === arr.length - 1;
                    return (
                      <React.Fragment key={segPath}>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                        <button
                          type="button"
                          onClick={() => setActiveFolderPath(segPath)}
                          className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                            isLast
                              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                          }`}
                        >
                          {segment}
                        </button>
                      </React.Fragment>
                    );
                  })}
              </div>

              {activeFolderPath !== '' && (
                <button
                  type="button"
                  onClick={() => {
                    const parts = activeFolderPath.split('/').filter(Boolean);
                    parts.pop();
                    setActiveFolderPath(parts.join('/'));
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali</span>
                </button>
              )}
            </div>

            {folderBrowserData.subfolders.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                {folderBrowserData.subfolders.map((folder) => (
                  <button
                    key={folder.fullPath}
                    type="button"
                    onClick={() => setActiveFolderPath(folder.fullPath)}
                    className="group text-left p-3.5 bg-slate-50/70 hover:bg-emerald-50/60 border border-slate-200 hover:border-emerald-500 rounded-xl transition-all flex items-start gap-3 cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-amber-100/90 border border-amber-200 flex items-center justify-center shrink-0 group-hover:bg-amber-200/80 transition-colors">
                      <Folder className="w-4 h-4 text-amber-700" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 truncate group-hover:text-emerald-950">
                        {folder.name}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
                        {folder.fileCount} berkas
                        {folder.subfolderCount > 0 ? ` · ${folder.subfolderCount} subfolder` : ''}
                      </p>
                      {folder.latestDate && (
                        <p className="text-[10px] text-slate-400 mt-0.5 font-mono-tabular">
                          Update: {formatDateShort(folder.latestDate)}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

      {/* Document Table */}
      {(!isFolderBrowserCategory ||
        isSearching ||
        folderBrowserData.directFiles.length > 0 ||
        folderBrowserData.subfolders.length === 0) && (
        <div className="no-print bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          {(isFolderBrowserCategory && !isSearching
            ? folderBrowserData.directFiles.length === 0
            : filteredItems.length === 0) ? (
            <div className="p-12 text-center">
              <FileText className="w-8 h-8 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-900">
                Belum ada dokumen {category}
                {activeFolderPath ? ` di folder "${activeFolderPath}"` : ''}
                {yearFilter !== 'ALL' ? ` untuk Tahun ${yearFilter}` : ''}
                {isRecruitment && jobTypeFilter !== 'ALL' ? ` (${jobTypeFilter})` : ''}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isRecruitment
                  ? 'Unggah berkas lamaran, CV, atau dokumen seleksi satu per satu maupun banyak berkas sekaligus sesuai tanggal, tahun, dan jenis pekerjaan.'
                  : isFolderBrowserCategory
                    ? 'Unggah satu data, banyak berkas sekaligus, atau pilih folder dari komputer—nama folder akan otomatis dibuat di sini.'
                    : `Unggah berkas PDF, Word, Excel, PowerPoint, atau hasil pindai dokumen ${category} berdasarkan tahun agar tersimpan rapi dan siap cetak.`}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openNew('single')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] rounded-lg transition-colors cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Upload Satu Data</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNew('batch')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B4F3B] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                >
                  <Files className="w-3.5 h-3.5" />
                  <span>Upload Banyak Sekaligus</span>
                </button>
                <button
                  type="button"
                  onClick={() => openNew('folder')}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B4F3B] bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors cursor-pointer"
                >
                  <FolderUp className="w-3.5 h-3.5" />
                  <span>Upload Folder</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Tahun</th>
                    <th className="py-3 px-3 whitespace-nowrap">Tanggal</th>
                    {isRecruitment && <th className="py-3 px-3 whitespace-nowrap">Jenis Pekerjaan</th>}
                    {isFolderBrowserCategory && isSearching && (
                      <th className="py-3 px-3 whitespace-nowrap">Folder</th>
                    )}
                    <th className="py-3 px-3 whitespace-nowrap">Nomor Dokumen</th>
                    <th className="py-3 px-3">
                      {isRecruitment ? 'Nama Pelamar / Judul & Keterangan' : 'Judul & Keterangan'}
                    </th>
                    <th className="py-3 px-3 whitespace-nowrap">Berkas</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Aksi & Cetak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {(isFolderBrowserCategory && !isSearching
                    ? folderBrowserData.directFiles
                    : filteredItems
                  ).map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 align-top whitespace-nowrap font-mono-tabular font-semibold text-emerald-900">
                        {getEffectiveDocYear(item)}
                      </td>
                      <td className="py-3.5 px-3 align-top whitespace-nowrap font-mono-tabular text-slate-700">
                        {formatDateShort(item.docDate)}
                      </td>
                      {isRecruitment && (
                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          {item.jobType ? (
                            <span className="inline-block px-2 py-0.5 text-[11px] font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded">
                              {item.jobType}
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      )}
                      {isFolderBrowserCategory && isSearching && (
                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          {item.folderName ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery('');
                                setActiveFolderPath(item.folderName || '');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded cursor-pointer"
                            >
                              <Folder className="w-3 h-3 text-amber-700" />
                              <span>{item.folderName}</span>
                            </button>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                      )}
                      <td className="py-3.5 px-3 align-top whitespace-nowrap font-mono-tabular text-slate-800">
                        {item.docNumber || '-'}
                      </td>
                      <td className="py-3.5 px-3 align-top max-w-md">
                        <p className="font-semibold text-slate-900">{item.title}</p>
                        {item.description && (
                          <p className="mt-0.5 text-[11px] text-slate-500 line-clamp-2">
                            {item.description}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-3 align-top whitespace-nowrap">
                        <a
                          href={item.fileUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-emerald-800 hover:underline block max-w-[200px] truncate"
                        >
                          {item.fileName}
                        </a>
                        <span className="text-[11px] text-slate-500 font-mono-tabular">
                          {formatBytes(item.fileSize)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewDoc(null);
                              setViewOnlyDoc(item);
                            }}
                            title="Lihat isi dokumen tanpa download"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setViewOnlyDoc(null);
                              setPreviewDoc(item);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Cetak</span>
                          </button>
                          <a
                            href={item.fileUrl}
                            download={item.fileName}
                            title="Unduh berkas"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            title="Ubah dokumen"
                            className="p-1.5 text-slate-500 hover:text-slate-900 rounded hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            title="Hapus dokumen"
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
      )}

      {/* Print-Only Area: Either Single Document Sheet or Category Ledger */}
      <div className="print-only">
        {previewDoc ? (
          <div>
            <KopSuratHeader
              settings={settings}
              subtitle={`ARSIP DOKUMEN ${previewDoc.category.toUpperCase()}`}
            />
            <div className="mb-4 text-xs space-y-1">
              <p className="font-bold text-sm text-slate-900">{previewDoc.title}</p>
              <p className="text-slate-700 font-mono-tabular">
                Tahun: {getEffectiveDocYear(previewDoc)} · Nomor: {previewDoc.docNumber || '-'} · Tanggal: {formatDateLong(previewDoc.docDate)}
                {previewDoc.jobType ? ` · Jenis Pekerjaan: ${previewDoc.jobType}` : ''}
                {previewDoc.folderName ? ` · Folder: ${previewDoc.folderName}` : ''}
              </p>
              {previewDoc.description && (
                <p className="text-slate-700 pt-1">{previewDoc.description}</p>
              )}
            </div>
            {isPreviewImage(previewDoc) ? (
              <div className="mt-4">
                <img
                  src={previewDoc.fileUrl}
                  alt={previewDoc.title}
                  referrerPolicy="no-referrer"
                  className="w-full max-h-[850px] object-contain"
                />
              </div>
            ) : (
              <div className="mt-4 p-4 border border-slate-300 rounded text-xs">
                <p className="font-semibold">Berkas Terlampir:</p>
                <p className="mt-1 font-mono-tabular">
                  {previewDoc.fileName} ({formatBytes(previewDoc.fileSize)})
                </p>
              </div>
            )}
          </div>
        ) : (
          <div>
            <KopSuratHeader settings={settings} subtitle={printSubtitle} />
            <table className="w-full border-collapse border border-slate-400 text-[11px]">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-400 px-2 py-1.5 text-center w-8">No</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-center w-14">Tahun</th>
                  <th className="border border-slate-400 px-2 py-1.5 text-left w-24">Tanggal</th>
                  {isRecruitment && (
                    <th className="border border-slate-400 px-2 py-1.5 text-left w-36">
                      Jenis Pekerjaan
                    </th>
                  )}
                  {isFolderBrowserCategory && (
                    <th className="border border-slate-400 px-2 py-1.5 text-left w-36">
                      Folder
                    </th>
                  )}
                  <th className="border border-slate-400 px-2 py-1.5 text-left w-32">
                    Nomor Dokumen
                  </th>
                  <th className="border border-slate-400 px-2 py-1.5 text-left">
                    Judul & Keterangan
                  </th>
                  <th className="border border-slate-400 px-2 py-1.5 text-left w-40">Nama Berkas</th>
                </tr>
              </thead>
              <tbody>
                {printItems.map((item, idx) => (
                  <tr key={item.id}>
                    <td className="border border-slate-400 px-2 py-1.5 text-center font-mono-tabular">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5 text-center font-mono-tabular font-semibold">
                      {getEffectiveDocYear(item)}
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5 font-mono-tabular">
                      {formatDateShort(item.docDate)}
                    </td>
                    {isRecruitment && (
                      <td className="border border-slate-400 px-2 py-1.5">
                        {item.jobType || '-'}
                      </td>
                    )}
                    {isFolderBrowserCategory && (
                      <td className="border border-slate-400 px-2 py-1.5">
                        {item.folderName || '-'}
                      </td>
                    )}
                    <td className="border border-slate-400 px-2 py-1.5 font-mono-tabular">
                      {item.docNumber || '-'}
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5">
                      <div className="font-semibold">{item.title}</div>
                      {item.description && (
                        <div className="text-[10px] text-slate-700 mt-0.5">{item.description}</div>
                      )}
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5">
                      {item.fileName} ({formatBytes(item.fileSize)})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Document Print Preview Modal */}
      {previewDoc && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-emerald-800">
                  {previewDoc.category} · Tahun {getEffectiveDocYear(previewDoc)}
                  {previewDoc.jobType ? ` · ${previewDoc.jobType}` : ''} ·{' '}
                  <span className="font-mono-tabular">{formatDateLong(previewDoc.docDate)}</span>
                </p>
                <h3 className="text-sm font-bold text-slate-900 truncate">{previewDoc.title}</h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewDoc.fileUrl}
                  download={previewDoc.fileName}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh</span>
                </a>
                <button
                  type="button"
                  onClick={handlePrintPreviewDoc}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Dokumen</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 overflow-auto p-4">
              {isPreviewPdf(previewDoc) ? (
                <iframe
                  ref={pdfFrameRef}
                  src={previewDoc.fileUrl}
                  title={previewDoc.title}
                  className="w-full h-[70vh] bg-white border border-slate-200 rounded-lg"
                />
              ) : isPreviewImage(previewDoc) ? (
                <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-3xl mx-auto">
                  <KopSuratHeader
                    settings={settings}
                    subtitle={`DOKUMEN ${previewDoc.category.toUpperCase()}`}
                  />
                  <img
                    src={previewDoc.fileUrl}
                    alt={previewDoc.title}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[62vh] object-contain mx-auto"
                  />
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-2xl mx-auto">
                  <KopSuratHeader
                    settings={settings}
                    subtitle={`ARSIP DOKUMEN ${previewDoc.category.toUpperCase()}`}
                  />
                  <dl className="grid grid-cols-3 gap-3 text-xs">
                    <dt className="font-semibold text-slate-600">Judul Dokumen</dt>
                    <dd className="col-span-2 font-semibold text-slate-900">{previewDoc.title}</dd>
                    {previewDoc.jobType && (
                      <>
                        <dt className="font-semibold text-slate-600">Jenis Pekerjaan</dt>
                        <dd className="col-span-2 text-slate-800">{previewDoc.jobType}</dd>
                      </>
                    )}
                    {previewDoc.folderName && (
                      <>
                        <dt className="font-semibold text-slate-600">Folder</dt>
                        <dd className="col-span-2 text-slate-800">{previewDoc.folderName}</dd>
                      </>
                    )}
                    <dt className="font-semibold text-slate-600">Nomor Dokumen</dt>
                    <dd className="col-span-2 font-mono-tabular text-slate-800">
                      {previewDoc.docNumber || '-'}
                    </dd>
                    <dt className="font-semibold text-slate-600">Tanggal</dt>
                    <dd className="col-span-2 font-mono-tabular text-slate-800">
                      {formatDateLong(previewDoc.docDate)}
                    </dd>
                    <dt className="font-semibold text-slate-600">Nama Berkas</dt>
                    <dd className="col-span-2 text-slate-800">
                      {previewDoc.fileName} ({formatBytes(previewDoc.fileSize)})
                    </dd>
                    {previewDoc.description && (
                      <>
                        <dt className="font-semibold text-slate-600">Keterangan</dt>
                        <dd className="col-span-2 text-slate-700 whitespace-pre-line">
                          {previewDoc.description}
                        </dd>
                      </>
                    )}
                  </dl>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Read-Only Document Viewer Modal (View Only — No Download) */}
      {viewOnlyDoc && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4"
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold text-sky-900 bg-sky-50 border border-sky-200 rounded">
                    <Eye className="w-3 h-3" />
                    <span>View (Tanpa Download)</span>
                  </span>
                  <p className="text-[11px] font-semibold text-emerald-800">
                    {viewOnlyDoc.category} · Tahun {getEffectiveDocYear(viewOnlyDoc)}
                    {viewOnlyDoc.folderName ? ` · Folder: ${viewOnlyDoc.folderName}` : ''}
                    {viewOnlyDoc.jobType ? ` · ${viewOnlyDoc.jobType}` : ''} ·{' '}
                    <span className="font-mono-tabular">{formatDateLong(viewOnlyDoc.docDate)}</span>
                  </p>
                </div>
                <h3 className="text-sm font-bold text-slate-900 truncate mt-1">
                  {viewOnlyDoc.title}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewOnlyDoc(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Tutup</span>
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 overflow-auto p-4 select-none">
              {isPreviewPdf(viewOnlyDoc) ? (
                <iframe
                  src={`${viewOnlyDoc.fileUrl}#toolbar=0&navpanes=0&view=FitH`}
                  title={viewOnlyDoc.title}
                  className="w-full h-[74vh] bg-white border border-slate-200 rounded-lg"
                />
              ) : isPreviewImage(viewOnlyDoc) ? (
                <div className="bg-white border border-slate-200 rounded-lg p-5 max-w-4xl mx-auto">
                  <img
                    src={viewOnlyDoc.fileUrl}
                    alt={viewOnlyDoc.title}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="w-full max-h-[70vh] object-contain mx-auto pointer-events-none"
                  />
                </div>
              ) : viewOnlyLoading ? (
                <div className="bg-white border border-slate-200 rounded-lg p-12 max-w-2xl mx-auto text-center">
                  <Loader2 className="w-6 h-6 text-emerald-700 animate-spin mx-auto mb-2.5" />
                  <p className="text-xs font-medium text-slate-600">
                    Memuat isi dokumen untuk pratinjau...
                  </p>
                </div>
              ) : viewOnlyError ? (
                <div className="bg-white border border-red-200 rounded-lg p-8 max-w-2xl mx-auto text-center">
                  <p className="text-xs font-semibold text-red-700">{viewOnlyError}</p>
                </div>
              ) : viewOnlyPayload?.kind === 'text' ? (
                <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-8 max-w-4xl mx-auto space-y-4 select-text">
                  <div className="pb-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      Nomor: <strong className="text-slate-800">{viewOnlyDoc.docNumber || '-'}</strong>
                    </span>
                    <span className="font-mono-tabular">
                      {viewOnlyDoc.fileName} ({formatBytes(viewOnlyDoc.fileSize)})
                    </span>
                  </div>
                  <pre className="whitespace-pre-wrap break-words font-sans text-xs sm:text-[13px] leading-relaxed text-slate-800">
                    {viewOnlyPayload.content}
                  </pre>
                </div>
              ) : viewOnlyPayload?.kind === 'sheets' ? (
                <div className="bg-white border border-slate-200 rounded-lg p-4 max-w-full mx-auto space-y-3 select-text">
                  {viewOnlyPayload.sheets.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-200">
                      {viewOnlyPayload.sheets.map((sheet, idx) => (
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
                    const currentSheet = viewOnlyPayload.sheets[activeSheetIdx] || viewOnlyPayload.sheets[0];
                    if (!currentSheet || currentSheet.rows.length === 0) {
                      return (
                        <p className="py-8 text-center text-xs text-slate-500">
                          Lembar kerja ini kosong.
                        </p>
                      );
                    }
                    return (
                      <div className="space-y-2">
                        <div className="overflow-auto max-h-[65vh] border border-slate-200 rounded-lg">
                          <table className="min-w-full border-collapse text-xs">
                            <tbody>
                              {currentSheet.rows.map((row, rIdx) => (
                                <tr
                                  key={rIdx}
                                  className={rIdx === 0 ? 'bg-slate-100 font-semibold text-slate-900' : 'hover:bg-slate-50'}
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
                        {currentSheet.truncated && (
                          <p className="text-[11px] text-slate-500">
                            Menampilkan 500 baris pertama pada lembar kerja ini.
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-lg p-8 max-w-2xl mx-auto space-y-4">
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                    Format berkas{' '}
                    <span className="font-mono-tabular font-semibold">
                      {viewOnlyPayload?.ext || getFileExtension(viewOnlyDoc.fileName) || 'ini'}
                    </span>{' '}
                    tidak mendukung pratinjau langsung di peramban tanpa unduhan. Berikut ringkasan informasi dokumen:
                  </div>
                  <dl className="grid grid-cols-3 gap-3 text-xs">
                    <dt className="font-semibold text-slate-600">Judul Dokumen</dt>
                    <dd className="col-span-2 font-semibold text-slate-900">{viewOnlyDoc.title}</dd>
                    {viewOnlyDoc.jobType && (
                      <>
                        <dt className="font-semibold text-slate-600">Jenis Pekerjaan</dt>
                        <dd className="col-span-2 text-slate-800">{viewOnlyDoc.jobType}</dd>
                      </>
                    )}
                    {viewOnlyDoc.folderName && (
                      <>
                        <dt className="font-semibold text-slate-600">Folder</dt>
                        <dd className="col-span-2 text-slate-800">{viewOnlyDoc.folderName}</dd>
                      </>
                    )}
                    <dt className="font-semibold text-slate-600">Nomor Dokumen</dt>
                    <dd className="col-span-2 font-mono-tabular text-slate-800">
                      {viewOnlyDoc.docNumber || '-'}
                    </dd>
                    <dt className="font-semibold text-slate-600">Tanggal</dt>
                    <dd className="col-span-2 font-mono-tabular text-slate-800">
                      {formatDateLong(viewOnlyDoc.docDate)}
                    </dd>
                    <dt className="font-semibold text-slate-600">Nama Berkas</dt>
                    <dd className="col-span-2 text-slate-800">
                      {viewOnlyDoc.fileName} ({formatBytes(viewOnlyDoc.fileSize)})
                    </dd>
                    {viewOnlyDoc.description && (
                      <>
                        <dt className="font-semibold text-slate-600">Keterangan</dt>
                        <dd className="col-span-2 text-slate-700 whitespace-pre-line">
                          {viewOnlyDoc.description}
                        </dd>
                      </>
                    )}
                  </dl>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Upload / Edit Modal (Supports Single & Batch Multi-File Upload) */}
      {isModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-3xl w-full max-h-[92vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {editingItem ? `Ubah Dokumen ${docCategory}` : `Upload Dokumen ${docCategory}`}
                </h2>
                {!editingItem && (
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Pilih metode upload satu persatu, banyak berkas sekaligus, atau satu folder lengkap berdasarkan tanggal, tahun
                    {effectiveModalIsRecruitment ? ', dan jenis pekerjaan' : ''}.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switcher (Create Only) */}
            {!editingItem && (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setUploadMode('single')}
                  className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    uploadMode === 'single'
                      ? 'bg-white text-emerald-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Upload Satu Persatu</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setUploadMode('batch')}
                  className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    uploadMode === 'batch'
                      ? 'bg-white text-emerald-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Files className="w-3.5 h-3.5" />
                  <span>
                    Upload Banyak
                    {uploadMode === 'batch' && batchQueue.length > 0 ? ` (${batchQueue.length})` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setUploadMode('folder')}
                  className={`flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    uploadMode === 'folder'
                      ? 'bg-white text-emerald-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FolderUp className="w-3.5 h-3.5" />
                  <span>
                    Upload Folder
                    {uploadMode === 'folder' && batchQueue.length > 0 ? ` (${batchQueue.length})` : ''}
                  </span>
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              {/* Metadata Dasar: Kategori, Tahun, Tanggal */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori Data
                  </label>
                  <select
                    value={docCategory}
                    disabled={saving}
                    onChange={(e) => setDocCategory(e.target.value as CooperativeDocCategory)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  >
                    {COOPERATIVE_DOC_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tahun Dokumen / Buku
                  </label>
                  <select
                    value={docYear}
                    disabled={saving}
                    onChange={(e) => setDocYear(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                  >
                    {yearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal Dokumen
                  </label>
                  <input
                    type="date"
                    required
                    disabled={saving}
                    value={docDate}
                    onChange={(e) => setDocDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                  />
                </div>
              </div>

              {/* Jenis Pekerjaan (Khusus Rekruitmen Karyawan) */}
              {effectiveModalIsRecruitment && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-emerald-50/50 border border-emerald-200/80 rounded-lg p-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Jenis Pekerjaan / Posisi Dilamar
                    </label>
                    <select
                      value={selectedJobPreset}
                      disabled={saving}
                      onChange={(e) => setSelectedJobPreset(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    >
                      {RECRUITMENT_JOB_TYPES.map((job) => (
                        <option key={job} value={job}>
                          {job}
                        </option>
                      ))}
                    </select>
                  </div>
                  {selectedJobPreset === 'Lainnya' ? (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nama Jenis Pekerjaan Lainnya
                      </label>
                      <input
                        type="text"
                        maxLength={100}
                        disabled={saving}
                        value={customJobType}
                        onChange={(e) => setCustomJobType(e.target.value)}
                        placeholder="Mis. Teknisi IT, Kepala Toko, SPG..."
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                      />
                    </div>
                  ) : (
                    <div className="flex items-end">
                      <p className="text-[11px] text-emerald-900/80 leading-relaxed">
                        {uploadMode === 'batch' || uploadMode === 'folder'
                          ? 'Pengaturan Tahun, Tanggal & Jenis Pekerjaan ini menjadi default untuk setiap berkas di antrean.'
                          : 'Dokumen akan terindeks sesuai tahun, tanggal, dan jenis pekerjaan yang dipilih.'}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Nama Folder (Khusus Data Umum, Data Karyawan, atau item yang sudah memiliki folder) */}
              {(effectiveModalIsFolderEnabled || Boolean(folderName)) && (
                <div className="bg-amber-50/50 border border-amber-200/80 rounded-lg p-3.5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Folder {uploadMode === 'folder' && !editingItem ? '(Otomatis dibuat sesuai folder yang diupload)' : '(Opsional)'}
                  </label>
                  <input
                    type="text"
                    list="folder-name-suggestions"
                    maxLength={160}
                    disabled={saving}
                    value={folderName}
                    onChange={(e) => setFolderName(e.target.value)}
                    placeholder={
                      uploadMode === 'folder' && !editingItem
                        ? 'Otomatis mengikuti nama folder yang dipilih (atau ketik folder induk)'
                        : docCategory === 'Data Karyawan'
                          ? 'Mis. Budi Santoso atau Divisi Kasir/Budi Santoso'
                          : 'Mis. Legalitas 2026 atau Perizinan/NIB'
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                  <datalist id="folder-name-suggestions">
                    {existingFolders.map((f) => (
                      <option key={f} value={f} />
                    ))}
                  </datalist>
                </div>
              )}

              {uploadMode === 'single' || editingItem ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {effectiveModalIsRecruitment
                        ? 'Nomor Berkas / Kode Pelamar (Opsional)'
                        : 'Nomor Dokumen / SK / SOP (Opsional)'}
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      placeholder={
                        effectiveModalIsRecruitment
                          ? 'Mis. REK-2026-001'
                          : 'Mis. 001/SK-PENG/KKSU-PCT/XII/2026'
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {effectiveModalIsRecruitment
                        ? 'Nama Pelamar / Judul Berkas'
                        : 'Judul / Nama Dokumen'}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={
                        effectiveModalIsRecruitment
                          ? 'Mis. CV & Lamaran - Ahmad Fauzi'
                          : `Nama resmi dokumen ${docCategory}`
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Keterangan (Opsional)
                    </label>
                    <textarea
                      rows={3}
                      maxLength={1500}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder={
                        effectiveModalIsRecruitment
                          ? 'Catatan hasil wawancara, status seleksi, atau kelengkapan berkas...'
                          : 'Ringkasan isi atau masa berlaku dokumen...'
                      }
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>

                  <div className="pt-2 border-t border-slate-100">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Berkas Dokumen (PDF, Word, Excel, PowerPoint, Gambar)
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer">
                        <FileUp className="w-4 h-4" />
                        <span>
                          {uploading
                            ? 'Mengunggah Berkas...'
                            : fileUrl
                              ? 'Ganti Berkas Dokumen'
                              : 'Pilih & Upload Dokumen'}
                        </span>
                        <input
                          type="file"
                          multiple={!editingItem}
                          accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.zip,.jpg,.jpeg,.png,.webp"
                          onChange={handleSingleOrAutoFileChange}
                          disabled={uploading || saving}
                          className="hidden"
                        />
                      </label>
                      {fileUrl && (
                        <div className="text-xs text-emerald-800 font-medium">
                          {fileName} ({formatBytes(fileSize)})
                        </div>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                /* Batch Multi-File Upload Mode */
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Keterangan Umum (Opsional — berlaku untuk semua berkas baru)
                    </label>
                    <input
                      type="text"
                      maxLength={1500}
                      disabled={saving}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Mis. Gelombang Rekruitmen Semester I / Berkas Pelamar Lolos Administrasi"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>

                  {/* Multi-File & Folder Dropzone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingFiles(true);
                    }}
                    onDragLeave={() => setIsDraggingFiles(false)}
                    onDrop={handleDropFiles}
                    className={`border-2 border-dashed rounded-xl p-5 text-center transition-colors ${
                      isDraggingFiles
                        ? 'border-emerald-600 bg-emerald-50/70'
                        : 'border-slate-300 bg-slate-50/70 hover:border-emerald-500'
                    }`}
                  >
                    {uploadMode === 'folder' ? (
                      <FolderUp className="w-7 h-7 text-emerald-800 mx-auto mb-2" />
                    ) : (
                      <Upload className="w-7 h-7 text-emerald-800 mx-auto mb-2" />
                    )}
                    <p className="text-xs font-semibold text-slate-800">
                      {uploadMode === 'folder'
                        ? 'Tarik & lepas folder di sini, atau pilih langsung folder dari komputer'
                        : 'Tarik & lepas banyak berkas atau folder di sini, atau pilih dari komputer'}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {uploadMode === 'folder'
                        ? 'Semua berkas PDF, Word, Excel, PowerPoint, atau Gambar di dalam folder (termasuk subfolder) akan masuk ke antrean.'
                        : 'Anda dapat memilih sekaligus 2, 5, 10 atau lebih berkas PDF, Word, Excel, Gambar, maupun satu folder utuh.'}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
                      {uploadMode === 'folder' ? (
                        <>
                          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] rounded-lg cursor-pointer">
                            <FolderUp className="w-3.5 h-3.5" />
                            <span>
                              {batchQueue.length > 0 ? 'Tambah Folder Lainnya' : 'Pilih Folder dari Komputer'}
                            </span>
                            <input
                              type="file"
                              multiple
                              {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                              onChange={handleFolderPicker}
                              disabled={saving}
                              className="hidden"
                            />
                          </label>
                          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B4F3B] bg-white hover:bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer">
                            <Files className="w-3.5 h-3.5" />
                            <span>Tambah Berkas Satuan/Banyak</span>
                            <input
                              type="file"
                              multiple
                              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.zip,.jpg,.jpeg,.png,.webp"
                              onChange={handleBatchFilePicker}
                              disabled={saving}
                              className="hidden"
                            />
                          </label>
                        </>
                      ) : (
                        <>
                          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] rounded-lg cursor-pointer">
                            <Files className="w-3.5 h-3.5" />
                            <span>
                              {batchQueue.length > 0 ? 'Tambah Berkas Lainnya' : 'Pilih Banyak Berkas Sekaligus'}
                            </span>
                            <input
                              type="file"
                              multiple
                              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.zip,.jpg,.jpeg,.png,.webp"
                              onChange={handleBatchFilePicker}
                              disabled={saving}
                              className="hidden"
                            />
                          </label>
                          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B4F3B] bg-white hover:bg-amber-50 border border-amber-200 rounded-lg cursor-pointer">
                            <FolderUp className="w-3.5 h-3.5" />
                            <span>Pilih Folder</span>
                            <input
                              type="file"
                              multiple
                              {...({ webkitdirectory: '', directory: '' } as React.InputHTMLAttributes<HTMLInputElement>)}
                              onChange={handleFolderPicker}
                              disabled={saving}
                              className="hidden"
                            />
                          </label>
                        </>
                      )}
                    </div>
                  </div>

                  {folderNotice && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs text-emerald-900 font-medium">
                      {folderNotice}
                    </div>
                  )}

                  {/* Queued Files List */}
                  {batchQueue.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-800">
                          Antrean Berkas ({batchQueue.length} file)
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={applyDefaultsToPendingQueue}
                            className="text-[11px] font-semibold text-emerald-800 hover:underline cursor-pointer"
                          >
                            Terapkan Tahun, Tanggal
                            {effectiveModalIsRecruitment ? ' & Pekerjaan' : ''} di atas ke semua
                          </button>
                          <span className="text-slate-300">·</span>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setBatchQueue([])}
                            className="text-[11px] font-medium text-red-600 hover:underline cursor-pointer"
                          >
                            Kosongkan Antrean
                          </button>
                        </div>
                      </div>

                      <div className="max-h-[300px] overflow-y-auto space-y-2.5 pr-1">
                        {batchQueue.map((row, index) => (
                          <div
                            key={row.localId}
                            className={`p-3 rounded-lg border text-xs space-y-2 ${
                              row.status === 'done'
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : row.status === 'error'
                                  ? 'bg-red-50/70 border-red-200'
                                  : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono-tabular text-[11px] font-semibold text-slate-500 shrink-0">
                                    #{index + 1}
                                  </span>
                                  <span className="font-medium text-slate-800 truncate">
                                    {row.file.name}
                                  </span>
                                  <span className="text-[11px] text-slate-500 font-mono-tabular shrink-0">
                                    ({formatBytes(row.file.size)})
                                  </span>
                                </div>
                                {row.folderName ? (
                                  <div className="flex items-center gap-1.5 pl-6 mt-0.5">
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded">
                                      <Folder className="w-2.5 h-2.5 text-amber-700" />
                                      <span>{row.folderName}</span>
                                    </span>
                                  </div>
                                ) : (
                                  row.relativePath &&
                                  row.relativePath !== row.file.name && (
                                    <p className="text-[10px] text-slate-500 truncate pl-6">
                                      Lokasi: {row.relativePath}
                                    </p>
                                  )
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {row.status === 'uploading' && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    Mengunggah...
                                  </span>
                                )}
                                {row.status === 'done' && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Tersimpan
                                  </span>
                                )}
                                {row.status !== 'done' && row.status !== 'uploading' && (
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => removeBatchRow(row.localId)}
                                    className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                                    title="Hapus dari antrean"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                              <div className={effectiveModalIsRecruitment ? 'sm:col-span-5' : 'sm:col-span-6'}>
                                <input
                                  type="text"
                                  maxLength={200}
                                  disabled={saving || row.status === 'done'}
                                  value={row.title}
                                  onChange={(e) =>
                                    updateBatchRow(row.localId, { title: e.target.value })
                                  }
                                  placeholder="Judul / Nama Pelamar"
                                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded focus:outline-none focus:border-emerald-700 bg-white"
                                />
                              </div>

                              {effectiveModalIsRecruitment && (
                                <div className="sm:col-span-3">
                                  <input
                                    type="text"
                                    list="recruitment-job-suggestions"
                                    maxLength={100}
                                    disabled={saving || row.status === 'done'}
                                    value={row.jobType}
                                    onChange={(e) =>
                                      updateBatchRow(row.localId, { jobType: e.target.value })
                                    }
                                    placeholder="Jenis Pekerjaan"
                                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded focus:outline-none focus:border-emerald-700 bg-white"
                                  />
                                </div>
                              )}

                              <div className={effectiveModalIsRecruitment ? 'sm:col-span-2' : 'sm:col-span-3'}>
                                <input
                                  type="date"
                                  disabled={saving || row.status === 'done'}
                                  value={row.docDate}
                                  onChange={(e) =>
                                    updateBatchRow(row.localId, { docDate: e.target.value })
                                  }
                                  className="w-full px-2 py-1.5 text-xs font-mono-tabular border border-slate-200 rounded focus:outline-none focus:border-emerald-700 bg-white"
                                />
                              </div>

                              <div className={effectiveModalIsRecruitment ? 'sm:col-span-2' : 'sm:col-span-3'}>
                                <select
                                  disabled={saving || row.status === 'done'}
                                  value={row.docYear}
                                  onChange={(e) =>
                                    updateBatchRow(row.localId, {
                                      docYear: Number(e.target.value),
                                    })
                                  }
                                  className="w-full px-2 py-1.5 text-xs font-mono-tabular border border-slate-200 rounded focus:outline-none focus:border-emerald-700 bg-white"
                                >
                                  {yearOptions.map((yr) => (
                                    <option key={yr} value={yr}>
                                      {yr}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {row.error && (
                              <p className="text-[11px] text-red-600 font-medium">{row.error}</p>
                            )}
                          </div>
                        ))}
                      </div>

                      <datalist id="recruitment-job-suggestions">
                        {availableJobTypes.map((job) => (
                          <option key={job} value={job} />
                        ))}
                      </datalist>
                    </div>
                  )}

                  {batchProgress && saving && (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 text-xs text-emerald-900 font-medium">
                      Memproses {batchProgress.done} dari {batchProgress.total} berkas...
                    </div>
                  )}
                </div>
              )}

              {formError && <p className="text-xs text-red-600 font-medium">{formError}</p>}

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={closeModal}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    saving ||
                    uploading ||
                    ((uploadMode === 'batch' || uploadMode === 'folder') &&
                      !editingItem &&
                      batchQueue.filter((r) => r.status !== 'done').length === 0)
                  }
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving
                    ? (uploadMode === 'batch' || uploadMode === 'folder') && !editingItem
                      ? 'Mengunggah Berkas...'
                      : 'Menyimpan...'
                    : editingItem
                      ? 'Simpan Perubahan'
                      : uploadMode === 'batch' || uploadMode === 'folder'
                        ? `Upload & Simpan (${batchQueue.filter((r) => r.status !== 'done').length} Berkas)`
                        : 'Simpan Dokumen'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
