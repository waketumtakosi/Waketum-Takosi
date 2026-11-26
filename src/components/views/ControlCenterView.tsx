import {
  getEffectiveTaskStatus,
  getTodayIso,
  isTaskApproachingDeadline,
  isTaskOverdue,
} from '../../lib/validation';
import { type ActiveTab, type TaskItem, type TaskPriority } from '../../types/gtms';

interface ControlCenterViewProps {
  tasks: TaskItem[];
  onNavigate: (tab: ActiveTab) => void;
}

const PRIORITY_RANK: Record<TaskPriority, number> = {
  Mendesak: 5,
  'Sangat Tinggi': 4,
  Tinggi: 3,
  Sedang: 2,
  Rendah: 1,
};

function statusBadgeStyle(status: string): string {
  if (status === 'Terlambat') {
    return 'bg-[#fecaca] text-[#7f1d1d]';
  }
  if (status === 'Selesai') {
    return 'bg-[#dcfce7] text-[#14532d]';
  }
  if (status === 'Sedang Berjalan') {
    return 'bg-[#dbeafe] text-[#1e3a8a]';
  }
  if (status === 'Menunggu Persetujuan' || status === 'Menunggu Review') {
    return 'bg-[#fef3c7] text-[#78350f]';
  }
  return 'bg-[#f1f5f9] text-[#1e293b]';
}

export function ControlCenterView({ tasks, onNavigate }: ControlCenterViewProps) {
  const todayIso = getTodayIso();
  const activeTasks = tasks.filter((t) => t.status !== 'Selesai');

  const top5Priority = [...activeTasks]
    .sort((a, b) => {
      const rankDiff = (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0);
      if (rankDiff !== 0) return rankDiff;
      const aOverdue = isTaskOverdue(a, todayIso) ? 1 : 0;
      const bOverdue = isTaskOverdue(b, todayIso) ? 1 : 0;
      if (bOverdue !== aOverdue) return bOverdue - aOverdue;
      return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
    })
    .slice(0, 5);

  const dueToday = activeTasks.filter((t) => t.dueDate === todayIso);
  const approaching = activeTasks.filter(
    (t) => t.dueDate !== todayIso && isTaskApproachingDeadline(t, 7, todayIso)
  );
  const overdue = activeTasks.filter((t) => isTaskOverdue(t, todayIso));
  const waitingApproval = activeTasks.filter(
    (t) => t.status === 'Menunggu Persetujuan' || t.status === 'Menunggu Review'
  );
  const waketumIntervention = activeTasks.filter(
    (t) =>
      isTaskOverdue(t, todayIso) ||
      t.priority === 'Sangat Tinggi' ||
      t.priority === 'Mendesak' ||
      Boolean(t.waketumNotes?.trim())
  );

  const panels: Array<{ title: string; items: TaskItem[] }> = [
    { title: '5 pekerjaan paling prioritas', items: top5Priority },
    { title: 'Harus selesai hari ini', items: dueToday },
    { title: 'Mendekati deadline', items: approaching },
    { title: 'Terlambat', items: overdue },
    { title: 'Menunggu keputusan pimpinan', items: waitingApproval },
    { title: 'Perlu intervensi Waketum', items: waketumIntervention },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Executive Control Center</h1>
        <p className="text-xs text-[var(--text-secondary)] mt-1">
          Pemantauan cepat tugas prioritas, tenggat hari ini, keterlambatan, dan keputusan Wakil Ketua Umum.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {panels.map((panel) => (
          <section key={panel.title} className="gtms-surface border rounded-xl p-5 flex flex-col min-h-[260px]">
            <h2 className="text-sm font-semibold text-[#22c55e] mb-3 pb-2 border-b border-[var(--border-subtle)]">
              {panel.title}
            </h2>
            {panel.items.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">Tidak ada.</p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {panel.items.map((task) => {
                  const effStatus = getEffectiveTaskStatus(task, todayIso);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => onNavigate('tasks')}
                      className="w-full text-left py-3 first:pt-1 last:pb-0 flex items-start justify-between gap-3 hover:opacity-85 transition-opacity cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium leading-snug break-words">
                          {task.title}
                        </div>
                        <div className="text-xs text-[var(--text-muted)] mt-1">
                          {task.division} · {task.assigneeName}
                        </div>
                      </div>
                      <div className="shrink-0 text-right space-y-1">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusBadgeStyle(
                            effStatus
                          )}`}
                        >
                          {effStatus}
                        </span>
                        <div className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                          {task.dueDate || '—'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}
