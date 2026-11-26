import React, { useMemo, useRef, useState } from 'react';
import { ExternalLink, LayoutGrid, Paperclip, Plus, Search, Table2, Upload, X } from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { uploadFileToDrive } from '../../lib/driveService';
import { connectGoogleDriveOAuth, getDriveAccessToken } from '../../lib/firebase';
import { deleteTask, saveDocumentRecord, saveTask } from '../../lib/firestoreService';
import {
  getEffectiveTaskStatus,
  getTodayIso,
  isTaskOverdue,
} from '../../lib/validation';
import {
  DEFAULT_CATEGORIES,
  DIVISIONS,
  FIELD_LIMITS,
  getRoleCapabilities,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type LeadershipDirective,
  type TaskItem,
  type TaskPriority,
  type TaskStatus,
  type UserDirectoryEntry,
  type UserProfile,
  type WorkProgram,
} from '../../types/gtms';

interface TasksViewProps {
  currentUser: UserProfile;
  tasks: TaskItem[];
  programs: WorkProgram[];
  directives: LeadershipDirective[];
  directory: UserDirectoryEntry[];
  categories: string[];
  divisionScope?: string;
  pageTitle?: string;
}

function priorityBadgeStyle(priority: TaskPriority): string {
  switch (priority) {
    case 'Mendesak':
    case 'Sangat Tinggi':
      return 'bg-[#fecaca] text-[#7f1d1d]';
    case 'Tinggi':
      return 'bg-[#fed7aa] text-[#7c2d12]';
    case 'Sedang':
      return 'bg-[#fde68a] text-[#78350f]';
    default:
      return 'bg-[#e2e8f0] text-[#1e293b]';
  }
}

function statusBadgeStyle(status: string): string {
  if (status === 'Terlambat') return 'bg-[#fecaca] text-[#7f1d1d]';
  if (status === 'Selesai') return 'bg-[#dcfce7] text-[#14532d]';
  if (status === 'Sedang Berjalan') return 'bg-[#dbeafe] text-[#1e3a8a]';
  if (status === 'Menunggu Persetujuan' || status === 'Menunggu Review') {
    return 'bg-[#fef3c7] text-[#78350f]';
  }
  return 'bg-[#f1f5f9] text-[#1e293b]';
}

