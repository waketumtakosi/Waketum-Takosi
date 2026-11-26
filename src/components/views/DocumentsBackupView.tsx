import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Paperclip, RefreshCw, Trash2, Upload } from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { deleteDriveFile, listDriveFiles, uploadFileToDrive } from '../../lib/driveService';
import {
  connectGoogleDriveOAuth,
  getDriveAccessToken,
  subscribeDriveConnection,
} from '../../lib/firebase';
import { deleteDocumentRecord, saveDocumentRecord } from '../../lib/firestoreService';
import {
  DIVISIONS,
  getRoleCapabilities,
  type DocumentCategory,
  type DocumentRecord,
  type DriveFileItem,
  type LeadershipDirective,
  type MeetingRecord,
  type TaskItem,
  type UserProfile,
} from '../../types/gtms';

interface DocumentsBackupViewProps {
  currentUser: UserProfile;
  documents: DocumentRecord[];
  tasks: TaskItem[];
  directives: LeadershipDirective[];
  meetings: MeetingRecord[];
}

export function DocumentsBackupView({
  currentUser,
  documents,
  tasks,
  directives,
  meetings,
}: DocumentsBackupViewProps) {
  const caps = getRoleCapabilities(currentUser.role);
  const [driveConnected, setDriveConnected] = useState(Boolean(getDriveAccessToken()));
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [docTitle, setDocTitle] = useState('');
  const [docCategory, setDocCategory] = useState<DocumentCategory>('SK & Legalitas');
  const [docDivision, setDocDivision] = useState<string>(DIVISIONS[0]);
  const [docDescription, setDocDescription] = useState('');
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] = useState<DocumentRecord | null>(null);

  useEffect(() => {
    return subscribeDriveConnection(setDriveConnected);
  }, []);

  const refreshDriveFiles = async (tokenOverride?: string) => {
    const token = tokenOverride || getDriveAccessToken();
    if (!token) return;
    const files = await listDriveFiles(token);
    setDriveFiles(files);
  };

  const handleConnectDrive = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const token = await connectGoogleDriveOAuth();
      await refreshDriveFiles(token);
      setStatusMsg('Terhubung ke Google Drive Yayasan (izin akses folder aplikasi drive.file).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghubungkan Google Drive.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const token = getDriveAccessToken() || (await connectGoogleDriveOAuth());
      const uploaded = await uploadFileToDrive(token, file);
      await saveDocumentRecord(
        {
          title: docTitle.trim() || file.name,
          category: docCategory,
          division: docDivision,
          description: docDescription.trim() || 'Diunggah melalui Arsip Dokumen GTMS',
          fileName: uploaded.name,
          mimeType: uploaded.mimeType,
          fileSize: Number(uploaded.size) || file.size,
          driveFileId: uploaded.id,
          driveWebViewLink: uploaded.webViewLink || '',
        },
        currentUser
      );
      setDocTitle('');
      setDocDescription('');
      await refreshDriveFiles(token);
      setStatusMsg(`Dokumen "${uploaded.name}" berhasil disimpan ke Google Drive & Firestore.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah dokumen.');
    } finally {
      setBusy(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handleDeleteDocRecord = async () => {
    if (!confirmDeleteDoc) return;
    setBusy(true);
    try {
      const token = getDriveAccessToken();
      if (token && confirmDeleteDoc.driveFileId) {
        await deleteDriveFile(token, confirmDeleteDoc.driveFileId).catch(() => {});
      }
      await deleteDocumentRecord(confirmDeleteDoc, currentUser);
      setConfirmDeleteDoc(null);
      if (token) await refreshDriveFiles(token);
    } finally {
      setBusy(false);
    }
  };

  // Unified evidence & attachment table matching Screenshot 12
  const unifiedRows = useMemo(() => {
    const rows: Array<{
      key: string;
      sourceTitle: string;
      division: string;
      note: string;
      url: string;
    }> = [];

    for (const t of tasks) {
      if (t.evidenceUrl || t.evidence) {
        rows.push({
          key: `tsk-${t.id}`,
          sourceTitle: t.title,
          division: t.division,
          note: t.evidence || '',
          url: t.evidenceUrl || '',
        });
      }
    }
    for (const d of directives) {
      if (d.documentUrl) {
        rows.push({
          key: `dir-${d.id}`,
          sourceTitle: `Arahan: ${d.title}`,
          division: d.targetDivision,
          note: d.result || d.referenceNo,
          url: d.documentUrl,
        });
      }
    }
    for (const m of meetings) {
      if (m.documentUrl) {
        rows.push({
          key: `mtg-${m.id}`,
          sourceTitle: `Rapat: ${m.title}`,
          division: 'Pengurus Pusat',
          note: m.date,
          url: m.documentUrl,
        });
      }
    }
    for (const docRec of documents) {
      rows.push({
        key: `doc-${docRec.id}`,
        sourceTitle: docRec.title,
        division: docRec.division,
        note: `${docRec.category}${docRec.description ? ` — ${docRec.description}` : ''}`,
        url: docRec.driveWebViewLink || '',
      });
    }
    return rows;
  }, [tasks, directives, meetings, documents]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Arsip Dokumen</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Himpunan tautan bukti tugas, dokumen arahan, notula rapat, dan penyimpanan langsung Google Drive.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleConnectDrive}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] transition-colors cursor-pointer"
          >
            {driveConnected ? 'Google Drive Terhubung' : 'Hubungkan Google Drive'}
          </button>
          {driveConnected && (
            <button
              type="button"
              disabled={busy}
              onClick={() => refreshDriveFiles()}
              className="p-2 rounded-lg gtms-surface border text-[#22c55e] hover:opacity-85 cursor-pointer"
              aria-label="Segarkan daftar Drive"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          )}
        </div>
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

      {/* Main Arsip Dokumen Table matching Screenshot 12 */}
      <section className="gtms-surface border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold text-[#22c55e]">
                <th className="py-3.5 px-5">Tugas / Sumber</th>
                <th className="py-3.5 px-4">Divisi</th>
                <th className="py-3.5 px-4">Bukti / keterangan</th>
                <th className="py-3.5 px-5">Tautan dokumen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
              {unifiedRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-5 text-center text-xs text-[var(--text-muted)]">
                    Belum ada tautan dokumen atau bukti tugas yang dilampirkan.
                  </td>
                </tr>
              ) : (
                unifiedRows.map((row) => (
                  <tr key={row.key} className="hover:bg-white/[0.02] transition-colors align-top">
                    <td className="py-3.5 px-5 font-medium">{row.sourceTitle}</td>
                    <td className="py-3.5 px-4 text-xs">{row.division}</td>
                    <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)]">{row.note}</td>
                    <td className="py-3.5 px-5 text-xs">
                      {row.url ? (
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-[#60a5fa] hover:underline"
                        >
                          <Paperclip className="w-3.5 h-3.5 shrink-0" />
                          <span>Buka dokumen Drive</span>
                        </a>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Upload to Google Drive & Firestore Registry */}
      {caps.canWriteOperational && (
        <section className="gtms-surface border rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#22c55e]">
            Unggah Dokumen Baru ke Google Drive (Folder Al-Bahjah GTMS)
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Judul dokumen (opsional, default nama file)"
              className="px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
            />
            <select
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value as DocumentCategory)}
              className="px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
            >
              <option value="SK & Legalitas">SK & Legalitas</option>
              <option value="SOP & Panduan">SOP & Panduan</option>
              <option value="Notulensi">Notulensi</option>
              <option value="Laporan">Laporan</option>
              <option value="Lainnya">Lainnya</option>
            </select>
            <select
              value={docDivision}
              onChange={(e) => setDocDivision(e.target.value)}
              className="px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
            >
              {DIVISIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={docDescription}
              onChange={(e) => setDocDescription(e.target.value)}
              placeholder="Keterangan singkat dokumen..."
              className="flex-1 min-w-[220px] px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
            />
            <input ref={uploadInputRef} type="file" onChange={handleUploadFile} className="hidden" />
            <button
              type="button"
              disabled={busy}
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Pilih & Unggah ke Drive</span>
            </button>
          </div>
        </section>
      )}

      {/* Saved Document Records Management */}
      {documents.length > 0 && (
        <section className="gtms-surface border rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#22c55e]">
            Daftar File Arsip Terdaftar ({documents.length})
          </h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            {documents.map((docRec) => (
              <div key={docRec.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{docRec.title}</div>
                  <div className="text-[var(--text-muted)]">
                    {docRec.category} · {docRec.division} · {docRec.fileName}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {docRec.driveWebViewLink && (
                    <a
                      href={docRec.driveWebViewLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#22c55e]/60 text-[#22c55e]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Buka</span>
                    </a>
                  )}
                  {caps.canDeleteProgramOrDirective && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteDoc(docRec)}
                      className="p-1.5 rounded-lg bg-[#f87171] text-[#220707] hover:bg-[#ef4444] cursor-pointer"
                      aria-label="Hapus arsip"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Recent Drive Folder Files */}
      {driveConnected && driveFiles.length > 0 && (
        <section className="gtms-surface border rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#22c55e]">
            File di Google Drive Aplikasi ({driveFiles.length})
          </h2>
          <div className="divide-y divide-[var(--border-subtle)] text-xs">
            {driveFiles.map((f) => (
              <div key={f.id} className="py-2.5 flex items-center justify-between gap-4">
                <span className="truncate font-medium">{f.name}</span>
                {f.webViewLink && (
                  <a
                    href={f.webViewLink}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#60a5fa] hover:underline shrink-0"
                  >
                    Buka di Drive
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <ConfirmModal
        open={Boolean(confirmDeleteDoc)}
        title="Hapus Arsip Dokumen"
        description={`Yakin ingin menghapus catatan dokumen "${confirmDeleteDoc?.title}"?`}
        confirmLabel="Hapus Dokumen"
        destructive
        busy={busy}
        onConfirm={handleDeleteDocRecord}
        onCancel={() => setConfirmDeleteDoc(null)}
      />
    </div>
  );
}
