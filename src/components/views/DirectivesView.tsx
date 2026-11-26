import React, { useMemo, useRef, useState } from 'react';
import { Paperclip, Plus, Search, Upload, X } from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { uploadFileToDrive } from '../../lib/driveService';
import { connectGoogleDriveOAuth, getDriveAccessToken } from '../../lib/firebase';
import {
  convertDirectiveToTask,
  deleteDirective,
  saveDirective,
  saveDocumentRecord,
} from '../../lib/firestoreService';
import { getTodayIso } from '../../lib/validation';
import {
  DIRECTIVE_STATUSES,
  DIVISIONS,
  FIELD_LIMITS,
  getRoleCapabilities,
  type DirectiveStatus,
  type DirectiveUrgency,
  type LeadershipDirective,
  type UserDirectoryEntry,
  type UserProfile,
} from '../../types/gtms';

interface DirectivesViewProps {
  currentUser: UserProfile;
  directives: LeadershipDirective[];
  directory: UserDirectoryEntry[];
}

function statusPillClass(status: DirectiveStatus): string {
  if (status === 'Selesai') return 'bg-[#dcfce7] text-[#14532d]';
  if (status === 'Ditindaklanjuti' || status === 'Dilaporkan') return 'bg-[#dbeafe] text-[#1e3a8a]';
  return 'bg-[#f1f5f9] text-[#1e293b]';
}

