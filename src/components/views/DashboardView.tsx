import {
  getEffectiveTaskStatus,
  getTodayIso,
  isTaskApproachingDeadline,
  isTaskOverdue,
} from '../../lib/validation';
import {
  DIVISIONS,
  getRoleCapabilities,
  type ActiveTab,
  type TaskItem,
  type UserProfile,
} from '../../types/gtms';

interface DashboardViewProps {
  currentUser: UserProfile;
  tasks: TaskItem[];
  onNavigate: (tab: ActiveTab) => void;
  onSeedSample: () => Promise<void>;
  seeding: boolean;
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

export function DashboardView({
  currentUser,
  tasks,
  onNavigate,
  onSeedSample,
  seeding,
}: DashboardViewProps) {
  const caps = getRoleCapabilities(currentUser.role);
  const todayIso = getTodayIso();

  const totalTasks = tasks.length;
  const notStarted = tasks.filter((t) => t.status === 'Belum Dimulai' && !isTaskOverdue(t, todayIso)).length;
  const inProgress = tasks.filter((t) => t.status === 'Sedang Berjalan' && !isTaskOverdue(t, todayIso)).length;
  const waitingApproval = tasks.filter(
    (t) => t.status === 'Menunggu Persetujuan' || t.status === 'Menunggu Review'
  ).length;
  const completed = tasks.filter((t) => t.status === 'Selesai').length;
  const overdueTasks = tasks.filter((t) => isTaskOverdue(t, todayIso));
  const veryHighPriority = tasks.filter(
    (t) => t.priority === 'Sangat Tinggi' || t.priority === 'Mendesak'
  ).length;
  const avgCompletion =
    totalTasks > 0
      ? Math.round(tasks.reduce((acc, t) => acc + (Number(t.progress) || 0), 0) / totalTasks)
      : 0;

  const kpiCards = [
    { label: 'Total tugas', value: String(totalTasks) },
    { label: 'Belum dimulai', value: String(notStarted) },
    { label: 'Sedang berjalan', value: String(inProgress) },
    { label: 'Menunggu persetujuan', value: String(waitingApproval) },
    { label: 'Selesai', value: String(completed) },
    { label: 'Terlambat', value: String(overdueTasks.length) },
    { label: 'Prioritas sangat tinggi', value: String(veryHighPriority) },
    { label: 'Penyelesaian', value: `${avgCompletion}%` },
  ];

  // Division progress (ensure main 3 divisions always present)
  const divisionList = Array.from(
    new Set<string>([...DIVISIONS, ...tasks.map((t) => t.division).filter(Boolean)])
  );

  const divisionProgress = divisionList.map((divName) => {
    const items = tasks.filter((t) => t.division === divName);
    const avg =
      items.length > 0
        ? Math.round(items.reduce((sum, t) => sum + (Number(t.progress) || 0), 0) / items.length)
        : 0;
    return { name: divName, count: items.length, avg };
  });

  // Target vs realization per month (YYYY-MM)
  const monthBuckets = new Map<string, { total: number; done: number }>();
  for (const t of tasks) {
    const monthKey = t.dueDate && t.dueDate.length >= 7 ? t.dueDate.slice(0, 7) : 'Tanpa tanggal';
    const cur = monthBuckets.get(monthKey) || { total: 0, done: 0 };
    cur.total += 1;
    if (t.status === 'Selesai') cur.done += 1;
    monthBuckets.set(monthKey, cur);
  }
  const monthlyRows = Array.from(monthBuckets.entries()).sort((a, b) => a[0].localeCompare(b[0]));

  // Approaching deadline within 7 days
  const approachingTasks = tasks
    .filter((t) => isTaskApproachingDeadline(t, 7, todayIso))
    .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Dashboard Utama</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
            Sistem Matriks Tugas, Monitoring, dan Pengendalian Kinerja Tata Kelola Organisasi.
          </p>
        </div>

        {tasks.length === 0 && caps.canCreateProgramOrDirective && (
          <button
            type="button"
            onClick={onSeedSample}
            disabled={seeding}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#22c55e] text-[#052410] hover:bg-[#16a34a] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {seeding ? 'Memuat...' : 'Muat Data Awal Yayasan'}
          </button>
        )}
      </div>

      {/* 8 KPI Cards Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        {kpiCards.map((card) => (
          <div
            key={card.label}
            className="gtms-surface border rounded-xl p-4 flex flex-col justify-between min-h-[104px]"
          >
            <div className="text-2xl font-bold font-mono-tabular text-[#22c55e]">{card.value}</div>
            <div className="text-xs text-[var(--text-secondary)] mt-3 leading-snug">{card.label}</div>
          </div>
        ))}
      </section>

      {/* Middle 3-column analytics row */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Progres per divisi */}
        <div className="gtms-surface border rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#22c55e]">Progres per divisi</h2>
          <div className="space-y-3.5">
            {divisionProgress.map((div) => (
              <button
                key={div.name}
                type="button"
                onClick={() => {
                  if (div.name === 'SDM dan Kepejuangan') onNavigate('div-sdm');
                  else if (div.name === 'Hukum dan Legal') onNavigate('div-hukum');
                  else onNavigate('tasks');
                }}
                className="w-full text-left block hover:opacity-85 transition-opacity cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-medium truncate pr-2">{div.name}</span>
                  <span className="font-mono-tabular text-[var(--text-secondary)] shrink-0">
                    {div.avg}% ({div.count} tugas)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--bg-surface-alt)] overflow-hidden border border-[var(--border-subtle)]">
                  <div
                    className="h-full bg-[#22c55e] rounded-full transition-all"
                    style={{ width: `${div.avg}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Target vs realisasi per bulan */}
        <div className="gtms-surface border rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#22c55e]">Target vs realisasi per bulan</h2>
          {monthlyRows.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Belum ada data jadwal bulanan.</p>
          ) : (
            <div className="space-y-3.5">
              {monthlyRows.map(([month, info]) => {
                const pct = info.total > 0 ? Math.round((info.done / info.total) * 100) : 0;
                return (
                  <div key={month}>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-mono-tabular font-medium">{month}</span>
                      <span className="font-mono-tabular text-[var(--text-secondary)]">
                        {info.done}/{info.total} selesai
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--bg-surface-alt)] overflow-hidden border border-[var(--border-subtle)]">
                      <div
                        className="h-full bg-[#22c55e] rounded-full transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Mendekati tenggat (7 hari) */}
        <div className="gtms-surface border rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#22c55e]">Mendekati tenggat (7 hari)</h2>
          {approachingTasks.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Tidak ada tugas mendekati tenggat.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {approachingTasks.map((t) => {
                const effStatus = getEffectiveTaskStatus(t, todayIso);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="w-full text-left py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3 hover:opacity-85 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium leading-snug break-words">{t.title}</div>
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
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Bottom Overdue Panel */}
      <section className="gtms-surface border rounded-xl p-5 max-w-2xl">
        <h2 className="text-sm font-semibold text-[#22c55e] mb-3">Terlambat</h2>
        {overdueTasks.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">Tidak ada tugas terlambat saat ini.</p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {overdueTasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onNavigate('tasks')}
                className="w-full text-left py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 hover:opacity-85 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium leading-snug break-words">{t.title}</div>
                  <div className="text-xs text-[var(--text-muted)] mt-1">
                    {t.division} · {t.assigneeName}
                  </div>
                </div>
                <div className="shrink-0 text-right space-y-1">
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#fecaca] text-[#7f1d1d] whitespace-nowrap">
                    Terlambat
                  </span>
                  <div className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                    {t.dueDate || '—'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
