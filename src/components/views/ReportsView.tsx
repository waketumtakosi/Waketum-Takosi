import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileDown, Plus, Printer, X } from 'lucide-react';
import { ConfirmModal } from '../ConfirmModal';
import { deleteReport, saveReport } from '../../lib/firestoreService';
import { getEffectiveTaskStatus, getTodayIso, isTaskOverdue } from '../../lib/validation';
import {
  DIVISIONS,
  FIELD_LIMITS,
  getRoleCapabilities,
  type GovernanceReport,
  type ReportStatus,
  type ReportType,
  type TaskItem,
  type UserProfile,
} from '../../types/gtms';

interface ReportsViewProps {
  currentUser: UserProfile;
  reports: GovernanceReport[];
  tasks: TaskItem[];
}

type PeriodMode = 'bulanan' | 'triwulan' | 'tahunan';

function getPeriodRange(mode: PeriodMode, tasks: TaskItem[], todayIso: string): { start: string; end: string } {
  const refDateStr = tasks.find((t) => t.dueDate)?.dueDate || todayIso;
  const refDate = new Date(`${refDateStr}T00:00:00`);
  const year = Number.isNaN(refDate.getTime()) ? new Date().getFullYear() : refDate.getFullYear();
  const month = Number.isNaN(refDate.getTime()) ? new Date().getMonth() : refDate.getMonth();

  if (mode === 'bulanan') {
    const lastDay = new Date(year, month + 1, 0).getDate();
    const mm = String(month + 1).padStart(2, '0');
    return {
      start: `${year}-${mm}-01`,
      end: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
    };
  }
  if (mode === 'triwulan') {
    const qStartMonth = Math.floor(month / 3) * 3;
    const qEndMonth = qStartMonth + 2;
    const lastDay = new Date(year, qEndMonth + 1, 0).getDate();
    return {
      start: `${year}-${String(qStartMonth + 1).padStart(2, '0')}-01`,
      end: `${year}-${String(qEndMonth + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
    };
  }
  return {
    start: `${year}-01-01`,
    end: `${year}-12-31`,
  };
}

function statusPillClass(status: string): string {
  if (status === 'Terlambat') return 'bg-[#fecaca] text-[#7f1d1d]';
  if (status === 'Selesai') return 'bg-[#dcfce7] text-[#14532d]';
  if (status === 'Sedang Berjalan') return 'bg-[#dbeafe] text-[#1e3a8a]';
  if (status === 'Menunggu Persetujuan' || status === 'Menunggu Review') {
    return 'bg-[#fef3c7] text-[#78350f]';
  }
  return 'bg-[#f1f5f9] text-[#1e293b]';
}

export function ReportsView({ currentUser, reports, tasks }: ReportsViewProps) {
  const caps = getRoleCapabilities(currentUser.role);
  const todayIso = getTodayIso();
  const [periodMode, setPeriodMode] = useState<PeriodMode>('bulanan');

  // Formal Firestore Reports modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<GovernanceReport | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<GovernanceReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [reportType, setReportType] = useState<ReportType>('Laporan Bulanan');
  const [division, setDivision] = useState<string>(DIVISIONS[0]);
  const [period, setPeriod] = useState('November 2026');
  const [summary, setSummary] = useState('');
  const [achievements, setAchievements] = useState('');
  const [challenges, setChallenges] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [status, setStatus] = useState<ReportStatus>('Draft');

  const range = useMemo(() => getPeriodRange(periodMode, tasks, todayIso), [periodMode, tasks, todayIso]);

  const periodTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (!t.dueDate) return true;
      return t.dueDate >= range.start && t.dueDate <= range.end;
    });
  }, [tasks, range]);

  const targetCount = periodTasks.length;
  const completedCount = periodTasks.filter((t) => t.status === 'Selesai').length;
  const achievementPct = targetCount > 0 ? Math.round((completedCount / targetCount) * 100) : 0;
  const overdueTasks = periodTasks.filter((t) => isTaskOverdue(t, todayIso));
  const incompleteTasks = periodTasks.filter((t) => t.status !== 'Selesai');
  const followUpIssues = incompleteTasks.filter((t) => Boolean(t.followUp?.trim() || t.waketumNotes?.trim()));
  const decisionsNeeded = incompleteTasks.filter(
    (t) => t.status === 'Menunggu Persetujuan' || t.status === 'Menunggu Review'
  );
  const nextPriorities = incompleteTasks
    .filter((t) => !isTaskOverdue(t, todayIso))
    .slice(0, 5);

  const handleDownloadCsv = () => {
    const headers = [
      'No',
      'Bidang',
      'Tugas',
      'Divisi',
      'PIC',
      'Deadline',
      'Prioritas',
      'Progres (%)',
      'Status',
      'Tindak Lanjut',
      'Catatan Waketum',
    ];
    const escapeCsv = (val: string | number) => `"${String(val).replace(/"/g, '""')}"`;
    const rows = periodTasks.map((t, idx) => [
      idx + 1,
      t.category || '',
      t.title,
      t.division,
      t.assigneeName,
      t.dueDate || '',
      t.priority,
      t.progress,
      getEffectiveTaskStatus(t, todayIso),
      t.followUp || '',
      t.waketumNotes || '',
    ]);
    const csv = '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan-Kinerja-Al-Bahjah-${periodMode}-${range.start}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadWord = () => {
    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
      <head><meta charset="utf-8"><title>Laporan Kinerja Al-Bahjah GTMS</title></head>
      <body style="font-family: Arial, sans-serif; color: #111827;">
        <h2>Laporan Kinerja Tata Kelola Yayasan Al-Bahjah (${periodMode.toUpperCase()})</h2>
        <p><strong>Periode:</strong> ${range.start} s.d. ${range.end}</p>
        <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse; width:100%; margin-bottom:16px;">
          <tr><th>Target Pekerjaan</th><th>Realisasi (Selesai)</th><th>Pencapaian</th><th>Terlambat</th></tr>
          <tr><td align="center">${targetCount}</td><td align="center">${completedCount}</td><td align="center">${achievementPct}%</td><td align="center">${overdueTasks.length}</td></tr>
        </table>
        <h3>Belum Selesai (${incompleteTasks.length})</h3>
        <ul>${
          incompleteTasks.length === 0
            ? '<li>Tidak ada</li>'
            : incompleteTasks
                .map(
                  (t) =>
                    `<li><strong>${t.title}</strong> (${t.division} - ${t.assigneeName}) | Status: ${getEffectiveTaskStatus(
                      t,
                      todayIso
                    )} | Deadline: ${t.dueDate || '-'}</li>`
                )
                .join('')
        }</ul>
        <h3>Kendala / Tindak Lanjut</h3>
        <ul>${
          followUpIssues.length === 0
            ? '<li>-</li>'
            : followUpIssues.map((t) => `<li>${t.title}: ${t.followUp || t.waketumNotes}</li>`).join('')
        }</ul>
      </body></html>`;
    const blob = new Blob([html], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan-Kinerja-Al-Bahjah-${periodMode}-${range.start}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setReportType('Laporan Bulanan');
    setDivision(DIVISIONS[0]);
    setPeriod('November 2026');
    setSummary('');
    setAchievements('');
    setChallenges('');
    setRecommendations('');
    setStatus('Draft');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (rep: GovernanceReport) => {
    setEditing(rep);
    setTitle(rep.title);
    setReportType(rep.reportType);
    setDivision(rep.division);
    setPeriod(rep.period);
    setSummary(rep.summary);
    setAchievements(rep.achievements);
    setChallenges(rep.challenges);
    setRecommendations(rep.recommendations);
    setStatus(rep.status);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await saveReport(
        {
          id: editing?.id,
          title,
          reportType,
          division,
          period,
          summary,
          achievements,
          challenges,
          recommendations,
          status,
          reviewedBy: status === 'Disetujui' ? currentUser.displayName : editing?.reviewedBy || '',
        },
        currentUser
      );
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan laporan.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      await deleteReport(confirmDelete, currentUser);
      setConfirmDelete(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Laporan Kinerja</h1>
      </div>

      {/* Top Action Bar matching Screenshot 11 */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={periodMode}
            onChange={(e) => setPeriodMode(e.target.value as PeriodMode)}
            className="px-3.5 py-2 text-sm gtms-surface-alt border rounded-lg"
          >
            <option value="bulanan">bulanan</option>
            <option value="triwulan">triwulan</option>
            <option value="tahunan">tahunan</option>
          </select>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>Unduh Excel (CSV)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadWord}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Unduh Word</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-[#22c55e]/60 text-[#22c55e] hover:bg-[#22c55e]/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak / PDF</span>
          </button>
        </div>

        {caps.canWriteOperational && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg gtms-surface border hover:opacity-85 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#22c55e]" />
            <span>Catat Laporan Divisi</span>
          </button>
        )}
      </div>

      {/* Executive Performance Report Card matching Screenshot 11 */}
      <section className="gtms-surface border rounded-xl p-6 space-y-6">
        <div>
          <h2 className="text-sm font-semibold text-[#22c55e] font-mono-tabular">
            Periode {range.start} s.d. {range.end}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 mt-4">
            <div>
              <div className="text-2xl font-bold font-mono-tabular text-[#22c55e]">{targetCount}</div>
              <div className="text-xs text-[var(--text-secondary)] mt-1">Target pekerjaan</div>
            </div>
            <div>
              <div className="text-2xl font-bold font-mono-tabular text-[#22c55e]">{completedCount}</div>
              <div className="text-xs text-[var(--text-secondary)] mt-1">Realisasi (selesai)</div>
            </div>
            <div>
              <div className="text-2xl font-bold font-mono-tabular text-[#22c55e]">{achievementPct}%</div>
              <div className="text-xs text-[var(--text-secondary)] mt-1">Pencapaian</div>
            </div>
            <div>
              <div className="text-2xl font-bold font-mono-tabular text-[#22c55e]">{overdueTasks.length}</div>
              <div className="text-xs text-[var(--text-secondary)] mt-1">Terlambat</div>
            </div>
          </div>
        </div>

        {/* Belum selesai */}
        <div>
          <h3 className="text-sm font-semibold mb-2">Belum selesai</h3>
          {incompleteTasks.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">-</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {incompleteTasks.map((t) => {
                const effStatus = getEffectiveTaskStatus(t, todayIso);
                return (
                  <div key={t.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium leading-snug">{t.title}</div>
                      <div className="text-xs text-[var(--text-muted)] mt-1">
                        {t.division} · {t.assigneeName}
                      </div>
                    </div>
                    <div className="shrink-0 text-right space-y-1">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusPillClass(
                          effStatus
                        )}`}
                      >
                        {effStatus}
                      </span>
                      <div className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                        {t.dueDate || '—'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Kendala / tindak lanjut */}
        <div>
          <h3 className="text-sm font-semibold mb-2">Kendala / tindak lanjut</h3>
          {followUpIssues.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">-</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
              {followUpIssues.map((t) => (
                <li key={t.id}>
                  <span className="font-semibold text-[var(--text-primary)]">{t.title}:</span>{' '}
                  {t.followUp || t.waketumNotes}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Keputusan yang dibutuhkan */}
        <div>
          <h3 className="text-sm font-semibold mb-2">Keputusan yang dibutuhkan</h3>
          {decisionsNeeded.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">-</p>
          ) : (
            <ul className="space-y-1.5 text-xs text-[var(--text-secondary)]">
              {decisionsNeeded.map((t) => (
                <li key={t.id}>
                  <span className="font-semibold text-[var(--text-primary)]">{t.title}</span> ({t.division} ·{' '}
                  {t.assigneeName})
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Prioritas tindak lanjut berikutnya */}
        <div>
          <h3 className="text-sm font-semibold mb-2">Prioritas tindak lanjut berikutnya</h3>
          {nextPriorities.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">-</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {nextPriorities.map((t) => {
                const effStatus = getEffectiveTaskStatus(t, todayIso);
                return (
                  <div key={t.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="text-sm font-medium leading-snug">{t.title}</div>
                      <div className="text-xs text-[var(--text-muted)] mt-1">
                        {t.division} · {t.assigneeName}
                      </div>
                    </div>
                    <div className="shrink-0 text-right space-y-1">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusPillClass(
                          effStatus
                        )}`}
                      >
                        {effStatus}
                      </span>
                      <div className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                        {t.dueDate || '—'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Formal Division Reports stored in Firestore */}
      {reports.length > 0 && (
        <section className="gtms-surface border rounded-xl p-6 space-y-4 no-print">
          <h2 className="text-sm font-semibold text-[#22c55e]">Arsip Laporan Resmi Divisi (Firestore)</h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            {reports.map((rep) => {
              const canEdit =
                caps.canApproveReport || (caps.canWriteOperational && rep.status !== 'Disetujui');
              return (
                <div key={rep.id} className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="text-xs text-[var(--text-muted)]">
                      {rep.reportType} · {rep.division} · {rep.period} · {rep.status}
                    </div>
                    <div className="text-sm font-semibold">{rep.title}</div>
                    <p className="text-xs text-[var(--text-secondary)]">{rep.summary}</p>
                    <div className="text-xs text-[var(--text-muted)]">
                      Penyusun: {rep.authorName}
                      {rep.reviewedBy ? ` · Disetujui: ${rep.reviewedBy}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {caps.canApproveReport && rep.status !== 'Disetujui' && (
                      <button
                        type="button"
                        onClick={() =>
                          saveReport(
                            {
                              ...rep,
                              status: 'Disetujui',
                              reviewedBy: currentUser.displayName,
                            },
                            currentUser
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-lg bg-[#22c55e] text-[#052410] cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Setujui</span>
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEdit(rep)}
                        className="px-3 py-1 text-xs font-medium rounded-lg border border-[#22c55e]/60 text-[#22c55e] cursor-pointer"
                      >
                        Ubah
                      </button>
                    )}
                    {caps.canDeleteProgramOrDirective && (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(rep)}
                        className="px-3 py-1 text-xs font-semibold rounded-lg bg-[#f87171] text-[#220707] cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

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
                {editing ? 'Ubah Laporan Divisi' : 'Catat Laporan Divisi'}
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
              <div>
                <label className="block text-xs font-semibold mb-1">Judul Laporan</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={FIELD_LIMITS.programTitle}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Jenis</label>
                  <select
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value as ReportType)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    <option value="Laporan Bulanan">Laporan Bulanan</option>
                    <option value="Laporan Triwulan">Laporan Triwulan</option>
                    <option value="Laporan Kegiatan">Laporan Kegiatan</option>
                    <option value="Laporan Khusus">Laporan Khusus</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Divisi</label>
                  <select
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
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Ringkasan Kinerja</label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  maxLength={FIELD_LIMITS.summary}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Capaian</label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.achievements}
                    value={achievements}
                    onChange={(e) => setAchievements(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Kendala</label>
                  <textarea
                    rows={2}
                    maxLength={FIELD_LIMITS.challenges}
                    value={challenges}
                    onChange={(e) => setChallenges(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Rekomendasi</label>
                  <input
                    type="text"
                    maxLength={FIELD_LIMITS.recommendations}
                    value={recommendations}
                    onChange={(e) => setRecommendations(e.target.value)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ReportStatus)}
                    className="w-full px-3 py-2 text-sm gtms-surface-alt border rounded-lg"
                  >
                    <option value="Draft">Draft</option>
                    <option value="Diajukan">Diajukan</option>
                    {caps.canApproveReport && <option value="Disetujui">Disetujui</option>}
                    <option value="Perlu Revisi">Perlu Revisi</option>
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
                  {busy ? 'Menyimpan...' : 'Simpan Laporan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Hapus Laporan"
        description={`Yakin ingin menghapus laporan "${confirmDelete?.title}" dari Firestore?`}
        confirmLabel="Hapus Laporan"
        destructive
        busy={busy}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
