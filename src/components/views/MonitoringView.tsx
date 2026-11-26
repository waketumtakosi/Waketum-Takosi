import { formatTimestampId, getTodayIso, isTaskOverdue } from '../../lib/validation';
import { DIVISIONS, type ActivityLog, type TaskItem } from '../../types/gtms';

interface MonitoringViewProps {
  tasks: TaskItem[];
  logs: ActivityLog[];
}

export function MonitoringView({ tasks, logs }: MonitoringViewProps) {
  const todayIso = getTodayIso();

  const knownDivisions = Array.from(
    new Set<string>([...DIVISIONS, ...tasks.map((t) => t.division).filter(Boolean)])
  );

  const divisionRows = knownDivisions.map((division) => {
    const divTasks = tasks.filter((t) => t.division === division);
    const total = divTasks.length;
    const completed = divTasks.filter((t) => t.status === 'Selesai').length;
    const overdue = divTasks.filter((t) => isTaskOverdue(t, todayIso)).length;
    const avgProgress =
      total > 0
        ? Math.round(divTasks.reduce((sum, t) => sum + (Number(t.progress) || 0), 0) / total)
        : 0;
    return {
      division,
      total,
      target: total,
      completed,
      overdue,
      avgProgress,
    };
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Monitoring dan Evaluasi</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          Evaluasi capaian target per divisi dan jejak audit perubahan data pengurus pusat secara real-time.
        </p>
      </div>

      {/* Division Metrics Table */}
      <section className="gtms-surface border rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-xs font-semibold text-[#22c55e]">
                <th className="py-3.5 px-5">Divisi</th>
                <th className="py-3.5 px-4 text-right">Tugas</th>
                <th className="py-3.5 px-4 text-right">Target (selesai)</th>
                <th className="py-3.5 px-4 text-right">Realisasi</th>
                <th className="py-3.5 px-4 text-right">Terlambat</th>
                <th className="py-3.5 px-5 text-right">Progres</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
              {divisionRows.map((row) => (
                <tr key={row.division} className="hover:bg-white/[0.02] transition-colors">
                  <td className="py-3.5 px-5 font-medium">{row.division}</td>
                  <td className="py-3.5 px-4 text-right font-mono-tabular">{row.total}</td>
                  <td className="py-3.5 px-4 text-right font-mono-tabular">{row.target}</td>
                  <td className="py-3.5 px-4 text-right font-mono-tabular">{row.completed}</td>
                  <td
                    className={`py-3.5 px-4 text-right font-mono-tabular ${
                      row.overdue > 0 ? 'text-[#f87171] font-semibold' : ''
                    }`}
                  >
                    {row.overdue}
                  </td>
                  <td className="py-3.5 px-5 text-right font-mono-tabular font-semibold text-[#22c55e]">
                    {row.avgProgress}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit History */}
      <section className="gtms-surface border rounded-xl p-5">
        <h2 className="text-sm font-semibold text-[#22c55e] mb-4">Riwayat perubahan data</h2>
        {logs.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">Belum ada riwayat aktivitas tercatat.</p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {logs.slice(0, 25).map((log) => (
              <div
                key={log.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div className="min-w-0">
                  <span className="font-medium">
                    {log.action}: {log.entityTitle}
                  </span>
                  <span className="text-xs text-[var(--text-muted)] ml-2">
                    ({log.actorName} · {log.actorRole})
                  </span>
                </div>
                <div className="text-xs font-mono-tabular text-[var(--text-muted)] shrink-0">
                  {formatTimestampId(log.createdAt)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