export function TasksView({
  currentUser,
  tasks,
  programs,
  directives,
  directory,
  categories,
  divisionScope,
  pageTitle = 'Matriks To Do List',
}: TasksViewProps) {
  const caps = getRoleCapabilities(currentUser.role);
  const todayIso = getTodayIso();
  const categoryOptions = categories.length > 0 ? categories : [...DEFAULT_CATEGORIES];

  const [search, setSearch] = useState('');
  const [filterDivision, setFilterDivision] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterPriority, setFilterPriority] = useState('ALL');
  const [deadlineFrom, setDeadlineFrom] = useState('');
  const [deadlineTo, setDeadlineTo] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'card'>('table');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<TaskItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadingDrive, setUploadingDrive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Form states
  const [category, setCategory] = useState(categoryOptions[0] || '');
  const [programId, setProgramId] = useState('');
  const [directiveId, setDirectiveId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [division, setDivision] = useState<string>(divisionScope || DIVISIONS[0]);
  const [assigneeUid, setAssigneeUid] = useState('');
  const [assigneeName, setAssigneeName] = useState(currentUser.displayName);
  const [involved, setInvolved] = useState('');
  const [startDate, setStartDate] = useState(todayIso);
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Sedang');
  const [targetOutput, setTargetOutput] = useState('');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<TaskStatus>('Belum Dimulai');
  const [waketumNotes, setWaketumNotes] = useState('');
  const [followUp, setFollowUp] = useState('');
  const [evidence, setEvidence] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');

  const scopedTasks = useMemo(() => {
    if (!divisionScope) return tasks;
    return tasks.filter((t) => t.division === divisionScope);
  }, [tasks, divisionScope]);

  // 8 KPI cards for Division pages (matching Screenshots 5 & 6)
  const kpiCards = useMemo(() => {
    const total = scopedTasks.length;
    const notStarted = scopedTasks.filter(
      (t) => t.status === 'Belum Dimulai' && !isTaskOverdue(t, todayIso)
    ).length;
    const inProgress = scopedTasks.filter(
      (t) => t.status === 'Sedang Berjalan' && !isTaskOverdue(t, todayIso)
    ).length;
    const waiting = scopedTasks.filter(
      (t) => t.status === 'Menunggu Persetujuan' || t.status === 'Menunggu Review'
    ).length;
    const done = scopedTasks.filter((t) => t.status === 'Selesai').length;
    const overdue = scopedTasks.filter((t) => isTaskOverdue(t, todayIso)).length;
    const highPrio = scopedTasks.filter(
      (t) => t.priority === 'Sangat Tinggi' || t.priority === 'Mendesak'
    ).length;
    const pct =
      total > 0
        ? Math.round(scopedTasks.reduce((s, t) => s + (Number(t.progress) || 0), 0) / total)
        : 0;
    return [
      { label: 'Total tugas', value: String(total) },
      { label: 'Belum dimulai', value: String(notStarted) },
      { label: 'Sedang berjalan', value: String(inProgress) },
      { label: 'Menunggu persetujuan', value: String(waiting) },
      { label: 'Selesai', value: String(done) },
      { label: 'Terlambat', value: String(overdue) },
      { label: 'Prioritas sangat tinggi', value: String(highPrio) },
      { label: 'Penyelesaian', value: `${pct}%` },
    ];
  }, [scopedTasks, todayIso]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedTasks.filter((t) => {
      if (!divisionScope && filterDivision !== 'ALL' && t.division !== filterDivision) return false;
      const effStatus = getEffectiveTaskStatus(t, todayIso);
      if (filterStatus !== 'ALL' && effStatus !== filterStatus && t.status !== filterStatus) {
        return false;
      }
      if (filterPriority !== 'ALL' && t.priority !== filterPriority) return false;
      if (deadlineFrom && (!t.dueDate || t.dueDate < deadlineFrom)) return false;
      if (deadlineTo && (!t.dueDate || t.dueDate > deadlineTo)) return false;
      if (q) {
        const hay = [
          t.title,
          t.description,
          t.category,
          t.division,
          t.assigneeName,
          t.involved,
          t.targetOutput,
          t.waketumNotes,
          t.followUp,
          t.evidence,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    scopedTasks,
    divisionScope,
    filterDivision,
    filterStatus,
    filterPriority,
    deadlineFrom,
    deadlineTo,
    search,
    todayIso,
  ]);

  const divisionDropdownOptions = useMemo(() => {
    return Array.from(new Set<string>([...DIVISIONS, ...tasks.map((t) => t.division).filter(Boolean)]));
  }, [tasks]);

  const openCreate = () => {
    setEditing(null);
    setCategory(categoryOptions[0] || '');
    setProgramId('');
    setDirectiveId('');
    setTitle('');
    setDescription('');
    setDivision(divisionScope || DIVISIONS[0]);
    setAssigneeUid(currentUser.uid);
    setAssigneeName(currentUser.displayName);
    setInvolved('');
    setStartDate(todayIso);
    setDueDate('');
    setPriority('Sedang');
    setTargetOutput('');
    setProgress(0);
    setStatus('Belum Dimulai');
    setWaketumNotes('');
    setFollowUp('');
    setEvidence('');
    setEvidenceUrl('');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (task: TaskItem) => {
    setEditing(task);
    setCategory(task.category || categoryOptions[0] || '');
    setProgramId(task.programId || '');
    setDirectiveId(task.directiveId || '');
    setTitle(task.title);
    setDescription(task.description || '');
    setDivision(task.division || divisionScope || DIVISIONS[0]);
    setAssigneeUid(task.assigneeUid || '');
    setAssigneeName(task.assigneeName || currentUser.displayName);
    setInvolved(task.involved || '');
    setStartDate(task.startDate || '');
    setDueDate(task.dueDate || '');
    setPriority(task.priority);
    setTargetOutput(task.targetOutput || '');
    setProgress(task.progress ?? 0);
    setStatus(task.status);
    setWaketumNotes(task.waketumNotes || '');
    setFollowUp(task.followUp || '');
    setEvidence(task.evidence || '');
    setEvidenceUrl(task.evidenceUrl || '');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleAssigneeSelect = (uid: string) => {
    setAssigneeUid(uid);
    const found = directory.find((d) => d.uid === uid);
    if (found) setAssigneeName(found.displayName);
  };

  const handleUploadDriveEvidence = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingDrive(true);
    setErrorMsg(null);
    try {
      const token = getDriveAccessToken() || (await connectGoogleDriveOAuth());
      const uploaded = await uploadFileToDrive(token, file);
      if (uploaded.webViewLink) {
        setEvidenceUrl(uploaded.webViewLink);
      }
      if (!evidence.trim()) {
        setEvidence(file.name);
      }
      await saveDocumentRecord(
        {
          title: file.name,
          category: 'Lainnya',
          division,
          description: `Bukti tugas: ${title || 'Matriks Tugas'}`,
          fileName: uploaded.name,
          mimeType: uploaded.mimeType,
          fileSize: Number(uploaded.size) || file.size,
          driveFileId: uploaded.id,
          driveWebViewLink: uploaded.webViewLink || '',
        },
        currentUser
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah bukti ke Google Drive.');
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
      const normalizedProgress = status === 'Selesai' ? 100 : progress;
      await saveTask(
        {
          id: editing?.id,
          category,
          title,
          description,
          division: divisionScope || division,
          assigneeUid,
          assigneeName,
          involved,
          priority,
          status,
          progress: normalizedProgress,
          startDate,
          dueDate,
          targetOutput,
          waketumNotes,
          followUp,
          evidence,
          evidenceUrl,
          programId,
          directiveId,
          meetingId: editing?.meetingId || '',
        },
        currentUser
      );
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan tugas.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteTask(confirmDelete, currentUser);
      setConfirmDelete(null);
    } finally {
      setBusy(false);
    }
  };

  const getProgramName = (progId: string) => {
    if (!progId) return '';
    return programs.find((p) => p.id === progId)?.title || '';
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">{pageTitle}</h1>
      </div>

      {/* Filter & Action Toolbar matching Screenshots 3, 5, 6 */}
      <div className="flex flex-wrap items-center gap-2.5">
        {caps.canWriteOperational && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah tugas</span>
          </button>
        )}

        <div className="relative min-w-[160px] flex-1 max-w-xs">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari..."
            className="w-full pl-9 pr-3 py-2 text-sm gtms-surface-alt border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#22c55e]"
          />
        </div>

        {!divisionScope && (
          <select
            value={filterDivision}
            onChange={(e) => setFilterDivision(e.target.value)}
            className="px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
          >
            <option value="ALL">Semua divisi</option>
            {divisionDropdownOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
        >
          <option value="ALL">Semua status</option>
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={filterPriority}
          onChange={(e) => setFilterPriority(e.target.value)}
          className="px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
        >
          <option value="ALL">Semua prioritas</option>
          {TASK_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          <span>Deadline</span>
          <input
            type="date"
            value={deadlineFrom}
            onChange={(e) => setDeadlineFrom(e.target.value)}
            className="px-2.5 py-2 text-xs gtms-surface-alt border rounded-lg font-mono-tabular"
            aria-label="Deadline mulai"
          />
          <span>-</span>
          <input
            type="date"
            value={deadlineTo}
            onChange={(e) => setDeadlineTo(e.target.value)}
            className="px-2.5 py-2 text-xs gtms-surface-alt border rounded-lg font-mono-tabular"
            aria-label="Deadline akhir"
          />
        </div>

        <button
          type="button"
          onClick={() => setViewMode((v) => (v === 'table' ? 'card' : 'table'))}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {viewMode === 'table' ? <Table2 className="w-3.5 h-3.5" /> : <LayoutGrid className="w-3.5 h-3.5" />}
          <span>Tampilan: {viewMode === 'table' ? 'tabel' : 'kartu'}</span>
        </button>
      </div>

      {/* 8 KPI Cards on Division pages (Screenshots 5 & 6) */}
      {divisionScope && (
        <section className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
          {kpiCards.map((card) => (
            <div
              key={card.label}
              className="gtms-surface border rounded-xl p-4 flex flex-col justify-between min-h-[96px]"
            >
              <div className="text-2xl font-bold font-mono-tabular text-[#22c55e]">{card.value}</div>
              <div className="text-xs text-[var(--text-secondary)] mt-2.5 leading-snug">{card.label}</div>
            </div>
          ))}
        </section>
      )}

      {/* Matrix Table or Card View */}
      {viewMode === 'table' ? (
        <section className="gtms-surface border rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1400px]">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold text-[#22c55e]">
                  <th className="py-3 px-3">No</th>
                  <th className="py-3 px-3 min-w-[140px]">Bidang</th>
                  <th className="py-3 px-3 min-w-[130px]">Program</th>
                  <th className="py-3 px-3 min-w-[200px]">Tugas</th>
                  <th className="py-3 px-3 min-w-[150px]">Uraian</th>
                  <th className="py-3 px-3 min-w-[130px]">Divisi</th>
                  <th className="py-3 px-3 min-w-[110px]">PIC</th>
                  <th className="py-3 px-3 min-w-[120px]">Terlibat</th>
                  <th className="py-3 px-3 whitespace-nowrap">Mulai</th>
                  <th className="py-3 px-3 whitespace-nowrap">Deadline</th>
                  <th className="py-3 px-3">Prioritas</th>
                  <th className="py-3 px-3 min-w-[140px]">Target/Output</th>
                  <th className="py-3 px-3 min-w-[110px]">Progres</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 min-w-[180px]">Catatan Waketum</th>
                  <th className="py-3 px-3 min-w-[150px]">Tindak lanjut</th>
                  <th className="py-3 px-3 min-w-[140px]">Bukti</th>
                  <th className="py-3 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={18} className="py-8 px-4 text-center text-[var(--text-muted)]">
                      Belum ada tugas.
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((task, idx) => {
                    const effStatus = getEffectiveTaskStatus(task, todayIso);
                    const canEditTask =
                      caps.canWriteOperational &&
                      (caps.canEditCompletedRecords || task.status !== 'Selesai');

                    return (
                      <tr key={task.id} className="hover:bg-white/[0.02] transition-colors align-top">
                        <td className="py-3 px-3 font-mono-tabular">{idx + 1}</td>
                        <td className="py-3 px-3 text-[var(--text-secondary)]">
                          {task.category || '—'}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-secondary)]">
                          {getProgramName(task.programId)}
                        </td>
                        <td className="py-3 px-3 font-semibold leading-snug">{task.title}</td>
                        <td className="py-3 px-3 text-[var(--text-secondary)]">
                          {task.description || ''}
                        </td>
                        <td className="py-3 px-3">{task.division}</td>
                        <td className="py-3 px-3">{task.assigneeName}</td>
                        <td className="py-3 px-3 text-[var(--text-secondary)]">{task.involved || ''}</td>
                        <td className="py-3 px-3 font-mono-tabular whitespace-nowrap">
                          {task.startDate || ''}
                        </td>
                        <td className="py-3 px-3 font-mono-tabular whitespace-nowrap">
                          {task.dueDate || ''}
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${priorityBadgeStyle(
                              task.priority
                            )}`}
                          >
                            {task.priority}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[var(--text-secondary)]">
                          {task.targetOutput || ''}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-mono-tabular mb-1">{task.progress}%</div>
                          <div className="h-1.5 w-20 rounded-full bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] overflow-hidden">
                            <div
                              className="h-full bg-[#22c55e] rounded-full"
                              style={{ width: `${task.progress}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusBadgeStyle(
                              effStatus
                            )}`}
                          >
                            {effStatus}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[var(--text-secondary)]">
                          {task.waketumNotes || ''}
                        </td>
                        <td className="py-3 px-3 text-[var(--text-secondary)]">
                          {task.followUp || ''}
                        </td>
                        <td className="py-3 px-3">
                          <div className="space-y-1">
                            {task.evidence && (
                              <div className="text-[var(--text-secondary)]">{task.evidence}</div>
                            )}
                            {task.evidenceUrl && (
                              <a
                                href={task.evidenceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[#60a5fa] hover:underline whitespace-nowrap"
                              >
                                <Paperclip className="w-3 h-3" />
                                <span>Buka dokumen Drive</span>
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canEditTask && (
                              <button
                                type="button"
                                onClick={() => openEdit(task)}
                                className="px-2.5 py-1 text-xs font-medium rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 cursor-pointer"
                              >
                                Ubah
                              </button>
                            )}
                            {caps.canWriteOperational && (
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(task)}
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-[#f87171] text-[#220707] hover:bg-[#ef4444] cursor-pointer"
                              >
                                Hapus
                              </button>
                            )}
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
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTasks.length === 0 ? (
            <div className="gtms-surface border rounded-xl p-8 text-center text-xs text-[var(--text-muted)] md:col-span-2 xl:col-span-3">
              Belum ada tugas yang cocok dengan filter.
            </div>
          ) : (
            filteredTasks.map((task) => {
              const effStatus = getEffectiveTaskStatus(task, todayIso);
              const canEditTask =
                caps.canWriteOperational &&
                (caps.canEditCompletedRecords || task.status !== 'Selesai');
              return (
                <article key={task.id} className="gtms-surface border rounded-xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs text-[var(--text-muted)]">
                      {task.category || 'Umum'} · {task.division}
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusBadgeStyle(
                        effStatus
                      )}`}
                    >
                      {effStatus}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold leading-snug">{task.title}</h3>
                  {task.description && (
                    <p className="text-xs text-[var(--text-secondary)]">{task.description}</p>
                  )}
                  <div className="text-xs text-[var(--text-muted)] space-y-1">
                    <div>
                      PIC: <span className="text-[var(--text-primary)]">{task.assigneeName}</span>
                      {task.involved ? ` · Terlibat: ${task.involved}` : ''}
                    </div>
                    <div className="font-mono-tabular">
                      Mulai: {task.startDate || '—'} · Deadline: {task.dueDate || '—'}
                    </div>
                    {task.waketumNotes && (
                      <div>Catatan Waketum: {task.waketumNotes}</div>
                    )}
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[var(--text-muted)]">Progres</span>
                      <span className="font-mono-tabular font-semibold">{task.progress}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] overflow-hidden">
                      <div
                        className="h-full bg-[#22c55e] rounded-full"
                        style={{ width: `${task.progress}%` }}
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
                    <div>
                      {task.evidenceUrl && (
                        <a
                          href={task.evidenceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#60a5fa] hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Dokumen Drive</span>
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {canEditTask && (
                        <button
                          type="button"
                          onClick={() => openEdit(task)}
                          className="px-3 py-1 text-xs font-medium rounded-lg border border-[#22c55e]/60 text-[#22c55e] cursor-pointer"
                        >
                          Ubah
                        </button>
                      )}
                      {caps.canWriteOperational && (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(task)}
                          className="px-3 py-1 text-xs font-semibold rounded-lg bg-[#f87171] text-[#220707] cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </section>
      )}

      {/* Modal Form */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl gtms-surface border rounded-xl p-6 shadow-2xl my-8">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-[#22c55e]">
                {editing ? 'Ubah Tugas Matriks' : 'Tambah Tugas Baru'}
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Bidang / Kategori Pekerjaan</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    {categoryOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Program Kerja Terkait</label>
                  <select
                    value={programId}
                    onChange={(e) => setProgramId(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    <option value="">(tanpa program)</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Judul Tugas</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={FIELD_LIMITS.title}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Uraian</label>
                <textarea
                  rows={2}
                  maxLength={FIELD_LIMITS.description}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Divisi</label>
                  <select
                    disabled={Boolean(divisionScope)}
                    value={divisionScope || division}
                    onChange={(e) => setDivision(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    {divisionDropdownOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">PIC</label>
                  {directory.length > 0 ? (
                    <select
                      value={assigneeUid}
                      onChange={(e) => handleAssigneeSelect(e.target.value)}
                      className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg mb-1"
                    >
                      <option value="">Ketik manual / Pilih pengurus</option>
                      {directory.map((u) => (
                        <option key={u.uid} value={u.uid}>
                          {u.displayName}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={FIELD_LIMITS.displayName}
                    value={assigneeName}
                    onChange={(e) => setAssigneeName(e.target.value)}
                    placeholder="Nama PIC"
                    className="w-full px-3 py-1.5 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Pihak Terlibat</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.involved}
                    value={involved}
                    onChange={(e) => setInvolved(e.target.value)}
                    placeholder="Contoh: Ust. Erwan, Tim SDM"
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Mulai</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Deadline</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Prioritas</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    {TASK_PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">Target / Output</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.targetOutput}
                    value={targetOutput}
                    onChange={(e) => setTargetOutput(e.target.value)}
                    placeholder="Contoh: SK Struktur Cabang"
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Catatan Waketum {!caps.canEditWaketumNotes && '(Hanya Waketum/Admin)'}
                  </label>
                  <textarea
                    rows={2}
                    disabled={!caps.canEditWaketumNotes}
                    maxLength={FIELD_LIMITS.waketumNotes}
                    value={waketumNotes}
                    onChange={(e) => setWaketumNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tindak lanjut</label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.followUp}
                    value={followUp}
                    onChange={(e) => setFollowUp(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Keterangan Bukti</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.evidence}
                    value={evidence}
                    onChange={(e) => setEvidence(e.target.value)}
                    placeholder="Nama dokumen / ringkasan bukti"
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tautan Dokumen Drive</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      maxLength={FIELD_LIMITS.driveWebViewLink}
                      value={evidenceUrl}
                      onChange={(e) => setEvidenceUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="flex-1 px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                    />
                    <input
                      ref={fileInputRef}
                      type="file"
                      onChange={handleUploadDriveEvidence}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={uploadingDrive}
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingDrive ? 'Mengunggah...' : 'Drive'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {directives.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold mb-1">Terkait Arahan Pimpinan (Opsional)</label>
                  <select
                    value={directiveId}
                    onChange={(e) => setDirectiveId(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    <option value="">Tidak terkait arahan</option>
                    {directives.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.referenceNo} — {d.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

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
                  {busy ? 'Menyimpan...' : 'Simpan Tugas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Hapus Tugas"
        description={`Yakin ingin menghapus tugas "${confirmDelete?.title}" secara permanen dari Firestore?`}
        confirmLabel="Hapus Tugas"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
