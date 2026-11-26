export const ORG_ID = 'albahjah-pusat' as const;
export const BOOTSTRAP_ADMIN_EMAIL = 'waketumtakosi@albahjah.or.id';
export const MAX_PENGURUS_PUSAT = 5;

export type UserRole =
  | 'Super Admin'
  | 'Wakil Ketua Umum'
  | 'Kepala Divisi'
  | 'Viewer';

export const USER_ROLES: UserRole[] = [
  'Super Admin',
  'Wakil Ketua Umum',
  'Kepala Divisi',
  'Viewer',
];

export const DIVISIONS = [
  'Wakil Ketua Umum',
  'SDM dan Kepejuangan',
  'Hukum dan Legal',
] as const;

export const DEFAULT_CATEGORIES = [
  'Perencanaan dan tata kelola organisasi',
  'Pengembangan SDM',
  'Kepejuangan dan kaderisasi',
  'Hukum dan legalitas',
  'Penataan struktur organisasi',
  'Koordinasi pusat dan cabang',
  'Penyusunan kebijakan dan SOP',
  'Monitoring dan evaluasi',
  'Rapat dan koordinasi pimpinan',
  'Tugas khusus dari pimpinan Yayasan',
] as const;

export type ThemePreference = 'dark' | 'light';

export type TaskPriority = 'Rendah' | 'Sedang' | 'Tinggi' | 'Sangat Tinggi' | 'Mendesak';
export type TaskStatus =
  | 'Belum Dimulai'
  | 'Sedang Berjalan'
  | 'Menunggu Persetujuan'
  | 'Menunggu Review'
  | 'Selesai'
  | 'Terlambat';

export const TASK_PRIORITIES: TaskPriority[] = [
  'Rendah',
  'Sedang',
  'Tinggi',
  'Sangat Tinggi',
  'Mendesak',
];

export const TASK_STATUSES: TaskStatus[] = [
  'Belum Dimulai',
  'Sedang Berjalan',
  'Menunggu Persetujuan',
  'Menunggu Review',
  'Selesai',
  'Terlambat',
];

export type ProgramStatus = 'Perencanaan' | 'Berjalan' | 'Evaluasi' | 'Selesai';
export type DirectiveUrgency = 'Normal' | 'Penting' | 'Segera';
export type DirectiveStatus =
  | 'Belum Dimulai'
  | 'Baru'
  | 'Ditindaklanjuti'
  | 'Dilaporkan'
  | 'Selesai';

export const DIRECTIVE_STATUSES: DirectiveStatus[] = [
  'Belum Dimulai',
  'Baru',
  'Ditindaklanjuti',
  'Dilaporkan',
  'Selesai',
];

export type MeetingType =
  | 'Rapat Pleno'
  | 'Rapat Harian'
  | 'Koordinasi Divisi'
  | 'Evaluasi Khusus';
export type MeetingStatus = 'Terjadwal' | 'Berlangsung' | 'Selesai' | 'Dibatalkan';
export type ReportType =
  | 'Laporan Bulanan'
  | 'Laporan Triwulan'
  | 'Laporan Kegiatan'
  | 'Laporan Khusus';
export type ReportStatus = 'Draft' | 'Diajukan' | 'Disetujui' | 'Perlu Revisi';
export type DocumentCategory =
  | 'SK & Legalitas'
  | 'SOP & Panduan'
  | 'Notulensi'
  | 'Laporan'
  | 'Backup JSON'
  | 'Lainnya';

export const FIELD_LIMITS = {
  id: 128,
  email: 128,
  displayName: 100,
  division: 80,
  category: 120,
  code: 32,
  referenceNo: 40,
  title: 240,
  programTitle: 160,
  description: 2000,
  content: 3000,
  summary: 3000,
  minutes: 5000,
  decisions: 3000,
  targetOutcome: 1000,
  targetOutput: 500,
  involved: 200,
  waketumNotes: 1000,
  followUp: 1000,
  evidence: 500,
  result: 1000,
  budgetNote: 500,
  followUpNotes: 2000,
  achievements: 2000,
  challenges: 2000,
  recommendations: 2000,
  period: 60,
  date: 20,
  time: 20,
  locationOrLink: 300,
  fileName: 200,
  mimeType: 120,
  driveFileId: 200,
  driveWebViewLink: 500,
  attendeesMax: 20,
  categoriesMax: 40,
  idPattern: /^[a-zA-Z0-9_-]+$/,
} as const;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  division: string;
  status: 'active' | 'inactive';
  themePreference?: ThemePreference;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserDirectoryEntry {
  uid: string;
  orgId: typeof ORG_ID;
  displayName: string;
  role: UserRole;
  division: string;
  status: 'active' | 'inactive';
  updatedAt?: unknown;
}

