import { FIELD_LIMITS, ORG_ID, type TaskItem } from '../types/gtms';

export function sanitizeString(value: unknown, maxLength: number, fallback = ''): string {
  const raw = typeof value === 'string' ? value.trim() : fallback;
  return raw.slice(0, maxLength);
}

export function sanitizeRequiredString(
  value: unknown,
  minLength: number,
  maxLength: number,
  fallback: string
): string {
  const clean = sanitizeString(value, maxLength, fallback);
  if (clean.length < minLength) {
    return fallback.slice(0, maxLength);
  }
  return clean;
}

export function sanitizeId(value: unknown, prefix = 'rec'): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, FIELD_LIMITS.id);
  if (cleaned.length >= 1 && FIELD_LIMITS.idPattern.test(cleaned)) {
    return cleaned;
  }
  return generateSafeId(prefix);
}

export function generateSafeId(prefix = 'rec'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'rec';
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${cleanPrefix}_${ts}_${rand}`.slice(0, FIELD_LIMITS.id);
}

export function sanitizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase().slice(0, FIELD_LIMITS.email) : '';
}

export function isValidEmailFormat(email: string): boolean {
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email) && email.length <= FIELD_LIMITS.email;
}

export function clampProgress(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function sanitizeEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T
): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function sanitizeAttendees(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => sanitizeString(item, 100))
    .filter((item) => item.length > 0)
    .slice(0, FIELD_LIMITS.attendeesMax);
}

export function sanitizeCategories(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const clean = sanitizeString(item, FIELD_LIMITS.category);
    if (clean && !seen.has(clean.toLowerCase())) {
      seen.add(clean.toLowerCase());
      out.push(clean);
      if (out.length >= FIELD_LIMITS.categoriesMax) break;
    }
  }
  return out;
}

export function sanitizeUrl(value: unknown, maxLength: number): string {
  const raw = sanitizeString(value, maxLength);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, maxLength);
    }
    return '';
  } catch {
    return '';
  }
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isTaskOverdue(task: Pick<TaskItem, 'status' | 'dueDate'>, todayIso = getTodayIso()): boolean {
  if (task.status === 'Selesai') return false;
  if (task.status === 'Terlambat') return true;
  if (!task.dueDate) return false;
  return task.dueDate < todayIso;
}

export function isTaskApproachingDeadline(
  task: Pick<TaskItem, 'status' | 'dueDate'>,
  days = 7,
  todayIso = getTodayIso()
): boolean {
  if (task.status === 'Selesai' || !task.dueDate) return false;
  if (task.dueDate < todayIso) return false;
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  const dueMs = Date.parse(`${task.dueDate}T00:00:00Z`);
  if (Number.isNaN(todayMs) || Number.isNaN(dueMs)) return false;
  const diffDays = (dueMs - todayMs) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= days;
}

export function getEffectiveTaskStatus(task: Pick<TaskItem, 'status' | 'dueDate'>, todayIso = getTodayIso()): string {
  if (task.status === 'Selesai') return 'Selesai';
  if (isTaskOverdue(task, todayIso)) return 'Terlambat';
  return task.status;
}

export function formatTimestampId(value: unknown): string {
  if (!value) return '—';
  try {
    if (typeof value === 'object' && value !== null && 'toDate' in value) {
      const date = (value as { toDate: () => Date }).toDate();
      const dd = String(date.getDate()).padStart(2, '0');
      const mm = String(date.getMonth() + 1).padStart(2, '0');
      const yyyy = date.getFullYear();
      const hh = String(date.getHours()).padStart(2, '0');
      const mi = String(date.getMinutes()).padStart(2, '0');
      const ss = String(date.getSeconds()).padStart(2, '0');
      return `${dd}/${mm}/${yyyy}, ${hh}.${mi}.${ss}`;
    }
    if (typeof value === 'string') {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) {
        return date.toLocaleDateString('id-ID', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        });
      }
      return value;
    }
    return '—';
  } catch {
    return '—';
  }
}

export function normalizeOrgId(): typeof ORG_ID {
  return ORG_ID;
}
