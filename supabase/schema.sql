-- Schema PostgreSQL / Supabase untuk Portal Administrasi Koperasi Konsumen Serba Usaha Pacitan
-- Jalankan skrip ini di SQL Editor Supabase Anda sebelum menjalankan atau men-deploy aplikasi.

-- 1. Kredensial Login Portal & Admin Mandiri
CREATE TABLE IF NOT EXISTS public.app_credentials (
  role_key TEXT PRIMARY KEY CHECK (role_key IN ('portal', 'admin')),
  user_id TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  cred_version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL DEFAULT 'system'
);

-- 2. Profil & Kop Surat Koperasi
CREATE TABLE IF NOT EXISTS public.cooperative_settings (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  legal_number TEXT,
  address TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  ketua_name TEXT,
  ketua2_name TEXT,
  sekretaris_name TEXT,
  bendahara_name TEXT,
  anggota_pengurus_name TEXT,
  pengawas_name TEXT,
  anggota_pengawas1_name TEXT,
  anggota_pengawas2_name TEXT,
  owner_id TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.cooperative_settings
  ADD COLUMN IF NOT EXISTS ketua2_name TEXT,
  ADD COLUMN IF NOT EXISTS bendahara_name TEXT,
  ADD COLUMN IF NOT EXISTS anggota_pengurus_name TEXT,
  ADD COLUMN IF NOT EXISTS anggota_pengawas1_name TEXT,
  ADD COLUMN IF NOT EXISTS anggota_pengawas2_name TEXT;

-- 3. Koleksi Data Koperasi (Agenda Surat, Notulen, Jadwal, Catatan Khusus, Dokumen 1-13)
CREATE TABLE IF NOT EXISTS public.cooperative_records (
  collection_name TEXT NOT NULL CHECK (
    collection_name IN (
      'mail_agenda',
      'meeting_minutes',
      'meeting_schedules',
      'special_notes',
      'cooperative_documents'
    )
  ),
  id TEXT NOT NULL,
  data JSONB NOT NULL,
  owner_id TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (collection_name, id)
);

CREATE INDEX IF NOT EXISTS idx_cooperative_records_collection
  ON public.cooperative_records (collection_name);

-- 4. Lampiran Foto & Berkas Notulen Rapat
CREATE TABLE IF NOT EXISTS public.meeting_attachments (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL,
  data JSONB NOT NULL,
  owner_id TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_meeting_attachments_meeting_id
  ON public.meeting_attachments (meeting_id);

-- 5. Chunk Unggahan Sementara (stateless antar isolate Cloudflare Workers)
CREATE TABLE IF NOT EXISTS public.upload_chunks (
  upload_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (upload_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_upload_chunks_created_at
  ON public.upload_chunks (created_at);

-- 6. Metadata & Fallback Penyimpanan Berkas Unggahan
CREATE TABLE IF NOT EXISTS public.uploaded_files (
  stored_name TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  original_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  storage_backend TEXT NOT NULL DEFAULT 'storage' CHECK (storage_backend IN ('storage', 'inline')),
  content_base64 TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Aktifkan Row Level Security (RLS) dan batasi akses publik (anon / authenticated)
ALTER TABLE public.app_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cooperative_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cooperative_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploaded_files ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.app_credentials,
  public.cooperative_settings,
  public.cooperative_records,
  public.meeting_attachments,
  public.upload_chunks,
  public.uploaded_files
FROM anon, authenticated;

-- 8. Berikan izin eksplisit kepada service_role (digunakan oleh backend Cloudflare Workers)
GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.app_credentials,
  public.cooperative_settings,
  public.cooperative_records,
  public.meeting_attachments,
  public.upload_chunks,
  public.uploaded_files
TO service_role;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

-- 9. Buat bucket Supabase Storage privat untuk lampiran berkas (jika schema storage tersedia)
DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public)
  VALUES ('kksu-uploads', 'kksu-uploads', false)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION
  WHEN undefined_table OR insufficient_privilege THEN
    NULL;
END $$;
