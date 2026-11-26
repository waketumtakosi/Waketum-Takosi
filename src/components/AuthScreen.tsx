import React, { useState } from 'react';
import { type User } from 'firebase/auth';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import {
  firebaseConfig,
  logoutSession,
  refreshAuthUser,
  registerWithEmailPassword,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmailPassword,
  signInWithGoogleWorkspace,
} from '../lib/firebase';
import { BOOTSTRAP_ADMIN_EMAIL } from '../types/gtms';

interface AuthScreenProps {
  authUser: User | null;
  accessReason: 'not_allowed' | 'inactive' | 'unverified' | null;
  onAuthRefreshed: () => Promise<void>;
}

function mapAuthError(err: unknown): { message: string; needsProviderEnable?: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/operation-not-allowed')) {
    return {
      message:
        'Metode login Email & Password belum diaktifkan pada proyek Firebase Anda. Aktifkan di Firebase Console terlebih dahulu atau gunakan tombol Masuk dengan Google di bawah.',
      needsProviderEnable: true,
    };
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
    return { message: 'Email atau kata sandi tidak sesuai.' };
  }
  if (raw.includes('auth/user-not-found')) {
    return { message: 'Akun belum diaktivasi. Silakan gunakan tab Aktivasi Akun terlebih dahulu.' };
  }
  if (raw.includes('auth/email-already-in-use')) {
    return { message: 'Email ini sudah terdaftar. Silakan masuk melalui tab Masuk.' };
  }
  if (raw.includes('auth/weak-password')) {
    return { message: 'Kata sandi minimal 6 karakter.' };
  }
  if (raw.includes('auth/too-many-requests')) {
    return { message: 'Terlalu banyak percobaan. Tunggu beberapa saat lalu coba lagi.' };
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return { message: 'Jendela masuk Google ditutup sebelum selesai.' };
  }
  return { message: raw };
}

