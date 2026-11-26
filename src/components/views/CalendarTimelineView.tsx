import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getEffectiveTaskStatus, getTodayIso, isTaskOverdue } from '../../lib/validation';
import { type ActiveTab, type MeetingRecord, type TaskItem } from '../../types/gtms';

interface CalendarTimelineViewProps {
  tasks: TaskItem[];
  meetings: MeetingRecord[];
  onNavigate: (tab: ActiveTab) => void;
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const WEEKDAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function CalendarTimelineView({ tasks, meetings, onNavigate }: CalendarTimelineViewProps) {
  const todayIso = getTodayIso();
  const initialDate = useMemo(() => {
    const firstDated = tasks.find((t) => t.dueDate)?.dueDate || todayIso;
    const [y, m] = firstDated.split('-').map(Number);
    return {
      year: Number.isFinite(y) && y > 2000 ? y : new Date().getFullYear(),
      month: Number.isFinite(m) && m >= 1 && m <= 12 ? m - 1 : new Date().getMonth(),
    };
  }, [tasks, todayIso]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  const deadlineList = useMemo(() => {
    return [...tasks]
      .filter((t) => t.dueDate && t.status !== 'Selesai')
      .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
  }, [tasks]);

  const ganttTasks = useMemo(() => {
    const dated = tasks.filter((t) => t.dueDate || t.startDate);
    return dated.slice(0, 12);
  }, [tasks]);

  // Compute day cells (null for leading padding)
  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#22c55e] tracking-tight">Kalender dan Timeline</h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Tampilan kalender tenggat tugas, jadwal rapat, daftar deadline, dan linimasa Gantt bulanan.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="w-9 h-9 rounded-lg gtms-surface border flex items-center justify-center text-[#22c55e] hover:opacity-85 cursor-pointer"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="text-sm font-semibold min-w-[140px] text-center">
            {MONTH_NAMES_ID[viewMonth]} {viewYear}
          </div>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="w-9 h-9 rounded-lg gtms-surface border flex items-center justify-center text-[#22c55e] hover:opacity-85 cursor-pointer"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Monthly Grid */}
      <section className="gtms-surface border rounded-xl overflow-hidden">
        <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] text-xs font-semibold text-[#22c55e]">
          {WEEKDAYS_ID.map((day) => (
            <div key={day} className="py-2.5 px-3 text-center">
              {day}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((dayNum, idx) => {
            if (!dayNum) {
              return (
                <div
                  key={`empty-${idx}`}
                  className="min-h-[86px] border-r border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/40"
                />
              );
            }
            const dateStr = `${monthPrefix}-${String(dayNum).padStart(2, '0')}`;
            const isToday = dateStr === todayIso;
            const dayTasks = tasks.filter((t) => t.dueDate === dateStr || t.startDate === dateStr);
            const dayMeetings = meetings.filter((m) => m.date === dateStr);

            return (
              <div
                key={dateStr}
                className={`min-h-[92px] p-1.5 border-r border-b border-[var(--border-subtle)] flex flex-col gap-1 ${
                  isToday ? 'ring-2 ring-inset ring-[#22c55e]' : ''
                }`}
              >
                <div className="text-xs font-mono-tabular text-[var(--text-secondary)] px-1">
                  {dayNum}
                </div>
                <div className="space-y-1 overflow-hidden">
                  {dayTasks.slice(0, 3).map((t) => {
                    const overdue = isTaskOverdue(t, todayIso);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onNavigate('tasks')}
                        title={`${t.title} (${t.dueDate})`}
                        className={`w-full text-left truncate px-1.5 py-0.5 rounded text-[11px] font-medium cursor-pointer ${
                          overdue
                            ? 'bg-[#fecaca] text-[#7f1d1d]'
                            : t.status === 'Selesai'
                              ? 'bg-[#14532d]/80 text-[#bbf7d0]'
                              : 'bg-[#115e2f] text-[#ecfdf5]'
                        }`}
                      >
                        {t.title}
                      </button>
                    );
                  })}
                  {dayMeetings.slice(0, 2).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onNavigate('meetings')}
                      title={`Rapat: ${m.title}`}
                      className="w-full text-left truncate px-1.5 py-0.5 rounded text-[11px] font-medium bg-[#1e3a8a]/80 text-[#dbeafe] cursor-pointer"
                    >
                      Rapat: {m.title}
                    </button>
                  ))}
                  {dayTasks.length + dayMeetings.length > 3 && (
                    <div className="text-[10px] text-[var(--text-muted)] px-1">
                      +{dayTasks.length + dayMeetings.length - 3} lainnya
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom 2-Column Row: Daftar deadline + Gantt sederhana */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="gtms-surface border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#22c55e] mb-3">Daftar deadline</h2>
          {deadlineList.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Belum ada deadline aktif.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {deadlineList.map((task) => {
                const effStatus = getEffectiveTaskStatus(task, todayIso);
                const overdue = effStatus === 'Terlambat';
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="w-full text-left py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 hover:opacity-85 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium leading-snug break-words">{task.title}</div>
                      <div className="text-xs text-[var(--text-muted)] mt-1">
                        {task.division} · {task.assigneeName}
                      </div>
                    </div>
                    <div className="shrink-0 text-right space-y-1">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                          overdue ? 'bg-[#fecaca] text-[#7f1d1d]' : 'bg-[#dbeafe] text-[#1e3a8a]'
                        }`}
                      >
                        {effStatus}
                      </span>
                      <div className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                        {task.dueDate}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="gtms-surface border rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#22c55e] mb-4">Gantt sederhana</h2>
          {ganttTasks.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">Belum ada jadwal tugas untuk ditampilkan.</p>
          ) : (
            <div className="space-y-4">
              {ganttTasks.map((task) => {
                const startDay =
                  task.startDate && task.startDate.startsWith(monthPrefix)
                    ? Number(task.startDate.slice(8, 10))
                    : 1;
                const endDay =
                  task.dueDate && task.dueDate.startsWith(monthPrefix)
                    ? Number(task.dueDate.slice(8, 10))
                    : task.dueDate && task.dueDate < `${monthPrefix}-01`
                      ? 2
                      : daysInMonth;

                const leftPct = Math.max(0, Math.min(92, ((startDay - 1) / daysInMonth) * 100));
                const widthPct = Math.max(4, Math.min(100 - leftPct, ((Math.max(1, endDay - startDay + 1)) / daysInMonth) * 100));
                const overdue = isTaskOverdue(task, todayIso);

                return (
                  <div key={task.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium">{task.title}</span>
                      <span className="font-mono-tabular text-[11px] text-[var(--text-muted)] shrink-0">
                        {task.startDate || '—'} → {task.dueDate || '—'}
                      </span>
                    </div>
                    <div className="h-3 rounded-full bg-[var(--bg-surface-alt)] border border-[var(--border-subtle)] relative overflow-hidden">
                      <div
                        className={`absolute top-0 bottom-0 rounded-full ${
                          overdue
                            ? 'bg-[#f87171]'
                            : task.status === 'Selesai'
                              ? 'bg-[#22c55e]'
                              : 'bg-[#4ade80]'
                        }`}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
