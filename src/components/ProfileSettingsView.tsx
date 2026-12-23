import React, { useEffect, useRef, useState } from 'react';
import { Check, Database, Download, Eye, EyeOff, KeyRound, Lock, Save, Upload } from 'lucide-react';
import { CooperativeSettings } from '../types';
import {
  DEFAULT_SETTINGS,
  exportPortalBackup,
  importPortalBackup,
  saveCooperativeSettings,
} from '../services/cooperativeService';
import { getAuthHeaders, PortalSessionInfo, setPortalSession } from '../services/portalSession';
import { KopSuratHeader } from './KopSuratHeader';

interface ProfileSettingsViewProps {
  uid: string;
  isAdmin?: boolean;
  settings: CooperativeSettings;
  onUpdated: (next: CooperativeSettings) => void;
  onSessionUpdated?: (next: PortalSessionInfo) => void;
}

export function ProfileSettingsView({
  uid,
  isAdmin = false,
  settings,
  onUpdated,
  onSessionUpdated,
}: ProfileSettingsViewProps) {
  const [name, setName] = useState(settings.name);
  const [legalNumber, setLegalNumber] = useState(settings.legalNumber || '');
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone || '');
  const [email, setEmail] = useState(settings.email || '');
  const [ketuaName, setKetuaName] = useState(settings.ketuaName || '');
  const [ketua2Name, setKetua2Name] = useState(settings.ketua2Name || '');
  const [sekretarisName, setSekretarisName] = useState(settings.sekretarisName || '');
  const [bendaharaName, setBendaharaName] = useState(settings.bendaharaName || '');
  const [anggotaPengurusName, setAnggotaPengurusName] = useState(
    settings.anggotaPengurusName || ''
  );
  const [pengawasName, setPengawasName] = useState(settings.pengawasName || '');
  const [anggotaPengawas1Name, setAnggotaPengawas1Name] = useState(
    settings.anggotaPengawas1Name || ''
  );
  const [anggotaPengawas2Name, setAnggotaPengawas2Name] = useState(
    settings.anggotaPengawas2Name || ''
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [profileDirty, setProfileDirty] = useState(false);

  // Admin-only portal login credentials state
  const [portalUserId, setPortalUserId] = useState('');
  const [portalPassword, setPortalPassword] = useState('');
  const [portalConfirmPassword, setPortalConfirmPassword] = useState('');
  const [showPortalPass, setShowPortalPass] = useState(false);
  const [credEnvManaged, setCredEnvManaged] = useState(false);
  const [credUpdatedAt, setCredUpdatedAt] = useState<string | null>(null);
  const [credSaving, setCredSaving] = useState(false);
  const [credNotice, setCredNotice] = useState<string | null>(null);
  const [credError, setCredError] = useState<string | null>(null);

  // Standalone Admin password change state
  const [adminCurrentPassword, setAdminCurrentPassword] = useState('');
  const [adminNewPassword, setAdminNewPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [adminEnvManaged, setAdminEnvManaged] = useState(false);
  const [adminUpdatedAt, setAdminUpdatedAt] = useState<string | null>(null);
  const [adminSaving, setAdminSaving] = useState(false);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Admin-only JSON Backup & Restore state
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  useEffect(() => {
    if (profileDirty) return;
    setName(settings.name);
    setLegalNumber(settings.legalNumber || '');
    setAddress(settings.address);
    setPhone(settings.phone || '');
    setEmail(settings.email || '');
    setKetuaName(settings.ketuaName || '');
    setKetua2Name(settings.ketua2Name || '');
    setSekretarisName(settings.sekretarisName || '');
    setBendaharaName(settings.bendaharaName || '');
    setAnggotaPengurusName(settings.anggotaPengurusName || '');
    setPengawasName(settings.pengawasName || '');
    setAnggotaPengawas1Name(settings.anggotaPengawas1Name || '');
    setAnggotaPengawas2Name(settings.anggotaPengawas2Name || '');
  }, [settings, profileDirty]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    getAuthHeaders()
      .then((headers) => fetch('/api/auth/portal-credentials', { headers }))
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            userId?: string;
            envManaged?: boolean;
            updatedAt?: string | null;
            adminEnvManaged?: boolean;
            adminUpdatedAt?: string | null;
          } | null
        ) => {
          if (!active || !data) return;
          setPortalUserId(data.userId || 'kopmenserbausaha');
          setCredEnvManaged(Boolean(data.envManaged));
          setCredUpdatedAt(data.updatedAt || null);
          setAdminEnvManaged(Boolean(data.adminEnvManaged));
          setAdminUpdatedAt(data.adminUpdatedAt || null);
        }
      )
      .catch(() => {
        // non-fatal
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    setSaveError(null);
    try {
      const updated = await saveCooperativeSettings(uid, {
        id: settings.id,
        ownerId: settings.ownerId || uid,
        name: name.trim(),
        legalNumber: legalNumber.trim() || undefined,
        address: address.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        ketuaName: ketuaName.trim() || undefined,
        ketua2Name: ketua2Name.trim() || undefined,
        sekretarisName: sekretarisName.trim() || undefined,
        bendaharaName: bendaharaName.trim() || undefined,
        anggotaPengurusName: anggotaPengurusName.trim() || undefined,
        pengawasName: pengawasName.trim() || undefined,
        anggotaPengawas1Name: anggotaPengawas1Name.trim() || undefined,
        anggotaPengawas2Name: anggotaPengawas2Name.trim() || undefined,
      });
      onUpdated(updated);
      setProfileDirty(false);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Gagal menyimpan profil koperasi.');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePortalCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredError(null);
    setCredNotice(null);

    const cleanId = portalUserId.trim();
    if (!/^[a-zA-Z0-9._-]{3,64}$/.test(cleanId)) {
      setCredError(
        'User ID harus 3–64 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).'
      );
      return;
    }
    if (portalPassword.length < 6 || portalPassword.length > 128) {
      setCredError('Password baru minimal 6 karakter.');
      return;
    }
    if (portalPassword !== portalConfirmPassword) {
      setCredError('Konfirmasi password baru tidak cocok.');
      return;
    }

    setCredSaving(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/auth/portal-credentials', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          userId: cleanId,
          password: portalPassword,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        userId?: string;
        updatedAt?: string;
        error?: string;
      };
      if (!res.ok) {
        setCredError(json.error || 'Gagal memperbarui User ID dan Password.');
        return;
      }
      setPortalUserId(json.userId || cleanId);
      setCredUpdatedAt(json.updatedAt || new Date().toISOString());
      setPortalPassword('');
      setPortalConfirmPassword('');
      setCredNotice('User ID dan Password login koperasi berhasil diperbarui.');
      setTimeout(() => setCredNotice(null), 5000);
    } catch {
      setCredError('Tidak dapat terhubung ke server untuk memperbarui kredensial.');
    } finally {
      setCredSaving(false);
    }
  };

  const handleSaveAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setAdminNotice(null);

    if (!adminCurrentPassword) {
      setAdminError('Password Admin saat ini wajib diisi.');
      return;
    }
    if (adminNewPassword.length < 6 || adminNewPassword.length > 128) {
      setAdminError('Password Admin baru minimal 6 karakter.');
      return;
    }
    if (adminNewPassword !== adminConfirmPassword) {
      setAdminError('Konfirmasi Password Admin baru tidak cocok.');
      return;
    }

    setAdminSaving(true);
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/auth/admin-password', {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          currentPassword: adminCurrentPassword,
          newPassword: adminNewPassword,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        token?: string;
        userId?: string;
        updatedAt?: string;
        error?: string;
      };
      if (!res.ok || !json.token) {
        setAdminError(json.error || 'Gagal memperbarui Password Admin.');
        return;
      }

      const nextSession: PortalSessionInfo = {
        token: json.token,
        userId: json.userId || 'admin',
        role: 'admin',
      };
      setPortalSession(nextSession);
      onSessionUpdated?.(nextSession);

      setAdminUpdatedAt(json.updatedAt || new Date().toISOString());
      setAdminCurrentPassword('');
      setAdminNewPassword('');
      setAdminConfirmPassword('');
      setAdminNotice('Password Admin mandiri berhasil diperbarui.');
      setTimeout(() => setAdminNotice(null), 5000);
    } catch {
      setAdminError('Tidak dapat terhubung ke server untuk memperbarui Password Admin.');
    } finally {
      setAdminSaving(false);
    }
  };

  const handleExportBackup = async () => {
    setBackupError(null);
    setBackupNotice(null);
    setBackupBusy(true);
    try {
      const data = await exportPortalBackup();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kksu-pacitan-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupNotice('File cadangan data (JSON) berhasil diunduh.');
      setTimeout(() => setBackupNotice(null), 5000);
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Gagal mengunduh cadangan data.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBackupError(null);
    setBackupNotice(null);
    setBackupBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Isi file JSON tidak valid.');
      }
      const res = await importPortalBackup(parsed);
      if (res.settings && parsed.settings && typeof parsed.settings === 'object') {
        const s = parsed.settings as Partial<CooperativeSettings>;
        onUpdated({
          ...DEFAULT_SETTINGS,
          ...s,
          id: s.id || settings.id,
          name: s.name || settings.name,
          address: s.address || settings.address,
          ownerId: s.ownerId || uid,
        });
      }
      setBackupNotice(
        `Berhasil memulihkan ${res.records} data arsip${res.attachments ? `, ${res.attachments} lampiran rapat` : ''}${res.settings ? ', dan profil koperasi' : ''} ke database.`
      );
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : 'Gagal membaca atau mengimpor file JSON cadangan.'
      );
    } finally {
      setBackupBusy(false);
    }
  };

  const previewSettings: CooperativeSettings = {
    ...settings,
    name,
    legalNumber,
    address,
    phone,
    email,
    ketuaName,
    ketua2Name,
    sekretarisName,
    bendaharaName,
    anggotaPengurusName,
    pengawasName,
    anggotaPengawas1Name,
    anggotaPengawas2Name,
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <p className="text-xs font-semibold text-slate-500 mb-3">
          Pratinjau Kop Surat Resmi (Cetak, Word & PDF)
        </p>
        <div className="p-4 border border-slate-200 rounded-lg bg-slate-50/40">
          <KopSuratHeader settings={previewSettings} />
        </div>
      </div>

      <form
        onSubmit={handleSave}
        onChangeCapture={() => setProfileDirty(true)}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
      >
        <h2 className="text-base font-semibold text-slate-900">
          Identitas & Susunan Pengurus Koperasi
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Resmi Koperasi
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={160}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nomor Badan Hukum
            </label>
            <input
              type="text"
              maxLength={120}
              value={legalNumber}
              onChange={(e) => setLegalNumber(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Alamat Kantor Sekretariat
          </label>
          <input
            type="text"
            required
            maxLength={250}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nomor Telepon
            </label>
            <input
              type="text"
              maxLength={50}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono-tabular focus:outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Resmi
            </label>
            <input
              type="text"
              maxLength={120}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-3">
          <p className="text-xs font-semibold text-slate-800">Susunan Pengurus</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ketua Pengurus
              </label>
              <input
                type="text"
                maxLength={120}
                value={ketuaName}
                onChange={(e) => setKetuaName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ketua 2
              </label>
              <input
                type="text"
                maxLength={120}
                value={ketua2Name}
                onChange={(e) => setKetua2Name(e.target.value)}
                placeholder="Nama Ketua 2"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Sekretaris
              </label>
              <input
                type="text"
                maxLength={120}
                value={sekretarisName}
                onChange={(e) => setSekretarisName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bendahara
              </label>
              <input
                type="text"
                maxLength={120}
                value={bendaharaName}
                onChange={(e) => setBendaharaName(e.target.value)}
                placeholder="Nama Bendahara"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Anggota Pengurus
              </label>
              <input
                type="text"
                maxLength={160}
                value={anggotaPengurusName}
                onChange={(e) => setAnggotaPengurusName(e.target.value)}
                placeholder="Nama Anggota Pengurus"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 space-y-3">
          <p className="text-xs font-semibold text-slate-800">Susunan Pengawas</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ketua Pengawas
              </label>
              <input
                type="text"
                maxLength={120}
                value={pengawasName}
                onChange={(e) => setPengawasName(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Anggota Pengawas 1
              </label>
              <input
                type="text"
                maxLength={120}
                value={anggotaPengawas1Name}
                onChange={(e) => setAnggotaPengawas1Name(e.target.value)}
                placeholder="Nama Anggota Pengawas 1"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Anggota Pengawas 2
              </label>
              <input
                type="text"
                maxLength={120}
                value={anggotaPengawas2Name}
                onChange={(e) => setAnggotaPengawas2Name(e.target.value)}
                placeholder="Nama Anggota Pengawas 2"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>
        </div>

        {saveError && <p className="text-xs text-red-600 font-medium">{saveError}</p>}

        <div className="flex items-center justify-between pt-3 border-t border-slate-200">
          <div className="text-xs text-emerald-700 font-medium">
            {savedNotice && (
              <span className="inline-flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                Profil & Kop Surat berhasil disimpan.
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-emerald-800 hover:bg-emerald-900 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Profil'}</span>
          </button>
        </div>
      </form>

      {isAdmin && (
        <>
          <form
            onSubmit={handleSavePortalCredentials}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-emerald-800" />
                  <span>Pengaturan Akun Login Koperasi (Khusus Admin)</span>
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Ubah User ID dan Password yang digunakan pada tab Login Koperasi.
                </p>
              </div>
              {credUpdatedAt && (
                <span className="text-[11px] text-slate-400 font-mono-tabular">
                  Diperbarui: {new Date(credUpdatedAt).toLocaleDateString('id-ID')}
                </span>
              )}
            </div>

            {credEnvManaged ? (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                User ID & Password sedang dikelola melalui Secrets server (PORTAL_LOGIN_PASSWORD). Kosongkan variable tersebut jika ingin mengubah langsung dari formulir Admin ini.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      User ID Login
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={64}
                      value={portalUserId}
                      onChange={(e) => setPortalUserId(e.target.value)}
                      placeholder="kopmenserbausaha"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Password Baru
                    </label>
                    <div className="relative">
                      <input
                        type={showPortalPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        maxLength={128}
                        value={portalPassword}
                        onChange={(e) => setPortalPassword(e.target.value)}
                        placeholder="Min. 6 karakter"
                        className="w-full pl-3 pr-9 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPortalPass((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPortalPass ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Konfirmasi Password Baru
                    </label>
                    <input
                      type={showPortalPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={128}
                      value={portalConfirmPassword}
                      onChange={(e) => setPortalConfirmPassword(e.target.value)}
                      placeholder="Ulangi password baru"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                </div>

                {credError && <p className="text-xs text-red-600 font-medium">{credError}</p>}

                <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                  <div className="text-xs text-emerald-700 font-medium">
                    {credNotice && (
                      <span className="inline-flex items-center gap-1.5">
                        <Check className="w-4 h-4" />
                        {credNotice}
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={credSaving}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{credSaving ? 'Menyimpan...' : 'Simpan User ID & Password'}</span>
                  </button>
                </div>
              </>
            )}
          </form>

          <form
            onSubmit={handleSaveAdminPassword}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-800" />
                  <span>Ubah Password Admin Mandiri</span>
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Perbarui password akun Admin yang digunakan pada tab Login Admin.
                </p>
              </div>
              {adminUpdatedAt && (
                <span className="text-[11px] text-slate-400 font-mono-tabular">
                  Diperbarui: {new Date(adminUpdatedAt).toLocaleDateString('id-ID')}
                </span>
              )}
            </div>

            {adminEnvManaged ? (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                Password Admin sedang dikelola melalui Secrets server (ADMIN_PASSWORD). Kosongkan variable tersebut jika ingin mengubah langsung dari formulir Admin ini.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Password Admin Saat Ini
                    </label>
                    <input
                      type={showAdminPass ? 'text' : 'password'}
                      required
                      value={adminCurrentPassword}
                      onChange={(e) => setAdminCurrentPassword(e.target.value)}
                      placeholder="Masukkan password saat ini"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Password Admin Baru
                    </label>
                    <div className="relative">
                      <input
                        type={showAdminPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        maxLength={128}
                        value={adminNewPassword}
                        onChange={(e) => setAdminNewPassword(e.target.value)}
                        placeholder="Min. 6 karakter"
                        className="w-full pl-3 pr-9 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPass((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showAdminPass ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Konfirmasi Password Baru
                    </label>
                    <input
                      type={showAdminPass ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={128}
                      value={adminConfirmPassword}
                      onChange={(e) => setAdminConfirmPassword(e.target.value)}
                      placeholder="Ulangi password baru"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                </div>

                {adminError && <p className="text-xs text-red-600 font-medium">{adminError}</p>}

                <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                  <div className="text-xs text-emerald-700 font-medium">
                    {adminNotice && (
                      <span className="inline-flex items-center gap-1.5">
                        <Check className="w-4 h-4" />
                        {adminNotice}
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={adminSaving}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{adminSaving ? 'Menyimpan...' : 'Perbarui Password Admin'}</span>
                  </button>
                </div>
              </>
            )}
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-800" />
                <span>Cadangkan & Pulihkan Data Koperasi (Khusus Admin)</span>
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Unduh cadangan seluruh data aplikasi (surat, notulen, jadwal, catatan, dan dokumen 1–14) dalam format JSON, atau unggah file cadangan lama (<span className="font-mono-tabular">.portal-data.json</span> / file backup JSON) untuk memulihkan data ke Supabase.
              </p>
            </div>

            <input
              ref={backupInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportBackupFile}
              className="hidden"
            />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={backupBusy}
                onClick={handleExportBackup}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-800" />
                <span>Unduh Backup Data (JSON)</span>
              </button>

              <button
                type="button"
                disabled={backupBusy}
                onClick={() => backupInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{backupBusy ? 'Memproses...' : 'Impor / Pulihkan File JSON'}</span>
              </button>
            </div>

            {backupError && <p className="text-xs text-red-600 font-medium">{backupError}</p>}
            {backupNotice && (
              <p className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1.5">
                <Check className="w-4 h-4 shrink-0" />
                <span>{backupNotice}</span>
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
