import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { deleteProgram, saveProgram } from '../../lib/firestoreService';
import {
  DIVISIONS,
  FIELD_LIMITS,
  getRoleCapabilities,
  type ProgramStatus,
  type TaskItem,
  type UserDirectoryEntry,
  type UserProfile,
  type WorkProgram,
} from '../../types/gtms';

interface ProgramsViewProps {
  currentUser: UserProfile;
  programs: WorkProgram[];
  tasks: TaskItem[];
  directory: UserDirectoryEntry[];
}

export function ProgramsView({ currentUser, programs, tasks, directory }: ProgramsViewProps) {
  const caps = getRoleCapabilities(currentUser.role);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WorkProgram | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<WorkProgram | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [division, setDivision] = useState<string>(DIVISIONS[0]);
  const [picUid, setPicUid] = useState('');
  const [picName, setPicName] = useState(currentUser.displayName);
  const [period, setPeriod] = useState('2026');
  const [targetOutcome, setTargetOutcome] = useState('');
  const [budgetNote, setBudgetNote] = useState('');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<ProgramStatus>('Perencanaan');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const openCreate = () => {
    setEditing(null);
    setCode(`PK-${String(programs.length + 1).padStart(2, '0')}`);
    setTitle('');
    setDescription('');
    setDivision(DIVISIONS[0]);
    setPicUid(currentUser.uid);
    setPicName(currentUser.displayName);
    setPeriod('2026');
    setTargetOutcome('');
    setBudgetNote('');
    setProgress(0);
    setStatus('Perencanaan');
    setStartDate('');
    setEndDate('');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (prog: WorkProgram) => {
    setEditing(prog);
    setCode(prog.code);
    setTitle(prog.title);
    setDescription(prog.description);
    setDivision(prog.division);
    setPicUid(prog.picUid);
    setPicName(prog.picName);
    setPeriod(prog.period);
    setTargetOutcome(prog.targetOutcome);
    setBudgetNote(prog.budgetNote);
    setProgress(prog.progress);
    setStatus(prog.status);
    setStartDate(prog.startDate);
    setEndDate(prog.endDate);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handlePicChange = (uid: string) => {
    setPicUid(uid);
    const found = directory.find((d) => d.uid === uid);
    if (found) setPicName(found.displayName);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await saveProgram(
        {
          id: editing?.id,
          code,
          title,
          description,
          division,
          picUid,
          picName,
          period,
          targetOutcome,
          budgetNote,
          progress,
          status,
          startDate,
          endDate,
        },
        currentUser
      );
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan program kerja.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteProgram(confirmDelete, currentUser);
      setConfirmDelete(null);
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return programs;
    return programs.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.division.toLowerCase().includes(q) ||
        p.period.toLowerCase().includes(q)
    );
  }, [programs, search]);

  const unlinkedTasks = useMemo(
    () => tasks.filter((t) => !t.programId || !programs.some((p) => p.id === t.programId)),
    [tasks, programs]
  );
  const unlinkedDone = unlinkedTasks.filter((t) => t.status === 'Selesai').length;
  const unlinkedProgress =
    unlinkedTasks.length > 0
      ? Math.round(
          unlinkedTasks.reduce((sum, t) => sum + (Number(t.progress) || 0), 0) / unlinkedTasks.length
        )
      : 0;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Program Kerja</h1>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        {caps.canCreateProgramOrDirective && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah program</span>
          </button>
        )}
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari program, deskripsi, divisi..."
            className="w-full pl-9 pr-3 py-2 text-sm gtms-surface-alt border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#22c55e]"
          />
        </div>
      </div>

      {/* Table matching Screenshot 4 */}
      <section className="gtms-surface border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold text-[#22c55e]">
                <th className="py-3.5 px-4">Program</th>
                <th className="py-3.5 px-4">Deskripsi</th>
                <th className="py-3.5 px-4">Divisi</th>
                <th className="py-3.5 px-4">Periode</th>
                <th className="py-3.5 px-4 text-right">Tugas</th>
                <th className="py-3.5 px-4 text-right">Selesai</th>
                <th className="py-3.5 px-4 min-w-[140px]">Progres</th>
                <th className="py-3.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
              {filtered.map((prog) => {
                const progTasks = tasks.filter((t) => t.programId === prog.id);
                const doneCount = progTasks.filter((t) => t.status === 'Selesai').length;
                const displayProgress =
                  progTasks.length > 0
                    ? Math.round(
                        progTasks.reduce((s, t) => s + (Number(t.progress) || 0), 0) / progTasks.length
                      )
                    : prog.progress;

                const canEdit =
                  caps.canCreateProgramOrDirective ||
                  (caps.canWriteOperational && prog.status !== 'Selesai');

                return (
                  <tr key={prog.id} className="hover:bg-white/[0.02] transition-colors align-middle">
                    <td className="py-3.5 px-4 font-medium">{prog.title}</td>
                    <td className="py-3.5 px-4 text-xs text-[var(--text-secondary)] max-w-xs">
                      {prog.description || ''}
                    </td>
                    <td className="py-3.5 px-4 text-xs">{prog.division}</td>
                    <td className="py-3.5 px-4 text-xs font-mono-tabular">{prog.period}</td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular">{progTasks.length}</td>
                    <td className="py-3.5 px-4 text-right font-mono-tabular">{doneCount}</td>
                    <td className="py-3.5 px-4">
                      <div className="text-xs font-mono-tabular mb-1">{displayProgress}%</div>
                      <div className="h-2 w-28 rounded-full bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] overflow-hidden">
                        <div
                          className="h-full bg-[#22c55e] rounded-full"
                          style={{ width: `${displayProgress}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEdit(prog)}
                            className="px-3 py-1 text-xs font-medium rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 cursor-pointer"
                          >
                            Ubah
                          </button>
                        )}
                        {caps.canDeleteProgramOrDirective && (
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(prog)}
                            className="px-3 py-1 text-xs font-semibold rounded-lg bg-[#f87171] text-[#220707] hover:bg-[#ef4444] cursor-pointer"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {/* (tanpa program) aggregated row when unlinked tasks exist */}
              {!search.trim() && unlinkedTasks.length > 0 && (
                <tr className="bg-[var(--bg-surface-alt)]/40 align-middle">
                  <td className="py-3.5 px-4 text-[var(--text-secondary)]">(tanpa program)</td>
                  <td className="py-3.5 px-4" />
                  <td className="py-3.5 px-4" />
                  <td className="py-3.5 px-4" />
                  <td className="py-3.5 px-4 text-right font-mono-tabular">{unlinkedTasks.length}</td>
                  <td className="py-3.5 px-4 text-right font-mono-tabular">{unlinkedDone}</td>
                  <td className="py-3.5 px-4">
                    <div className="text-xs font-mono-tabular mb-1">{unlinkedProgress}%</div>
                    <div className="h-2 w-28 rounded-full bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] overflow-hidden">
                      <div
                        className="h-full bg-[#22c55e] rounded-full"
                        style={{ width: `${unlinkedProgress}%` }}
                      />
                    </div>
                  </td>
                  <td className="py-3.5 px-4" />
                </tr>
              )}

              {filtered.length === 0 && unlinkedTasks.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 px-4 text-center text-xs text-[var(--text-muted)]">
                    Belum ada program kerja tercatat.
                  </td>
                </tr>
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
                {editing ? 'Ubah Program Kerja' : 'Tambah Program Kerja'}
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
                  <label className="block text-xs font-semibold mb-1">Kode</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={FIELD_LIMITS.code}
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Nama Program</label>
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
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Deskripsi</label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.description}
                  disabled={currentUser.role === 'Kepala Divisi'}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Divisi</label>
                  <select
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={division}
                    onChange={(e) => setDivision(e.target.value)}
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
                  <label className="block text-xs font-semibold mb-1">Periode</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={FIELD_LIMITS.period}
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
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
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Mulai</label>
                  <input
                    type="date"
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Selesai</label>
                  <input
                    type="date"
                    disabled={currentUser.role === 'Kepala Divisi'}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Progres (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={progress}
                    onChange={(e) => setProgress(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProgramStatus)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    <option value="Perencanaan">Perencanaan</option>
                    <option value="Berjalan">Berjalan</option>
                    <option value="Evaluasi">Evaluasi</option>
                    <option value="Selesai">Selesai</option>
                  </select>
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
        title="Hapus Program Kerja"
        description={`Yakin ingin menghapus program "${confirmDelete?.title}" dari Firestore?`}
        confirmLabel="Hapus Program"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
