import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  Moon,
  Plus,
  Shield,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { uploadBackupJsonToDrive } from '../../lib/driveService';
import {
  connectGoogleDriveOAuth,
  firebaseConfig,
  getDriveAccessToken,
  subscribeDriveConnection,
  type ConnectionCheckStatus,
} from '../../lib/firebase';
import {
  buildBackupPayload,
  clearAllGovernanceData,
  importBackupToFirestore,
  parseAndValidateBackupJson,
  removeAllowedEmail,
  saveAllowedEmail,
  saveOrgCategories,
  updateUserRoleAndStatus,
  updateUserThemePreference,
} from '../../lib/firestoreService';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DIVISIONS,
  getRoleCapabilities,
  MAX_PENGURUS_PUSAT,
  USER_ROLES,
  type AllowedEmail,
  type BackupPayload,
  type DocumentRecord,
  type GovernanceReport,
  type LeadershipDirective,
  type MeetingRecord,
  type TaskItem,
  type ThemePreference,
  type UserProfile,
  type UserRole,
  type WorkProgram,
} from '../../types/gtms';

interface AdminUsersViewProps {
  currentUser: UserProfile;
  theme: ThemePreference;
  onThemeChanged: (next: ThemePreference) => void;
  categories: string[];
  programs: WorkProgram[];
  directives: LeadershipDirective[];
  tasks: TaskItem[];
  meetings: MeetingRecord[];
  reports: GovernanceReport[];
  documents: DocumentRecord[];
  allowedEmails: AllowedEmail[];
  userProfiles: UserProfile[];
  connectionStatus: ConnectionCheckStatus | null;
}