export function AuthScreen({ authUser, accessReason, onAuthRefreshed }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsProviderEnable, setNeedsProviderEnable] = useState(false);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const providersUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;

  // State 1: Signed in, waiting for email verification
  if (authUser && accessReason === 'unverified') {
    const handleResend = async () => {
      setBusy(true);
      setErrorMsg(null);
      try {
        await resendVerificationEmail();
        setInfoMsg(`Email verifikasi telah dikirim ulang ke ${authUser.email}. Periksa kotak masuk atau folder spam.`);
      } catch (err) {
        setErrorMsg(mapAuthError(err).message);
      } finally {
        setBusy(false);
      }
    };

    const handleCheckVerified = async () => {
      setBusy(true);
      setErrorMsg(null);
      try {
        const refreshed = await refreshAuthUser();
        if (refreshed?.emailVerified) {
          await onAuthRefreshed();
        } else {
          setInfoMsg('Status email masih belum terverifikasi. Klik tautan pada email Anda terlebih dahulu.');
        }
      } catch (err) {
        setErrorMsg(mapAuthError(err).message);
      } finally {
        setBusy(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 text-emerald-700 mb-4">
            <Mail className="w-6 h-6 shrink-0" />
            <h1 className="text-xl font-bold text-slate-900">Verifikasi Email Pengurus</h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            Akun <span className="font-semibold text-slate-900">{authUser.email}</span> perlu verifikasi email satu kali untuk menjaga keamanan akses database pengurus pusat.
          </p>
          {infoMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
              {infoMsg}
            </div>
          )}
          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {errorMsg}
            </div>
          )}
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleCheckVerified}
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{busy ? 'Memeriksa...' : 'Saya Sudah Verifikasi (Lanjutkan)'}</span>
            </button>
            <button
              type="button"
              onClick={handleResend}
              disabled={busy}
              className="w-full px-4 py-2.5 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Kirim Ulang Email Verifikasi
            </button>
            <button
              type="button"
              onClick={() => logoutSession()}
              className="w-full flex items-center justify-center gap-2 px-4 py-2 text-sm text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Keluar & Ganti Akun</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // State 2: Signed in & verified, but not in Pengurus Pusat allowlist or inactive
  if (authUser && (accessReason === 'not_allowed' || accessReason === 'inactive')) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 text-amber-700 mb-4">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <h1 className="text-xl font-bold text-slate-900">Akses Pengurus Dibatasi</h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            {accessReason === 'inactive'
              ? `Akun ${authUser.email} saat ini berstatus nonaktif oleh Super Admin.`
              : `Email ${authUser.email} belum terdaftar pada daftar resmi 1–5 Pengurus Pusat Yayasan Al-Bahjah.`}
          </p>
          <p className="text-xs text-slate-500 leading-relaxed mb-6">
            Hubungi Super Admin ({BOOTSTRAP_ADMIN_EMAIL}) untuk mendaftarkan email Anda pada menu Pengaturan Pengurus sebelum masuk kembali.
          </p>
          <button
            type="button"
            onClick={() => logoutSession()}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar & Gunakan Akun Lain</span>
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setNeedsProviderEnable(false);
    setBusy(true);

    try {
      if (mode === 'login') {
        await signInWithEmailPassword(email, password);
      } else if (mode === 'register') {
        await registerWithEmailPassword(email, password, displayName);
        setInfoMsg('Akun berhasil dibuat. Silakan cek email Anda untuk tautan verifikasi.');
      } else {
        await sendPasswordReset(email);
        setInfoMsg('Tautan atur ulang kata sandi telah dikirim ke email Anda.');
        setMode('login');
      }
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
      setNeedsProviderEnable(Boolean(mapped.needsProviderEnable));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setNeedsProviderEnable(false);
    setBusy(true);
    try {
      await signInWithGoogleWorkspace();
    } catch (err) {
      const mapped = mapAuthError(err);
      setErrorMsg(mapped.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Institutional Column */}
      <div className="lg:w-5/12 bg-emerald-950 text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="text-xs font-medium tracking-wide text-emerald-300 mb-3">
            Yayasan Al-Bahjah · Pengurus Pusat
          </div>
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight leading-tight text-balance mb-4">
            Al-Bahjah GTMS
          </h1>
          <p className="text-sm text-emerald-100/85 leading-relaxed max-w-md">
            Sistem Manajemen Tata Kelola, Tugas, Program Kerja, Arahan Pimpinan, Rapat, dan Laporan terpusat untuk 1–5 Pengurus Pusat Yayasan Al-Bahjah.
          </p>
        </div>

        <div className="mt-10 pt-8 border-t border-emerald-800/70 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold">Akses Terbatas & Role-Based</div>
              <p className="text-xs text-emerald-200/80 mt-0.5">
                Mendukung role Super Admin, Wakil Ketua Umum, Kepala Divisi, dan Viewer dengan proteksi langsung di aturan database Firestore.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold">Google Cloud Starter Tier Gratis</div>
              <p className="text-xs text-emerald-200/80 mt-0.5">
                Berjalan penuh di Cloud Run & Firestore Starter Tier tanpa kartu kredit, dilengkapi backup JSON dan arsip Google Drive.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Portal Pengurus Pusat</h2>
            <p className="text-sm text-slate-500 mt-1">
              Masuk menggunakan email dan kata sandi pengurus yang terdaftar.
            </p>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'login' || mode === 'reset'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Aktivasi Akun Baru
            </button>
          </div>

          {infoMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed">
              {infoMsg}
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 leading-relaxed">
              <p>{errorMsg}</p>
              {needsProviderEnable && (
                <a
                  href={providersUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block mt-2 font-semibold underline text-red-900"
                >
                  Buka Firebase Console (Authentication &gt; Sign-in method) →
                </a>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Lengkap Pengurus
                </label>
                <div className="relative">
                  <UserPlus className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Contoh: Ust. Ahmad Fauzi"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email Pengurus Pusat
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  maxLength={128}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@albahjah.or.id"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">Kata Sandi</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => setMode('reset')}
                      className="text-xs text-emerald-700 hover:underline cursor-pointer"
                    >
                      Lupa kata sandi?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-700 text-white text-sm font-semibold rounded-lg hover:bg-emerald-800 transition-colors cursor-pointer disabled:opacity-60"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {busy
                  ? 'Memproses...'
                  : mode === 'login'
                    ? 'Masuk ke GTMS'
                    : mode === 'register'
                      ? 'Aktifkan Akun Pengurus'
                      : 'Kirim Email Reset'}
              </span>
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-xs text-slate-600 hover:text-slate-900 py-1 cursor-pointer"
              >
                Kembali ke halaman masuk
              </button>
            )}
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-xs text-slate-400">atau masuk dengan Google</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={busy}
            className="gsi-material-button"
          >
            <div className="gsi-material-button-state" />
            <div className="gsi-material-button-content-wrapper">
              <div className="gsi-material-button-icon">
                <svg
                  version="1.1"
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  style={{ display: 'block' }}
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
              </div>
              <span className="gsi-material-button-contents">Sign in with Google</span>
            </div>
          </button>

          <p className="mt-5 text-xs text-slate-500 text-center leading-relaxed">
            Hanya email yang terdaftar sebagai Pengurus Pusat Yayasan Al-Bahjah yang dapat mengakses sistem.
          </p>
        </div>
      </div>
    </div>
  );
}
