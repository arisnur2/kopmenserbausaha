import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Calendar,
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  LogIn,
  QrCode,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { PortalSessionInfo, setPortalSession } from '../services/portalSession';
import { CooperativeLogo } from './CooperativeLogo';

const PORTAL_PUBLIC_URL = 'https://kopmenserbausaha.pasa.workers.dev/';

interface AuthGateProps {
  onPortalSignedIn: (session: PortalSessionInfo) => void;
}

type LoginTab = 'portal' | 'admin';

export function AuthGate({ onPortalSignedIn }: AuthGateProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [loginTab, setLoginTab] = useState<LoginTab>('portal');

  const [portalNeedsBootstrap, setPortalNeedsBootstrap] = useState(false);
  const [adminNeedsBootstrap, setAdminNeedsBootstrap] = useState(false);

  // Portal login state
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Admin standalone password login state
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [backendStatusError, setBackendStatusError] = useState<string | null>(null);

  // Front-page QR code state
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrZoomOpen, setQrZoomOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(PORTAL_PUBLIC_URL, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0B2E24',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        // ignore QR generation failure
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(PORTAL_PUBLIC_URL);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // clipboard unavailable
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const img = new Image();
    img.onload = () => {
      const width = 640;
      const height = 780;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = '#0B4F3B';
      ctx.lineWidth = 8;
      ctx.strokeRect(20, 20, width - 40, height - 40);

      ctx.fillStyle = '#0B4F3B';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('KOPERASI KONSUMEN', width / 2, 76);
      ctx.fillText('SERBA USAHA PACITAN', width / 2, 110);

      ctx.drawImage(img, 80, 140, 480, 480);

      ctx.fillStyle = '#334155';
      ctx.font = '600 18px sans-serif';
      ctx.fillText('Pindai untuk membuka tampilan awal aplikasi', width / 2, 668);

      ctx.fillStyle = '#0B4F3B';
      ctx.font = '500 19px monospace';
      ctx.fillText(PORTAL_PUBLIC_URL, width / 2, 706);

      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = 'qr-kksu-pacitan.png';
      document.body.appendChild(link);
      link.click();
      link.remove();
    };
    img.src = qrDataUrl;
  };

  useEffect(() => {
    let active = true;
    const readStatus = async (endpoint: string) => {
      try {
        const res = await fetch(endpoint);
        const json = (await res.json().catch(() => ({}))) as {
          needsBootstrap?: boolean;
          error?: string;
        };
        if (!res.ok) {
          return {
            needsBootstrap: false,
            error: json?.error || `Layanan autentikasi bermasalah (HTTP ${res.status}).`,
          };
        }
        return {
          needsBootstrap: Boolean(json?.needsBootstrap),
          error: null as string | null,
        };
      } catch {
        return {
          needsBootstrap: false,
          error: 'Tidak dapat terhubung ke endpoint backend aplikasi.',
        };
      }
    };

    Promise.all([
      readStatus('/api/auth/portal-status'),
      readStatus('/api/auth/admin-status'),
    ])
      .then(([portalData, adminData]) => {
        if (!active) return;
        const statusErr = portalData.error || adminData.error;
        setBackendStatusError(statusErr);
        setPortalNeedsBootstrap(portalData.needsBootstrap);
        setAdminNeedsBootstrap(adminData.needsBootstrap);
        if (portalData.needsBootstrap) {
          setUserId('kopmenserbausaha');
        }
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const switchTab = (nextTab: LoginTab) => {
    setLoginTab(nextTab);
    setErrorMsg(null);
  };

  const handlePortalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUserId = userId.trim();
    if (!cleanUserId || !password) {
      setErrorMsg('User ID dan Password wajib diisi.');
      return;
    }

    if (portalNeedsBootstrap) {
      if (password.length < 6) {
        setErrorMsg('Password awal minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Konfirmasi password tidak cocok.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = portalNeedsBootstrap
        ? '/api/auth/portal-bootstrap'
        : '/api/auth/portal-login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: cleanUserId, password }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        token?: string;
        userId?: string;
        error?: string;
      };
      if (!res.ok || !json.token || !json.userId) {
        setErrorMsg(json.error || 'Gagal masuk. Periksa kembali User ID dan Password.');
        return;
      }

      const session: PortalSessionInfo = {
        token: json.token,
        userId: json.userId,
        role: 'portal',
      };
      setPortalSession(session);
      onPortalSignedIn(session);
    } catch {
      setErrorMsg('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!adminPassword) {
      setErrorMsg('Password Admin wajib diisi.');
      return;
    }

    if (adminNeedsBootstrap) {
      if (adminPassword.length < 6) {
        setErrorMsg('Password Admin awal minimal 6 karakter.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setErrorMsg('Konfirmasi password Admin tidak cocok.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = adminNeedsBootstrap
        ? '/api/auth/admin-bootstrap'
        : '/api/auth/admin-login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        token?: string;
        userId?: string;
        error?: string;
      };
      if (!res.ok || !json.token) {
        setErrorMsg(json.error || 'Gagal masuk sebagai Admin. Periksa kembali Password Admin.');
        return;
      }

      const session: PortalSessionInfo = {
        token: json.token,
        userId: json.userId || 'admin',
        role: 'admin',
      };
      setPortalSession(session);
      onPortalSignedIn(session);
    } catch {
      setErrorMsg('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7F6] flex flex-col lg:flex-row">
      {/* Left Institutional & Login Panel */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white border-b lg:border-b-0 lg:border-r border-slate-200/90">
        <div className="flex items-center gap-3.5">
          <CooperativeLogo className="w-11 h-11 shrink-0" />
          <div>
            <p className="text-base font-bold text-slate-900 tracking-tight">
              Koperasi Konsumen Serba Usaha Pacitan
            </p>
            <p className="text-xs text-slate-500">
              Sistem Administrasi Sekretariat & Tata Kelola Rapat
            </p>
          </div>
        </div>

        <div className="my-8 max-w-xl">
          <p className="text-xs font-semibold text-emerald-800 tracking-wide mb-2">
            Portal Administrasi Terpadu
          </p>
          <h1 className="font-display text-2xl sm:text-3xl lg:text-[36px] font-bold text-slate-900 tracking-tight leading-[1.16] text-balance">
            Tertib Persuratan, Notulensi Rapat, dan Arsip Data Koperasi
          </h1>

          {/* Login Box */}
          <div className="mt-6 bg-[#F8FAF9] border border-slate-200 rounded-2xl p-5 sm:p-6">
            {/* Mode Switch Tabs */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-xl mb-4">
              <button
                type="button"
                onClick={() => switchTab('portal')}
                className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  loginTab === 'portal'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 text-emerald-800" />
                <span>Login Koperasi</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('admin')}
                className={`inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  loginTab === 'admin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Lock className="w-3.5 h-3.5 text-emerald-800" />
                <span>Login Admin</span>
              </button>
            </div>

            {backendStatusError && (
              <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800 leading-relaxed">
                <p className="font-semibold mb-0.5">Gangguan Koneksi / Database Server</p>
                <p>{backendStatusError}</p>
              </div>
            )}

            {statusLoading ? (
              <p className="text-xs text-slate-500 py-4">Memeriksa status login server...</p>
            ) : loginTab === 'portal' ? (
              <form onSubmit={handlePortalSubmit} className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    {portalNeedsBootstrap
                      ? 'Aktivasi Awal Login Koperasi'
                      : 'Masuk dengan User ID Koperasi'}
                  </h2>
                  <span className="text-[11px] text-slate-500">
                    {portalNeedsBootstrap ? 'Pengaturan Awal' : 'Akses Anggota / Staf'}
                  </span>
                </div>

                {portalNeedsBootstrap && (
                  <p className="text-xs text-slate-600 leading-relaxed bg-white border border-slate-200 rounded-lg p-3">
                    Tetapkan <strong>User ID</strong> dan <strong>Password</strong> awal koperasi untuk pertama kali, atau masuk melalui tab <strong>Login Admin</strong> untuk mengelolanya.
                  </p>
                )}

                <div>
                  <label
                    htmlFor="login-user-id"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    User ID
                  </label>
                  <input
                    id="login-user-id"
                    type="text"
                    required
                    autoComplete="username"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                    placeholder="Masukkan User ID"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                  />
                </div>

                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={portalNeedsBootstrap ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        portalNeedsBootstrap
                          ? 'Buat password awal (min. 6 karakter)'
                          : 'Masukkan Password'
                      }
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {portalNeedsBootstrap && (
                  <div>
                    <label
                      htmlFor="login-confirm-password"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Konfirmasi Password Awal
                    </label>
                    <input
                      id="login-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi password awal"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                )}

                {errorMsg && <p className="text-xs text-red-600 font-medium">{errorMsg}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0B4F3B] hover:bg-[#083B2C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Memverifikasi...'
                      : portalNeedsBootstrap
                        ? 'Aktifkan & Masuk'
                        : 'Masuk Portal Koperasi'}
                  </span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleAdminSubmit} className="space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    {adminNeedsBootstrap
                      ? 'Aktivasi Password Admin Awal'
                      : 'Login Admin Mandiri'}
                  </h2>
                  <span className="text-[11px] text-slate-500">
                    {adminNeedsBootstrap ? 'Pengaturan Awal' : 'Hak Akses Admin'}
                  </span>
                </div>

                {adminNeedsBootstrap ? (
                  <p className="text-xs text-slate-600 leading-relaxed bg-white border border-slate-200 rounded-lg p-3">
                    Tetapkan <strong>Password Admin</strong> mandiri untuk pertama kali agar Anda dapat mengelola User ID, Password Koperasi, serta pengesahan notulen rapat.
                  </p>
                ) : (
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Masukkan Password Admin Koperasi untuk mengelola akun login koperasi dan pengesahan dokumen.
                  </p>
                )}

                <div>
                  <label
                    htmlFor="admin-login-password"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {adminNeedsBootstrap ? 'Buat Password Admin (Min. 6 karakter)' : 'Password Admin'}
                  </label>
                  <div className="relative">
                    <input
                      id="admin-login-password"
                      type={showAdminPassword ? 'text' : 'password'}
                      required
                      autoComplete={adminNeedsBootstrap ? 'new-password' : 'current-password'}
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder={
                        adminNeedsBootstrap
                          ? 'Buat password Admin baru (min. 6 karakter)'
                          : 'Masukkan Password Admin'
                      }
                      className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      aria-label={showAdminPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showAdminPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {adminNeedsBootstrap && (
                  <div>
                    <label
                      htmlFor="admin-confirm-password"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Konfirmasi Password Admin
                    </label>
                    <input
                      id="admin-confirm-password"
                      type={showAdminPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={adminConfirmPassword}
                      onChange={(e) => setAdminConfirmPassword(e.target.value)}
                      placeholder="Ulangi password Admin baru"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-700"
                    />
                  </div>
                )}

                {errorMsg && <p className="text-xs text-red-600 font-medium">{errorMsg}</p>}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#0B4F3B] hover:bg-[#083B2C] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {submitting
                      ? 'Memverifikasi...'
                      : adminNeedsBootstrap
                        ? 'Aktifkan & Masuk sebagai Admin'
                        : 'Masuk sebagai Admin'}
                  </span>
                </button>
              </form>
            )}

            <p className="mt-3.5 flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
              <span>
                Admin dapat mengubah User ID & Password koperasi maupun Password Admin melalui menu Profil Koperasi setelah masuk lewat tab Login Admin.
              </span>
            </p>
          </div>

          {/* Front-page QR Code Card */}
          <div className="mt-4 bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4">
            <button
              type="button"
              onClick={() => qrDataUrl && setQrZoomOpen(true)}
              title="Klik untuk memperbesar kode QR"
              className="shrink-0 w-24 h-24 rounded-xl border border-slate-200 bg-white p-1.5 flex items-center justify-center hover:border-emerald-700 transition-colors cursor-pointer"
            >
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Kode QR untuk ${PORTAL_PUBLIC_URL}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <QrCode className="w-8 h-8 text-slate-300" />
              )}
            </button>

            <div className="flex-1 min-w-0 text-center sm:text-left">
              <p className="text-xs font-bold text-slate-900 flex items-center justify-center sm:justify-start gap-1.5">
                <QrCode className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                <span>QR Code Akses Cepat</span>
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 leading-relaxed">
                Pindai dengan kamera HP untuk langsung membuka tampilan awal portal ini:
              </p>
              <p className="mt-1 text-[11px] font-mono-tabular text-emerald-800 font-medium break-all">
                {PORTAL_PUBLIC_URL}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  {linkCopied ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-700" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Salin Link</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  disabled={!qrDataUrl}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-white bg-[#0B4F3B] hover:bg-[#083B2C] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Unduh QR</span>
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-5 border-t border-slate-200">
            <div>
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-xs">
                <FileText className="w-4 h-4 text-emerald-800 shrink-0" />
                <span>Agenda Surat & Data</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                Arsip surat, AD/ART, SOP, SK, hingga dokumen per tahun.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-xs">
                <Calendar className="w-4 h-4 text-emerald-800 shrink-0" />
                <span>Jadwal & RK/RAPB</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                Rapat rutin pengurus, pengawas, karyawan, dan RAPB tahunan.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-xs">
                <Users className="w-4 h-4 text-emerald-800 shrink-0" />
                <span>RAT, RALB & Anggota</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 leading-relaxed">
                Pantau kuorum rapat, unggah berkas, dan ekspor Word/PDF.
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Kabupaten Pacitan, Jawa Timur · Koperasi Konsumen Serba Usaha
        </p>
      </div>

      {/* Right Editorial Photography Panel */}
      <div className="hidden lg:block lg:w-[44%] relative overflow-hidden bg-[#09271E]">
        <img
          src="/src/assets/images/pacitan_cooperative_office_1796812949120.jpg"
          alt="Ruang Rapat Koperasi Konsumen Serba Usaha Pacitan"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#061D16]/90 via-[#061D16]/30 to-transparent" />
        <div className="absolute bottom-12 left-12 right-12 text-white">
          <p className="text-xs font-semibold text-amber-300 tracking-wide">
            Tata Kelola Koperasi Modern
          </p>
          <p className="mt-2 font-display text-2xl font-semibold leading-snug">
            Transparansi administrasi persuratan dan risalah rapat anggota untuk kemandirian ekonomi bersama di Pacitan.
          </p>
        </div>
      </div>

      {/* Enlarged QR Modal */}
      {qrZoomOpen && qrDataUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/65 flex items-center justify-center p-4"
          onClick={() => setQrZoomOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 text-center shadow-xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setQrZoomOpen(false)}
              aria-label="Tutup tampilan kode QR"
              className="absolute top-3 right-3 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <p className="text-sm font-bold text-slate-900">
              Kode QR Portal KKSU Pacitan
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Arahkan kamera HP untuk membuka aplikasi
            </p>
            <div className="mt-4 mx-auto w-60 h-60 p-2 border border-slate-200 rounded-xl bg-white">
              <img
                src={qrDataUrl}
                alt={`Kode QR untuk ${PORTAL_PUBLIC_URL}`}
                className="w-full h-full object-contain"
              />
            </div>
            <p className="mt-3 text-xs font-mono-tabular text-emerald-800 font-medium break-all">
              {PORTAL_PUBLIC_URL}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                {linkCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadQr}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0B4F3B] hover:bg-[#083B2C] rounded-lg transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh QR</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