export function AdminUsersView({
  currentUser,
  theme,
  onThemeChanged,
  categories,
  programs,
  directives,
  tasks,
  meetings,
  reports,
  documents,
  allowedEmails,
  userProfiles,
  connectionStatus,
}: AdminUsersViewProps) {
  const caps = getRoleCapabilities(currentUser.role);
  const [newCategory, setNewCategory] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [driveConnected, setDriveConnected] = useState(Boolean(getDriveAccessToken()));
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('Tidak ada file yang dipilih');
  const [pendingImport, setPendingImport] = useState<{
    payload: BackupPayload;
    mode: 'merge' | 'overwrite';
  } | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Pengurus Pusat Allowlist form
  const [emailInput, setEmailInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<UserRole>('Kepala Divisi');
  const [divInput, setDivInput] = useState<string>(DIVISIONS[1]);
  const [confirmRemoveEmail, setConfirmRemoveEmail] = useState<string | null>(null);

  useEffect(() => {
    return subscribeDriveConnection(setDriveConnected);
  }, []);

  // Category CRUD (Super Admin & Waketum)
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCategory.trim();
    if (!trimmed) return;
    if (categories.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMsg('Kategori sudah ada.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await saveOrgCategories([...categories, trimmed], currentUser);
      setNewCategory('');
      setStatusMsg(`Kategori "${trimmed}" ditambahkan ke Firestore.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah kategori.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveCategory = async (cat: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await saveOrgCategories(
        categories.filter((c) => c !== cat),
        currentUser
      );
      setStatusMsg(`Kategori "${cat}" dihapus.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus kategori.');
    } finally {
      setBusy(false);
    }
  };

  // Backup JSON export
  const handleExportJson = () => {
    const payload = buildBackupPayload({
      actor: currentUser,
      programs,
      directives,
      tasks,
      meetings,
      reports,
      documents,
      categories,
      allowedEmails: currentUser.role === 'Super Admin' ? allowedEmails : undefined,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Al-Bahjah-GTMS-Backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg('Backup JSON berhasil diunduh ke perangkat Anda.');
  };

  const handleBackupToDrive = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const token = getDriveAccessToken() || (await connectGoogleDriveOAuth());
      const payload = buildBackupPayload({
        actor: currentUser,
        programs,
        directives,
        tasks,
        meetings,
        reports,
        documents,
        categories,
        allowedEmails: currentUser.role === 'Super Admin' ? allowedEmails : undefined,
      });
      const uploaded = await uploadBackupJsonToDrive(token, payload);
      setStatusMsg(`Backup JSON "${uploaded.name}" tersimpan ke folder Al-Bahjah GTMS di Google Drive.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mencadangkan ke Google Drive.');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFileName(file.name);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = parseAndValidateBackupJson(text);
      setPendingImport({ payload: parsed, mode: 'merge' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File backup JSON tidak valid.');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await importBackupToFirestore(
        pendingImport.payload,
        pendingImport.mode,
        currentUser
      );
      setStatusMsg(
        `Restore JSON selesai: ${res.created} ditambah, ${res.updated} diperbarui, ${res.skipped} dilewati.`
      );
      setPendingImport(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memulihkan data backup.');
    } finally {
      setBusy(false);
    }
  };

  const handleClearAllData = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const count = await clearAllGovernanceData(currentUser);
      setConfirmClearAll(false);
      setStatusMsg(`Seluruh data operasional (${count} dokumen) berhasil dikosongkan dari Firestore.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengosongkan data.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTheme = async () => {
    const next: ThemePreference = theme === 'dark' ? 'light' : 'dark';
    onThemeChanged(next);
    try {
      await updateUserThemePreference(currentUser.uid, next);
      setStatusMsg(`Tema diubah ke mode ${next === 'dark' ? 'Gelap (Emerald)' : 'Terang'}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan preferensi tema.');
    }
  };

  // Pengurus Pusat Allowlist handlers
  const handleAddAllowed = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const isExisting = allowedEmails.some(
        (a) => a.email.toLowerCase() === emailInput.trim().toLowerCase()
      );
      await saveAllowedEmail(
        {
          email: emailInput,
          displayName: nameInput,
          role: roleInput,
          division: divInput,
          active: true,
        },
        currentUser,
        allowedEmails.length,
        isExisting
      );
      setEmailInput('');
      setNameInput('');
      setStatusMsg('Pengurus pusat berhasil didaftarkan ke daftar akses resmi.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengurus.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveAllowed = async () => {
    if (!confirmRemoveEmail) return;
    setBusy(true);
    try {
      await removeAllowedEmail(confirmRemoveEmail, currentUser);
      setConfirmRemoveEmail(null);
      setStatusMsg('Email dihapus dari daftar izin akses.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Pengaturan</h1>
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-[#14532d]/40 border border-[#22c55e]/50 text-xs text-[#bbf7d0]">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-950/60 border border-red-700 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Top 2-Column Layout matching Screenshot 13 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* Left: Kategori pekerjaan */}
        <section className="gtms-surface border rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#22c55e]">Kategori pekerjaan</h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            {categories.map((cat) => (
              <div key={cat} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <span>{cat}</span>
                {caps.canCreateProgramOrDirective && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRemoveCategory(cat)}
                    className="w-7 h-7 rounded-lg bg-[#f87171] text-[#220707] hover:bg-[#ef4444] flex items-center justify-center shrink-0 cursor-pointer"
                    aria-label={`Hapus kategori ${cat}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {caps.canCreateProgramOrDirective && (
            <form onSubmit={handleAddCategory} className="flex items-center gap-2 pt-2">
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                placeholder="Kategori baru"
                maxLength={120}
                className="flex-1 px-3 py-2 text-sm gtms-surface-alt border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#22c55e]"
              />
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1 px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah</span>
              </button>
            </form>
          )}
        </section>

        {/* Right: Backup & restore */}
        <section className="gtms-surface border rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#22c55e]">Backup &amp; restore</h2>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Backup data (JSON)</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleBackupToDrive}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 cursor-pointer"
            >
              <Cloud className="w-3.5 h-3.5" />
              <span>{driveConnected ? 'Simpan Backup ke Drive' : 'Hubungkan & Backup ke Drive'}</span>
            </button>
          </div>

          {caps.canImportBackup && (
            <div className="flex items-center gap-2 gtms-surface-alt border rounded-lg px-3 py-2 text-xs">
              <input
                ref={importInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleSelectRestoreFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white text-[#0f172a] font-semibold rounded cursor-pointer shrink-0"
              >
                <Upload className="w-3 h-3" />
                <span>Pilih File</span>
              </button>
              <span className="text-[var(--text-secondary)] truncate">{selectedFileName}</span>
            </div>
          )}

          {caps.canClearAllData && (
            <div>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmClearAll(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#f87171] text-[#220707] hover:bg-[#ef4444] cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Kosongkan semua data</span>
              </button>
            </div>
          )}

          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Data tersimpan permanen di database Firestore Starter Tier. Hak akses: Super Admin &amp; Wakil Ketua Umum mengelola penuh, Kepala Divisi mengelola tugas operasional, Viewer hanya melihat.
          </p>

          <div>
            <button
              type="button"
              onClick={handleToggleTheme}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>Ganti tema ({theme === 'dark' ? 'Gelap → Terang' : 'Terang → Gelap'})</span>
            </button>
          </div>
        </section>
      </div>

      {/* Pengurus Pusat 1-5 Access Management (Super Admin) */}
      {caps.canManageUsers && (
        <section className="gtms-surface border rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#22c55e] flex items-center gap-2">
                <Shield className="w-4 h-4" />
                <span>Manajemen 1–5 Pengurus Pusat &amp; Role RBAC</span>
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Hanya email dalam daftar ini ({allowedEmails.length}/{MAX_PENGURUS_PUSAT}) yang diizinkan masuk ke database Yayasan Al-Bahjah.
              </p>
            </div>
          </div>

          <form onSubmit={handleAddAllowed} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            <input
              type="email"
              required
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="email@albahjah.or.id"
              className="px-3 py-2 text-xs gtms-surface-alt border rounded-lg"
            />
            <input
              type="text"
              required
              minLength={2}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Nama Pengurus"
              className="px-3 py-2 text-xs gtms-surface-alt border rounded-lg"
            />
            <select
              value={roleInput}
              onChange={(e) => setRoleInput(e.target.value as UserRole)}
              className="px-3 py-2 text-xs gtms-surface-alt border rounded-lg"
            >
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <select
              value={divInput}
              onChange={(e) => setDivInput(e.target.value)}
              className="px-3 py-2 text-xs gtms-surface-alt border rounded-lg"
            >
              {DIVISIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={busy || allowedEmails.length >= MAX_PENGURUS_PUSAT}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] disabled:opacity-50 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Tambah Pengurus</span>
            </button>
          </form>

          {/* Allowlist Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[#22c55e]">
                  <th className="py-2.5 px-3">Email Resmi</th>
                  <th className="py-2.5 px-3">Nama</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Divisi</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {allowedEmails.map((entry) => {
                  const isMainAdmin = entry.email === BOOTSTRAP_ADMIN_EMAIL;
                  return (
                    <tr key={entry.email}>
                      <td className="py-2.5 px-3 font-mono-tabular">{entry.email}</td>
                      <td className="py-2.5 px-3 font-medium">{entry.displayName}</td>
                      <td className="py-2.5 px-3">{entry.role}</td>
                      <td className="py-2.5 px-3">{entry.division}</td>
                      <td className="py-2.5 px-3">{entry.active ? 'Aktif' : 'Nonaktif'}</td>
                      <td className="py-2.5 px-3 text-right">
                        {!isMainAdmin && (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveEmail(entry.email)}
                            className="px-2.5 py-1 rounded bg-[#f87171] text-[#220707] font-semibold cursor-pointer"
                          >
                            Cabut Akses
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Registered Profiles Role Editor */}
          {userProfiles.length > 0 && (
            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
              <div className="text-xs font-semibold text-[#22c55e]">
                Akun Aktif Terdaftar ({userProfiles.length})
              </div>
              <div className="divide-y divide-[var(--border-subtle)] text-xs">
                {userProfiles.map((u) => {
                  const isMain = u.email === BOOTSTRAP_ADMIN_EMAIL;
                  return (
                    <div
                      key={u.uid}
                      className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <span className="font-semibold">{u.displayName}</span>
                        <span className="text-[var(--text-muted)] ml-2 font-mono-tabular">
                          {u.email}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          disabled={isMain || busy}
                          value={u.role}
                          onChange={(e) =>
                            updateUserRoleAndStatus(
                              u,
                              {
                                displayName: u.displayName,
                                role: e.target.value as UserRole,
                                division: u.division,
                                status: u.status,
                              },
                              currentUser
                            )
                          }
                          className="px-2.5 py-1 gtms-surface-alt border rounded"
                        >
                          {USER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                        <select
                          disabled={isMain || busy}
                          value={u.status}
                          onChange={(e) =>
                            updateUserRoleAndStatus(
                              u,
                              {
                                displayName: u.displayName,
                                role: u.role,
                                division: u.division,
                                status: e.target.value as 'active' | 'inactive',
                              },
                              currentUser
                            )
                          }
                          className="px-2.5 py-1 gtms-surface-alt border rounded"
                        >
                          <option value="active">Aktif</option>
                          <option value="inactive">Nonaktif</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Starter Tier Readiness & Free Publishing Guide */}
      <section className="gtms-surface border rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#22c55e] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>Verifikasi Kesiapan Google Cloud Starter Tier (Gratis Tanpa Kartu Kredit)</span>
          </h2>
          <a
            href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-[#60a5fa] hover:underline"
          >
            <span>Buka Firebase Auth Providers</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="gtms-surface-alt border rounded-lg p-3.5 space-y-1">
            <div className="font-semibold">1. Koneksi Database Firestore Starter Tier</div>
            <p className="text-[var(--text-secondary)]">
              {connectionStatus?.ok
                ? `Aktif (${connectionStatus.message}) — Database ID: ${firebaseConfig.firestoreDatabaseId}`
                : 'Memeriksa konektivitas Firestore...'}
            </p>
          </div>
          <div className="gtms-surface-alt border rounded-lg p-3.5 space-y-1">
            <div className="font-semibold">2. Infrastruktur Nol Biaya (Tanpa Billing)</div>
            <p className="text-[var(--text-secondary)]">
              Cloud Run Starter Tier + Firestore Starter Tier + Firebase Auth + Google Drive (drive.file). Tanpa Cloud Functions atau layanan AI berbayar.
            </p>
          </div>
        </div>
      </section>

      {/* Restore Mode Modal */}
      {pendingImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md gtms-surface border rounded-xl p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-[#22c55e]">Konfirmasi Restore Backup JSON</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              File backup berisi {pendingImport.payload.collections.tasks.length} tugas,{' '}
              {pendingImport.payload.collections.programs.length} program,{' '}
              {pendingImport.payload.collections.directives.length} arahan, dan{' '}
              {pendingImport.payload.collections.meetings.length} rapat.
            </p>
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={pendingImport.mode === 'merge'}
                  onChange={() => setPendingImport({ ...pendingImport, mode: 'merge' })}
                />
                <span>Gabungkan (hanya tambah ID baru, pertahankan data lama)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="restoreMode"
                  checked={pendingImport.mode === 'overwrite'}
                  onChange={() => setPendingImport({ ...pendingImport, mode: 'overwrite' })}
                />
                <span>Timpa dokumen dengan ID yang sama</span>
              </label>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-4 py-2 text-xs font-medium gtms-surface-alt border rounded-lg cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmImport}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#22c55e] text-[#052410] cursor-pointer"
              >
                {busy ? 'Memulihkan...' : 'Jalankan Restore'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmClearAll}
        title="Kosongkan Semua Data Operasional"
        description="Tindakan ini akan menghapus seluruh Tugas, Program Kerja, Arahan Pimpinan, Rapat, Laporan, dan Arsip Dokumen dari Firestore. Data Akun Pengurus & Kategori tetap aman. Pastikan Anda sudah mengunduh Backup JSON terlebih dahulu."
        confirmLabel="Ya, Kosongkan Semua Data"
        destructive
        busy={busy}
        onConfirm={handleClearAllData}
        onCancel={() => setConfirmClearAll(false)}
      />

      <ConfirmModal
        open={Boolean(confirmRemoveEmail)}
        title="Cabut Akses Pengurus Pusat"
        description={`Yakin ingin mencabut akses email ${confirmRemoveEmail} dari daftar izin GTMS?`}
        confirmLabel="Cabut Akses"
        destructive
        busy={busy}
        onConfirm={handleRemoveAllowed}
        onCancel={() => setConfirmRemoveEmail(null)}
      />
    </div>
  );
}