export interface AllowedEmail {
  email: string;
  displayName: string;
  role: UserRole;
  division: string;
  active: boolean;
  addedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrgSettings {
  id: string;
  orgId: typeof ORG_ID;
  categories: string[];
  updatedBy: string;
  updatedAt?: unknown;
}

export interface WorkProgram {
  id: string;
  orgId: typeof ORG_ID;
  code: string;
  title: string;
  description: string;
  division: string;
  picUid: string;
  picName: string;
  period: string;
  targetOutcome: string;
  budgetNote: string;
  progress: number;
  status: ProgramStatus;
  startDate: string;
  endDate: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeadershipDirective {
  id: string;
  orgId: typeof ORG_ID;
  referenceNo: string;
  date: string;
  title: string;
  content: string;
  sourceLeader: string;
  targetDivision: string;
  picUid: string;
  picName: string;
  urgency: DirectiveUrgency;
  status: DirectiveStatus;
  followUpNotes: string;
  result: string;
  documentUrl: string;
  convertedTaskId: string;
  dueDate: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TaskItem {
  id: string;
  orgId: typeof ORG_ID;
  category: string;
  title: string;
  description: string;
  division: string;
  assigneeUid: string;
  assigneeName: string;
  involved: string;
  priority: TaskPriority;
  status: TaskStatus;
  progress: number;
  startDate: string;
  dueDate: string;
  targetOutput: string;
  waketumNotes: string;
  followUp: string;
  evidence: string;
  evidenceUrl: string;
  programId: string;
  directiveId: string;
  meetingId: string;
  createdBy: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MeetingRecord {
  id: string;
  orgId: typeof ORG_ID;
  title: string;
  meetingType: MeetingType;
  date: string;
  time: string;
  locationOrLink: string;
  leaderName: string;
  attendees: string[];
  agenda: string;
  minutes: string;
  decisions: string;
  followUp: string;
  picName: string;
  followUpDate: string;
  documentUrl: string;
  convertedTaskId: string;
  status: MeetingStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GovernanceReport {
  id: string;
  orgId: typeof ORG_ID;
  title: string;
  reportType: ReportType;
  division: string;
  period: string;
  summary: string;
  achievements: string;
  challenges: string;
  recommendations: string;
  status: ReportStatus;
  authorUid: string;
  authorName: string;
  reviewedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentRecord {
  id: string;
  orgId: typeof ORG_ID;
  title: string;
  category: DocumentCategory;
  division: string;
  description: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  driveFileId: string;
  driveWebViewLink: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ActivityLog {
  id: string;
  orgId: typeof ORG_ID;
  actorUid: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityTitle: string;
  createdAt?: unknown;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export interface BackupPayload {
  app: 'Al-Bahjah GTMS';
  schemaVersion: '1.0' | '2.0';
  exportedAt: string;
  exportedBy: string;
  collections: {
    programs: WorkProgram[];
    directives: LeadershipDirective[];
    tasks: TaskItem[];
    meetings: MeetingRecord[];
    reports: GovernanceReport[];
    documents: DocumentRecord[];
    categories?: string[];
    allowed_emails?: AllowedEmail[];
  };
}

export type ActiveTab =
  | 'dashboard'
  | 'control-center'
  | 'tasks'
  | 'programs'
  | 'div-sdm'
  | 'div-hukum'
  | 'directives'
  | 'calendar'
  | 'meetings'
  | 'monitoring'
  | 'reports'
  | 'documents'
  | 'admin';

export interface RoleCapabilities {
  canManageUsers: boolean;
  canCreateProgramOrDirective: boolean;
  canDeleteProgramOrDirective: boolean;
  canEditCompletedRecords: boolean;
  canEditWaketumNotes: boolean;
  canWriteOperational: boolean;
  canApproveReport: boolean;
  canImportBackup: boolean;
  canExportBackup: boolean;
  canClearAllData: boolean;
}

export function getRoleCapabilities(role: UserRole): RoleCapabilities {
  switch (role) {
    case 'Super Admin':
      return {
        canManageUsers: true,
        canCreateProgramOrDirective: true,
        canDeleteProgramOrDirective: true,
        canEditCompletedRecords: true,
        canEditWaketumNotes: true,
        canWriteOperational: true,
        canApproveReport: true,
        canImportBackup: true,
        canExportBackup: true,
        canClearAllData: true,
      };
    case 'Wakil Ketua Umum':
      return {
        canManageUsers: false,
        canCreateProgramOrDirective: true,
        canDeleteProgramOrDirective: true,
        canEditCompletedRecords: true,
        canEditWaketumNotes: true,
        canWriteOperational: true,
        canApproveReport: true,
        canImportBackup: true,
        canExportBackup: true,
        canClearAllData: false,
      };
    case 'Kepala Divisi':
      return {
        canManageUsers: false,
        canCreateProgramOrDirective: false,
        canDeleteProgramOrDirective: false,
        canEditCompletedRecords: false,
        canEditWaketumNotes: false,
        canWriteOperational: true,
        canApproveReport: false,
        canImportBackup: false,
        canExportBackup: true,
        canClearAllData: false,
      };
    case 'Viewer':
    default:
      return {
        canManageUsers: false,
        canCreateProgramOrDirective: false,
        canDeleteProgramOrDirective: false,
        canEditCompletedRecords: false,
        canEditWaketumNotes: false,
        canWriteOperational: false,
        canApproveReport: false,
        canImportBackup: false,
        canExportBackup: true,
        canClearAllData: false,
      };
  }
}