export function DirectivesView({ currentUser, directives, directory }: DirectivesViewProps) {
  const caps = getRoleCapabilities(currentUser.role);
  const todayIso = getTodayIso();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<LeadershipDirective | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<LeadershipDirective | null>(null);
  const [busy, setBusy] = useState(false);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [referenceNo, setReferenceNo] = useState('');
  const [date, setDate] = useState(todayIso);
  const [sourceLeader, setSourceLeader] = useState('Ust. Bambang');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [targetDivision, setTargetDivision] = useState<string>(DIVISIONS[0]);
  const [picUid, setPicUid] = useState('');
  const [picName, setPicName] = useState(currentUser.displayName);
  const [dueDate, setDueDate] = useState('');
  const [urgency, setUrgency] = useState<DirectiveUrgency>('Normal');
  const [status, setStatus] = useState<DirectiveStatus>('Belum Dimulai');
  const [result, setResult] = useState('');
  const [followUpNotes, setFollowUpNotes] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return directives;
    return directives.filter((d) =>
      [d.title, d.content, d.sourceLeader, d.targetDivision, d.picName, d.result]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [directives, search]);

  const openCreate = () => {
    setEditing(null);
    setReferenceNo(`ARH-${String(directives.length + 1).padStart(2, '0')}`);
    setDate(todayIso);
    setSourceLeader('Pimpinan Pusat');
    setTitle('');
    setContent('');
    setTargetDivision(DIVISIONS[0]);
    setPicUid(currentUser.uid);
    setPicName(currentUser.displayName);
    setDueDate('');
    setUrgency('Normal');
    setStatus('Belum Dimulai');
    setResult('');
    setFollowUpNotes('');
    setDocumentUrl('');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (item: LeadershipDirective) => {
    setEditing(item);
    setReferenceNo(item.referenceNo);
    setDate(item.date || todayIso);
    setSourceLeader(item.sourceLeader);
    setTitle(item.title);
    setContent(item.content);
    setTargetDivision(item.targetDivision);
    setPicUid(item.picUid);
    setPicName(item.picName);
    setDueDate(item.dueDate || '');
    setUrgency(item.urgency);
    setStatus(item.status);
    setResult(item.result || '');
    setFollowUpNotes(item.followUpNotes || '');
    setDocumentUrl(item.documentUrl || '');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handlePicChange = (uid: string) => {
    setPicUid(uid);
    const found = directory.find((u) => u.uid === uid);
    if (found) setPicName(found.displayName);
  };

  const handleDriveUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDrive(true);
    setErrorMsg(null);
    try {
      const token = getDriveAccessToken() || (await connectGoogleDriveOAuth());
      const uploaded = await uploadFileToDrive(token, file);
      if (uploaded.webViewLink) setDocumentUrl(uploaded.webViewLink);
      await saveDocumentRecord(
        {
          title: `Arahan: ${title || file.name}`,
          category: 'SK & Legalitas',
          division: targetDivision,
          description: `Dokumen arahan pimpinan (${referenceNo})`,
          fileName: uploaded.name,
          mimeType: uploaded.mimeType,
          fileSize: Number(uploaded.size) || file.size,
          driveFileId: uploaded.id,
          driveWebViewLink: uploaded.webViewLink || '',
        },
        currentUser
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah dokumen Drive.');
    } finally {
      setUploadingDrive(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await saveDirective(
        {
          id: editing?.id,
          referenceNo,
          date,
          title: title || content.slice(0, 80) || 'Arahan Pimpinan',
          content,
          sourceLeader,
          targetDivision,
          picUid,
          picName,
          urgency,
          status,
          followUpNotes,
          result,
          documentUrl,
          convertedTaskId: editing?.convertedTaskId || '',
          dueDate,
        },
        currentUser
      );
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan arahan.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvert = async (item: LeadershipDirective) => {
    if (item.convertedTaskId || !caps.canWriteOperational) return;
    setConvertingId(item.id);
    try {
      await convertDirectiveToTask(item, currentUser);
    } finally {
      setConvertingId(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteDirective(confirmDelete, currentUser);
      setConfirmDelete(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Arahan Pimpinan</h1>
      </div>

      {/* Toolbar matching Screenshot 7 */}
      <div className="flex flex-wrap items-center gap-3">
        {caps.canCreateProgramOrDirective && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Catat arahan</span>
          </button>
        )}
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari arahan, pemberi, divisi, PIC..."
            className="w-full pl-9 pr-3 py-2 text-sm gtms-surface-alt border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#22c55e]"
          />
        </div>
      </div>

      {/* Table matching Screenshot 7 */}
      <section className="gtms-surface border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[1000px]">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold text-[#22c55e]">
                <th className="py-3.5 px-4">Tanggal</th>
                <th className="py-3.5 px-4">Pemberi</th>
                <th className="py-3.5 px-4 min-w-[260px]">Isi arahan</th>
                <th className="py-3.5 px-4">Divisi</th>
                <th className="py-3.5 px-4">PIC</th>
                <th className="py-3.5 px-4">Target</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Hasil</th>
                <th className="py-3.5 px-4">Tautan dokumen</th>
                <th className="py-3.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 px-4 text-center text-xs text-[var(--text-muted)]">
                    Belum ada arahan pimpinan tercatat.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const canEdit =
                    caps.canCreateProgramOrDirective ||
                    (caps.canWriteOperational && item.status !== 'Selesai');
                  const alreadyTask = Boolean(item.convertedTaskId);

                  return (
                    <tr key={item.id} className="hover:bg-white/[0.02] transition-colors align-top">
                      <td className="py-3.5 px-4 text-xs font-mono-tabular whitespace-nowrap">
                        {item.date || item.dueDate || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium">{item.sourceLeader}</td>
                      <td className="py-3.5 px-4 text-xs leading-relaxed">
                        {item.content || item.title}
                      </td>
                      <td className="py-3.5 px-4 text-xs">{item.targetDivision}</td>
                      <td className="py-3.5 px-4 text-xs">{item.picName}</td>
                      <td className="py-3.5 px-4 text-xs font-mono-tabular whitespace-nowrap">
                        {item.dueDate || '—'}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusPillClass(
                            item.status
                          )}`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)]">
                        {item.result || ''}
                      </td>
                      <td className="py-3.5 px-4 text-xs">
                        {item.documentUrl ? (
                          <a
                            href={item.documentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#60a5fa] hover:underline whitespace-nowrap"
                          >
                            <Paperclip className="w-3.5 h-3.5" />
                            <span>Buka dokumen Drive</span>
                          </a>
                        ) : (
                          ''
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex flex-col items-end gap-1.5">
                          {caps.canWriteOperational && (
                            <button
                              type="button"
                              disabled={alreadyTask || convertingId === item.id}
                              onClick={() => handleConvert(item)}
                              className={`px-3 py-1 text-xs font-medium rounded-lg border whitespace-nowrap ${
                                alreadyTask
                                  ? 'border-[#22c55e]/30 text-[#22c55e]/70 cursor-default'
                                  : 'border-[#22c55e]/70 text-[#22c55e] hover:bg-[#22c55e]/10 cursor-pointer'
                              }`}
                            >
                              {convertingId === item.id
                                ? 'Memproses...'
                                : alreadyTask
                                  ? 'Sudah jadi tugas'
                                  : 'Jadikan tugas'}
                            </button>
                          )}
                          <div className="inline-flex items-center gap-1.5">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                className="px-3 py-1 text-xs font-medium rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 cursor-pointer"
                              >
                                Ubah
                              </button>
                            )}
                            {caps.canDeleteProgramOrDirective && (
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(item)}
                                className="px-3 py-1 text-xs font-semibold rounded-lg bg-[#f87171] text-[#220707] hover:bg-[#ef4444] cursor-pointer"
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Form */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl gtms-surface border rounded-xl p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#22c55e]">
                {editing ? 'Ubah Arahan Pimpinan' : 'Catat Arahan Pimpinan'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {errorMsg && (
              <div className="mb-4 p-3 rounded-lg bg-red-950/60 border border-red-700 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Tanggal</label>
                  <input
                    type="date"
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Nomor Referensi</label>
                  <input
                    type="text"
                    required
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Pemberi Arahan</label>
                  <input
                    type="text"
                    required
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={sourceLeader}
                    onChange={(e) => setSourceLeader(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Judul Ringkas</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={FIELD_LIMITS.programTitle}
                  disabled={currentUser.role === 'Kepala Divisi'}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Isi Arahan Lengkap</label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  maxLength={FIELD_LIMITS.content}
                  disabled={currentUser.role === 'Kepala Divisi'}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Divisi</label>
                  <select
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={targetDivision}
                    onChange={(e) => setTargetDivision(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    {DIVISIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">PIC</label>
                  {directory.length > 0 && currentUser.role !== 'Kepala Divisi' ? (
                    <select
                      value={picUid}
                      onChange={(e) => handlePicChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                    >
                      <option value="">{picName}</option>
                      {directory.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      disabled={currentUser.role === 'Kepala Divisi'}
                      value={picName}
                      onChange={(e) => setPicName(e.target.value)}
                      className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Target Tanggal</label>
                  <input
                    type="date"
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as DirectiveStatus)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    {DIRECTIVE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Urgensi</label>
                  <select
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as DirectiveUrgency)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    <option value="Normal">Normal</option>
                    <option value="Penting">Penting</option>
                    <option value="Segera">Segera</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Hasil / Output</label>
                <input
                  type="text"
                  maxLength={FIELD_LIMITS.result}
                  value={result}
                  onChange={(e) => setResult(e.target.value)}
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Tautan Dokumen Drive</label>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    maxLength={FIELD_LIMITS.driveWebViewLink}
                    value={documentUrl}
                    onChange={(e) => setDocumentUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="flex-1 px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleDriveUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingDrive}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingDrive ? 'Mengunggah...' : 'Unggah Drive'}</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium gtms-surface-alt border rounded-lg cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Hapus Arahan Pimpinan"
        description={`Yakin ingin menghapus arahan "${confirmDelete?.title}" dari Firestore?`}
        confirmLabel="Hapus Arahan"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
