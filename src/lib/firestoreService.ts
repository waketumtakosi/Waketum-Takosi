import { type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_CATEGORIES,
  DIRECTIVE_STATUSES,
  DIVISIONS,
  FIELD_LIMITS,
  MAX_PENGURUS_PUSAT,
  ORG_ID,
  TASK_PRIORITIES,
  TASK_STATUSES,
  USER_ROLES,
  type ActivityLog,
  type AllowedEmail,
  type BackupPayload,
  type DirectiveStatus,
  type DirectiveUrgency,
  type DocumentCategory,
  type DocumentRecord,
  type GovernanceReport,
  type LeadershipDirective,
  type MeetingRecord,
  type MeetingStatus,
  type MeetingType,
  type OrgSettings,
  type ProgramStatus,
  type ReportStatus,
  type ReportType,
  type TaskItem,
  type TaskPriority,
  type TaskStatus,
  type ThemePreference,
  type UserDirectoryEntry,
  type UserProfile,
  type UserRole,
  type WorkProgram,
} from '../types/gtms';
import {
  clampProgress,
  generateSafeId,
  getTodayIso,
  isValidEmailFormat,
  sanitizeAttendees,
  sanitizeCategories,
  sanitizeEmail,
  sanitizeEnum,
  sanitizeId,
  sanitizeRequiredString,
  sanitizeString,
  sanitizeUrl,
} from './validation';

function sortByTimestampDesc<T extends { updatedAt?: unknown; createdAt?: unknown }>(items: T[]): T[] {
  const getMillis = (val: unknown): number => {
    if (!val) return 0;
    if (typeof val === 'object' && val !== null && 'toMillis' in val) {
      return (val as { toMillis: () => number }).toMillis();
    }
    if (typeof val === 'string') {
      const parsed = Date.parse(val);
      return Number.isNaN(parsed) ? 0 : parsed;
    }
    return 0;
  };
  return [...items].sort((a, b) => {
    const diff = getMillis(b.updatedAt || b.createdAt) - getMillis(a.updatedAt || a.createdAt);
    return diff;
  });
}

async function logActivity(
  actor: UserProfile,
  action: string,
  entityType: string,
  entityTitle: string
): Promise<void> {
  if (actor.role === 'Viewer') return;
  const logId = generateSafeId('log');
  const path = `activity_logs/${logId}`;
  try {
    await setDoc(doc(db, 'activity_logs', logId), {
      id: logId,
      orgId: ORG_ID,
      actorUid: actor.uid,
      actorName: sanitizeRequiredString(actor.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus'),
      actorRole: actor.role,
      action: sanitizeRequiredString(action, 2, 80, 'Memperbarui'),
      entityType: sanitizeRequiredString(entityType, 2, 40, 'Data'),
      entityTitle: sanitizeRequiredString(entityTitle, 1, 200, 'Item'),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function resolveOrProvisionUserProfile(authUser: User): Promise<{
  profile: UserProfile | null;
  reason?: 'not_allowed' | 'inactive' | 'unverified';
}> {
  if (!authUser.emailVerified) {
    return { profile: null, reason: 'unverified' };
  }

  const email = sanitizeEmail(authUser.email);
  const uid = sanitizeId(authUser.uid, 'usr');
  const userPath = `users/${uid}`;

  try {
    const existingSnap = await getDoc(doc(db, 'users', uid));
    if (existingSnap.exists()) {
      const data = existingSnap.data() as UserProfile;
      if (data.status !== 'active') {
        return { profile: null, reason: 'inactive' };
      }
      if (email === BOOTSTRAP_ADMIN_EMAIL) {
        const allowSnap = await getDoc(doc(db, 'allowed_emails', email));
        if (!allowSnap.exists()) {
          await setDoc(doc(db, 'allowed_emails', email), {
            email,
            displayName: data.displayName,
            role: 'Super Admin',
            division: data.division || DIVISIONS[0],
            active: true,
            addedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      return {
        profile: {
          ...data,
          themePreference: data.themePreference === 'light' ? 'light' : 'dark',
        },
      };
    }

    const isBootstrap = email === BOOTSTRAP_ADMIN_EMAIL;
    let role: UserRole = 'Super Admin';
    let division: string = DIVISIONS[0];
    let displayName = sanitizeRequiredString(
      authUser.displayName || email.split('@')[0],
      2,
      FIELD_LIMITS.displayName,
      'Pengurus Pusat'
    );

    if (!isBootstrap) {
      const allowSnap = await getDoc(doc(db, 'allowed_emails', email));
      if (!allowSnap.exists()) {
        return { profile: null, reason: 'not_allowed' };
      }
      const allowData = allowSnap.data() as AllowedEmail;
      if (!allowData.active) {
        return { profile: null, reason: 'inactive' };
      }
      role = sanitizeEnum(allowData.role, USER_ROLES, 'Viewer');
      division = sanitizeRequiredString(allowData.division, 2, FIELD_LIMITS.division, DIVISIONS[0]);
      displayName = sanitizeRequiredString(
        authUser.displayName || allowData.displayName || email.split('@')[0],
        2,
        FIELD_LIMITS.displayName,
        'Pengurus Pusat'
      );
    }

    const batch = writeBatch(db);
    const now = serverTimestamp();

    const newProfile: UserProfile = {
      uid,
      email,
      displayName,
      role,
      division,
      status: 'active',
      themePreference: 'dark',
      createdAt: now,
      updatedAt: now,
    };

    const directoryEntry: UserDirectoryEntry = {
      uid,
      orgId: ORG_ID,
      displayName,
      role,
      division,
      status: 'active',
      updatedAt: now,
    };

    batch.set(doc(db, 'users', uid), newProfile);
    batch.set(doc(db, 'user_directory', uid), directoryEntry);

    if (isBootstrap) {
      batch.set(doc(db, 'allowed_emails', email), {
        email,
        displayName,
        role: 'Super Admin',
        division,
        active: true,
        addedBy: uid,
        createdAt: now,
        updatedAt: now,
      });
    }

    await batch.commit();
    const createdSnap = await getDoc(doc(db, 'users', uid));
    return { profile: createdSnap.data() as UserProfile };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function updateUserThemePreference(
  uid: string,
  themePreference: ThemePreference
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      themePreference: themePreference === 'light' ? 'light' : 'dark',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeOrgCollection<T extends { updatedAt?: unknown; createdAt?: unknown }>(
  collectionName: string,
  onData: (items: T[]) => void
): Unsubscribe {
  const q = query(collection(db, collectionName), where('orgId', '==', ORG_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as T);
      onData(sortByTimestampDesc(items));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, collectionName);
    }
  );
}

export function subscribeOrgSettings(onData: (categories: string[]) => void): Unsubscribe {
  const q = query(collection(db, 'org_settings'), where('orgId', '==', ORG_ID));
  return onSnapshot(
    q,
    (snapshot) => {
      const defaultDoc = snapshot.docs.find((d) => d.id === 'default')?.data() as
        | OrgSettings
        | undefined;
      if (defaultDoc && Array.isArray(defaultDoc.categories) && defaultDoc.categories.length > 0) {
        onData(defaultDoc.categories);
      } else {
        onData([...DEFAULT_CATEGORIES]);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'org_settings');
    }
  );
}

export async function saveOrgCategories(categories: string[], actor: UserProfile): Promise<void> {
  const path = 'org_settings/default';
  const cleanCategories = sanitizeCategories(categories);
  try {
    const ref = doc(db, 'org_settings', 'default');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        categories: cleanCategories,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        id: 'default',
        orgId: ORG_ID,
        categories: cleanCategories,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
    }
    await logActivity(
      actor,
      'Memperbarui kategori pekerjaan',
      'Pengaturan',
      `${cleanCategories.length} kategori aktif`
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeAllAllowedEmails(onData: (items: AllowedEmail[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'allowed_emails'),
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as AllowedEmail);
      onData(sortByTimestampDesc(items));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'allowed_emails');
    }
  );
}

export function subscribeAllUserProfiles(onData: (items: UserProfile[]) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'users'),
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as UserProfile);
      onData(sortByTimestampDesc(items));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, 'users');
    }
  );
}

// -----------------------------------------------------------------------------
// Pengurus Pusat User & Allowlist Management (Super Admin)
// -----------------------------------------------------------------------------
export async function saveAllowedEmail(
  input: {
    email: string;
    displayName: string;
    role: UserRole;
    division: string;
    active: boolean;
  },
  actor: UserProfile,
  currentAllowedCount: number,
  isExisting: boolean
): Promise<void> {
  const email = sanitizeEmail(input.email);
  if (!isValidEmailFormat(email)) {
    throw new Error('Format email tidak valid.');
  }
  if (!isExisting && currentAllowedCount >= MAX_PENGURUS_PUSAT) {
    throw new Error(`Batas maksimal ${MAX_PENGURUS_PUSAT} akun Pengurus Pusat telah tercapai.`);
  }
  if (email === BOOTSTRAP_ADMIN_EMAIL && (input.role !== 'Super Admin' || !input.active)) {
    throw new Error('Akun Super Admin utama tidak dapat diturunkan atau dinonaktifkan.');
  }

  const path = `allowed_emails/${email}`;
  try {
    const ref = doc(db, 'allowed_emails', email);
    const snap = await getDoc(ref);
    const displayName = sanitizeRequiredString(input.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus');
    const role = sanitizeEnum(input.role, USER_ROLES, 'Viewer');
    const division = sanitizeRequiredString(input.division, 2, FIELD_LIMITS.division, DIVISIONS[0]);

    if (snap.exists()) {
      await updateDoc(ref, {
        displayName,
        role,
        division,
        active: Boolean(input.active),
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Memperbarui akses pengurus', 'Pengurus', `${displayName} (${role})`);
    } else {
      await setDoc(ref, {
        email,
        displayName,
        role,
        division,
        active: Boolean(input.active),
        addedBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Mendaftarkan pengurus pusat', 'Pengurus', `${displayName} (${role})`);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeAllowedEmail(email: string, actor: UserProfile): Promise<void> {
  const cleanEmail = sanitizeEmail(email);
  if (cleanEmail === BOOTSTRAP_ADMIN_EMAIL || cleanEmail === actor.email) {
    throw new Error('Akun Super Admin utama atau akun Anda sendiri tidak dapat dihapus.');
  }
  try {
    await deleteDoc(doc(db, 'allowed_emails', cleanEmail));
    await logActivity(actor, 'Menghapus akses email', 'Pengurus', cleanEmail);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `allowed_emails/${cleanEmail}`);
  }
}

export async function updateUserRoleAndStatus(
  targetUser: UserProfile,
  updates: { displayName: string; role: UserRole; division: string; status: 'active' | 'inactive' },
  actor: UserProfile
): Promise<void> {
  if (
    targetUser.email === BOOTSTRAP_ADMIN_EMAIL &&
    (updates.role !== 'Super Admin' || updates.status !== 'active')
  ) {
    throw new Error('Akun Super Admin utama harus tetap aktif sebagai Super Admin.');
  }
  const path = `users/${targetUser.uid}`;
  try {
    const batch = writeBatch(db);
    const displayName = sanitizeRequiredString(updates.displayName, 2, FIELD_LIMITS.displayName, targetUser.displayName);
    const division = sanitizeRequiredString(updates.division, 2, FIELD_LIMITS.division, targetUser.division);
    const role = sanitizeEnum(updates.role, USER_ROLES, targetUser.role);
    const status = updates.status === 'inactive' ? 'inactive' : 'active';
    const now = serverTimestamp();

    batch.update(doc(db, 'users', targetUser.uid), {
      displayName,
      role,
      division,
      status,
      updatedAt: now,
    });
    batch.update(doc(db, 'user_directory', targetUser.uid), {
      displayName,
      role,
      division,
      status,
      updatedAt: now,
    });

    const allowRef = doc(db, 'allowed_emails', sanitizeEmail(targetUser.email));
    const allowSnap = await getDoc(allowRef);
    if (allowSnap.exists()) {
      batch.update(allowRef, {
        displayName,
        role,
        division,
        active: status === 'active',
        updatedAt: now,
      });
    }

    await batch.commit();
    await logActivity(actor, 'Mengubah role pengurus', 'Pengurus', `${displayName} → ${role}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// -----------------------------------------------------------------------------
// Work Programs CRUD
// -----------------------------------------------------------------------------
export async function saveProgram(
  input: Omit<WorkProgram, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: UserProfile
): Promise<void> {
  const id = input.id ? sanitizeId(input.id, 'prog') : generateSafeId('prog');
  const path = `programs/${id}`;
  const payload = {
    code: sanitizeRequiredString(input.code, 2, FIELD_LIMITS.code, 'PK-01'),
    title: sanitizeRequiredString(input.title, 3, FIELD_LIMITS.programTitle, 'Program Kerja'),
    description: sanitizeString(input.description, FIELD_LIMITS.description),
    division: sanitizeRequiredString(input.division, 2, FIELD_LIMITS.division, DIVISIONS[0]),
    picUid: sanitizeString(input.picUid, FIELD_LIMITS.id),
    picName: sanitizeRequiredString(input.picName, 2, FIELD_LIMITS.displayName, actor.displayName),
    period: sanitizeRequiredString(input.period, 2, FIELD_LIMITS.period, '2026'),
    targetOutcome: sanitizeString(input.targetOutcome, FIELD_LIMITS.targetOutcome),
    budgetNote: sanitizeString(input.budgetNote, FIELD_LIMITS.budgetNote),
    progress: clampProgress(input.progress),
    status: sanitizeEnum<ProgramStatus>(
      input.status,
      ['Perencanaan', 'Berjalan', 'Evaluasi', 'Selesai'],
      'Perencanaan'
    ),
    startDate: sanitizeString(input.startDate, FIELD_LIMITS.date),
    endDate: sanitizeString(input.endDate, FIELD_LIMITS.date),
  };

  try {
    const ref = doc(db, 'programs', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      if (actor.role === 'Kepala Divisi') {
        await updateDoc(ref, {
          progress: payload.progress,
          status: payload.status,
          targetOutcome: payload.targetOutcome,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      }
      await logActivity(actor, 'Mengubah program', 'Program Kerja', payload.title);
    } else {
      await setDoc(ref, {
        id,
        orgId: ORG_ID,
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Menambah program', 'Program Kerja', payload.title);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteProgram(program: WorkProgram, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'programs', program.id));
    await logActivity(actor, 'Menghapus program', 'Program Kerja', program.title);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `programs/${program.id}`);
  }
}

// -----------------------------------------------------------------------------
// Leadership Directives CRUD & Task Conversion
// -----------------------------------------------------------------------------
export async function saveDirective(
  input: Omit<LeadershipDirective, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: UserProfile
): Promise<void> {
  const id = input.id ? sanitizeId(input.id, 'dir') : generateSafeId('dir');
  const path = `directives/${id}`;
  const payload = {
    referenceNo: sanitizeRequiredString(input.referenceNo, 2, FIELD_LIMITS.referenceNo, 'ARH-01'),
    date: sanitizeString(input.date, FIELD_LIMITS.date, getTodayIso()),
    title: sanitizeRequiredString(input.title, 3, FIELD_LIMITS.programTitle, 'Arahan Pimpinan'),
    content: sanitizeRequiredString(input.content, 3, FIELD_LIMITS.content, 'Instruksi pimpinan pusat.'),
    sourceLeader: sanitizeRequiredString(input.sourceLeader, 2, FIELD_LIMITS.displayName, 'Pimpinan Pusat'),
    targetDivision: sanitizeRequiredString(input.targetDivision, 2, FIELD_LIMITS.division, DIVISIONS[0]),
    picUid: sanitizeString(input.picUid, FIELD_LIMITS.id),
    picName: sanitizeRequiredString(input.picName, 2, FIELD_LIMITS.displayName, actor.displayName),
    urgency: sanitizeEnum<DirectiveUrgency>(input.urgency, ['Normal', 'Penting', 'Segera'], 'Normal'),
    status: sanitizeEnum<DirectiveStatus>(input.status, DIRECTIVE_STATUSES, 'Belum Dimulai'),
    followUpNotes: sanitizeString(input.followUpNotes, FIELD_LIMITS.followUpNotes),
    result: sanitizeString(input.result, FIELD_LIMITS.result),
    documentUrl: sanitizeUrl(input.documentUrl, FIELD_LIMITS.driveWebViewLink),
    convertedTaskId: sanitizeString(input.convertedTaskId, FIELD_LIMITS.id),
    dueDate: sanitizeString(input.dueDate, FIELD_LIMITS.date),
  };

  try {
    const ref = doc(db, 'directives', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      if (actor.role === 'Kepala Divisi') {
        await updateDoc(ref, {
          status: payload.status,
          followUpNotes: payload.followUpNotes,
          result: payload.result,
          documentUrl: payload.documentUrl,
          convertedTaskId: payload.convertedTaskId,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      }
      await logActivity(actor, 'Mengubah arahan pimpinan', 'Arahan', payload.title);
    } else {
      await setDoc(ref, {
        id,
        orgId: ORG_ID,
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Mencatat arahan pimpinan', 'Arahan', payload.title);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDirective(directive: LeadershipDirective, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'directives', directive.id));
    await logActivity(actor, 'Menghapus arahan pimpinan', 'Arahan', directive.title);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `directives/${directive.id}`);
  }
}

export async function convertDirectiveToTask(
  directive: LeadershipDirective,
  actor: UserProfile
): Promise<string> {
  const taskId = generateSafeId('tsk');
  const today = getTodayIso();
  const priority: TaskPriority =
    directive.urgency === 'Segera'
      ? 'Sangat Tinggi'
      : directive.urgency === 'Penting'
        ? 'Tinggi'
        : 'Sedang';

  try {
    await setDoc(doc(db, 'tasks', taskId), {
      id: taskId,
      orgId: ORG_ID,
      category: 'Tugas khusus dari pimpinan Yayasan',
      title: sanitizeRequiredString(directive.content || directive.title, 3, FIELD_LIMITS.title, directive.title),
      description: sanitizeString(
        `Arahan dari ${directive.sourceLeader} (${directive.referenceNo}). ${directive.followUpNotes || ''}`.trim(),
        FIELD_LIMITS.description
      ),
      division: sanitizeRequiredString(directive.targetDivision, 2, FIELD_LIMITS.division, DIVISIONS[0]),
      assigneeUid: sanitizeString(directive.picUid, FIELD_LIMITS.id),
      assigneeName: sanitizeRequiredString(directive.picName, 2, FIELD_LIMITS.displayName, actor.displayName),
      involved: '',
      priority,
      status: 'Belum Dimulai',
      progress: 0,
      startDate: directive.date || today,
      dueDate: directive.dueDate || today,
      targetOutput: sanitizeString(directive.result, FIELD_LIMITS.targetOutput),
      waketumNotes: '',
      followUp: sanitizeString(directive.followUpNotes, FIELD_LIMITS.followUp),
      evidence: '',
      evidenceUrl: sanitizeUrl(directive.documentUrl, FIELD_LIMITS.driveWebViewLink),
      programId: '',
      directiveId: directive.id,
      meetingId: '',
      createdBy: actor.uid,
      createdByName: sanitizeRequiredString(actor.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'directives', directive.id), {
      convertedTaskId: taskId,
      status: directive.status === 'Belum Dimulai' || directive.status === 'Baru' ? 'Ditindaklanjuti' : directive.status,
      updatedAt: serverTimestamp(),
    });

    await logActivity(actor, 'Mengonversi menjadi tugas', 'Arahan', directive.title);
    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `directives/${directive.id}`);
  }
}

// -----------------------------------------------------------------------------
// Tasks CRUD
// -----------------------------------------------------------------------------
export async function saveTask(
  input: Omit<TaskItem, 'id' | 'orgId' | 'createdBy' | 'createdByName' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: UserProfile
): Promise<void> {
  const id = input.id ? sanitizeId(input.id, 'tsk') : generateSafeId('tsk');
  const path = `tasks/${id}`;
  const fullPayload = {
    category: sanitizeString(input.category, FIELD_LIMITS.category, DEFAULT_CATEGORIES[0]),
    title: sanitizeRequiredString(input.title, 3, FIELD_LIMITS.title, 'Tugas Baru'),
    description: sanitizeString(input.description, FIELD_LIMITS.description),
    division: sanitizeRequiredString(input.division, 2, FIELD_LIMITS.division, DIVISIONS[0]),
    assigneeUid: sanitizeString(input.assigneeUid, FIELD_LIMITS.id),
    assigneeName: sanitizeRequiredString(input.assigneeName, 2, FIELD_LIMITS.displayName, actor.displayName),
    involved: sanitizeString(input.involved, FIELD_LIMITS.involved),
    priority: sanitizeEnum<TaskPriority>(input.priority, TASK_PRIORITIES, 'Sedang'),
    status: sanitizeEnum<TaskStatus>(input.status, TASK_STATUSES, 'Belum Dimulai'),
    progress: clampProgress(input.progress),
    startDate: sanitizeString(input.startDate, FIELD_LIMITS.date),
    dueDate: sanitizeString(input.dueDate, FIELD_LIMITS.date),
    targetOutput: sanitizeString(input.targetOutput, FIELD_LIMITS.targetOutput),
    waketumNotes: sanitizeString(input.waketumNotes, FIELD_LIMITS.waketumNotes),
    followUp: sanitizeString(input.followUp, FIELD_LIMITS.followUp),
    evidence: sanitizeString(input.evidence, FIELD_LIMITS.evidence),
    evidenceUrl: sanitizeUrl(input.evidenceUrl, FIELD_LIMITS.driveWebViewLink),
    programId: sanitizeString(input.programId, FIELD_LIMITS.id),
    directiveId: sanitizeString(input.directiveId, FIELD_LIMITS.id),
    meetingId: sanitizeString(input.meetingId, FIELD_LIMITS.id),
  };

  try {
    const ref = doc(db, 'tasks', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      if (actor.role === 'Kepala Divisi') {
        const { waketumNotes: _restricted, ...kdPayload } = fullPayload;
        await updateDoc(ref, {
          ...kdPayload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          ...fullPayload,
          updatedAt: serverTimestamp(),
        });
      }
      await logActivity(actor, 'Mengubah tugas', 'Tugas', fullPayload.title);
    } else {
      await setDoc(ref, {
        id,
        orgId: ORG_ID,
        ...fullPayload,
        waketumNotes: actor.role === 'Kepala Divisi' ? '' : fullPayload.waketumNotes,
        createdBy: actor.uid,
        createdByName: sanitizeRequiredString(actor.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Menambah tugas baru', 'Tugas', fullPayload.title);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTask(task: TaskItem, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tasks', task.id));
    await logActivity(actor, 'Menghapus tugas', 'Tugas', task.title);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tasks/${task.id}`);
  }
}

// -----------------------------------------------------------------------------
// Meetings CRUD & Task Conversion
// -----------------------------------------------------------------------------
export async function saveMeeting(
  input: Omit<MeetingRecord, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
  actor: UserProfile
): Promise<void> {
  const id = input.id ? sanitizeId(input.id, 'mtg') : generateSafeId('mtg');
  const path = `meetings/${id}`;
  const payload = {
    title: sanitizeRequiredString(input.title, 3, FIELD_LIMITS.programTitle, 'Rapat Pengurus'),
    meetingType: sanitizeEnum<MeetingType>(
      input.meetingType,
      ['Rapat Pleno', 'Rapat Harian', 'Koordinasi Divisi', 'Evaluasi Khusus'],
      'Rapat Harian'
    ),
    date: sanitizeString(input.date, FIELD_LIMITS.date),
    time: sanitizeString(input.time, FIELD_LIMITS.time),
    locationOrLink: sanitizeString(input.locationOrLink, FIELD_LIMITS.locationOrLink),
    leaderName: sanitizeRequiredString(input.leaderName, 2, FIELD_LIMITS.displayName, actor.displayName),
    attendees: sanitizeAttendees(input.attendees),
    agenda: sanitizeString(input.agenda, FIELD_LIMITS.description),
    minutes: sanitizeString(input.minutes, FIELD_LIMITS.minutes),
    decisions: sanitizeString(input.decisions, FIELD_LIMITS.decisions),
    followUp: sanitizeString(input.followUp, FIELD_LIMITS.followUp),
    picName: sanitizeString(input.picName, FIELD_LIMITS.displayName),
    followUpDate: sanitizeString(input.followUpDate, FIELD_LIMITS.date),
    documentUrl: sanitizeUrl(input.documentUrl, FIELD_LIMITS.driveWebViewLink),
    convertedTaskId: sanitizeString(input.convertedTaskId, FIELD_LIMITS.id),
    status: sanitizeEnum<MeetingStatus>(
      input.status,
      ['Terjadwal', 'Berlangsung', 'Selesai', 'Dibatalkan'],
      'Terjadwal'
    ),
  };

  try {
    const ref = doc(db, 'meetings', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Mengubah rapat', 'Rapat', payload.title);
    } else {
      await setDoc(ref, {
        id,
        orgId: ORG_ID,
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Mencatat rapat', 'Rapat', payload.title);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteMeeting(meeting: MeetingRecord, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'meetings', meeting.id));
    await logActivity(actor, 'Menghapus rapat', 'Rapat', meeting.title);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `meetings/${meeting.id}`);
  }
}

export async function convertMeetingToTask(meeting: MeetingRecord, actor: UserProfile): Promise<string> {
  const taskId = generateSafeId('tsk');
  const today = getTodayIso();
  const titleText = meeting.followUp || meeting.decisions || meeting.agenda || meeting.title;

  try {
    await setDoc(doc(db, 'tasks', taskId), {
      id: taskId,
      orgId: ORG_ID,
      category: 'Rapat dan koordinasi pimpinan',
      title: sanitizeRequiredString(titleText, 3, FIELD_LIMITS.title, meeting.title),
      description: sanitizeString(
        `Tindak lanjut rapat "${meeting.title}" (${meeting.date || today}). ${meeting.decisions || ''}`.trim(),
        FIELD_LIMITS.description
      ),
      division: DIVISIONS[0],
      assigneeUid: '',
      assigneeName: sanitizeRequiredString(meeting.picName || actor.displayName, 2, FIELD_LIMITS.displayName, actor.displayName),
      involved: sanitizeString(meeting.attendees.join(', '), FIELD_LIMITS.involved),
      priority: 'Tinggi',
      status: 'Belum Dimulai',
      progress: 0,
      startDate: meeting.date || today,
      dueDate: meeting.followUpDate || meeting.date || today,
      targetOutput: sanitizeString(meeting.decisions, FIELD_LIMITS.targetOutput),
      waketumNotes: '',
      followUp: sanitizeString(meeting.followUp, FIELD_LIMITS.followUp),
      evidence: '',
      evidenceUrl: sanitizeUrl(meeting.documentUrl, FIELD_LIMITS.driveWebViewLink),
      programId: '',
      directiveId: '',
      meetingId: meeting.id,
      createdBy: actor.uid,
      createdByName: sanitizeRequiredString(actor.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'meetings', meeting.id), {
      convertedTaskId: taskId,
      updatedAt: serverTimestamp(),
    });

    await logActivity(actor, 'Mengonversi menjadi tugas', 'Rapat', meeting.title);
    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `meetings/${meeting.id}`);
  }
}

// -----------------------------------------------------------------------------
// Reports CRUD
// -----------------------------------------------------------------------------
export async function saveReport(
  input: Omit<GovernanceReport, 'id' | 'orgId' | 'authorUid' | 'authorName' | 'createdAt' | 'updatedAt'> & {
    id?: string;
  },
  actor: UserProfile
): Promise<void> {
  const id = input.id ? sanitizeId(input.id, 'rpt') : generateSafeId('rpt');
  const path = `reports/${id}`;
  const payload = {
    title: sanitizeRequiredString(input.title, 3, FIELD_LIMITS.programTitle, 'Laporan Divisi'),
    reportType: sanitizeEnum<ReportType>(
      input.reportType,
      ['Laporan Bulanan', 'Laporan Triwulan', 'Laporan Kegiatan', 'Laporan Khusus'],
      'Laporan Bulanan'
    ),
    division: sanitizeRequiredString(input.division, 2, FIELD_LIMITS.division, DIVISIONS[0]),
    period: sanitizeRequiredString(input.period, 2, FIELD_LIMITS.period, 'November 2026'),
    summary: sanitizeRequiredString(input.summary, 3, FIELD_LIMITS.summary, 'Ringkasan laporan kegiatan.'),
    achievements: sanitizeString(input.achievements, FIELD_LIMITS.achievements),
    challenges: sanitizeString(input.challenges, FIELD_LIMITS.challenges),
    recommendations: sanitizeString(input.recommendations, FIELD_LIMITS.recommendations),
    status: sanitizeEnum<ReportStatus>(
      input.status,
      ['Draft', 'Diajukan', 'Disetujui', 'Perlu Revisi'],
      'Draft'
    ),
    reviewedBy: sanitizeString(input.reviewedBy, FIELD_LIMITS.displayName),
  };

  try {
    const ref = doc(db, 'reports', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      if (actor.role === 'Kepala Divisi') {
        const { reviewedBy: _ignored, ...kdPayload } = payload;
        await updateDoc(ref, {
          ...kdPayload,
          status: payload.status === 'Disetujui' ? 'Diajukan' : payload.status,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      }
      await logActivity(actor, 'Memperbarui laporan', 'Laporan', payload.title);
    } else {
      await setDoc(ref, {
        id,
        orgId: ORG_ID,
        ...payload,
        status: actor.role === 'Kepala Divisi' && payload.status === 'Disetujui' ? 'Diajukan' : payload.status,
        authorUid: actor.uid,
        authorName: sanitizeRequiredString(actor.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Membuat laporan pengurus', 'Laporan', payload.title);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteReport(report: GovernanceReport, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'reports', report.id));
    await logActivity(actor, 'Menghapus laporan', 'Laporan', report.title);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `reports/${report.id}`);
  }
}

// -----------------------------------------------------------------------------
// Document Registry CRUD
// -----------------------------------------------------------------------------
export async function saveDocumentRecord(
  input: Omit<DocumentRecord, 'id' | 'orgId' | 'uploadedBy' | 'uploadedByName' | 'createdAt' | 'updatedAt'> & {
    id?: string;
  },
  actor: UserProfile
): Promise<void> {
  const id = input.id ? sanitizeId(input.id, 'doc') : generateSafeId('doc');
  const path = `documents/${id}`;
  const payload = {
    title: sanitizeRequiredString(input.title, 2, FIELD_LIMITS.programTitle, 'Dokumen Yayasan'),
    category: sanitizeEnum<DocumentCategory>(
      input.category,
      ['SK & Legalitas', 'SOP & Panduan', 'Notulensi', 'Laporan', 'Backup JSON', 'Lainnya'],
      'Lainnya'
    ),
    division: sanitizeRequiredString(input.division, 2, FIELD_LIMITS.division, DIVISIONS[0]),
    description: sanitizeString(input.description, 1000),
    fileName: sanitizeRequiredString(input.fileName, 1, FIELD_LIMITS.fileName, 'dokumen.pdf'),
    mimeType: sanitizeString(input.mimeType, FIELD_LIMITS.mimeType, 'application/octet-stream'),
    fileSize: Math.max(0, Number(input.fileSize) || 0),
    driveFileId: sanitizeString(input.driveFileId, FIELD_LIMITS.driveFileId),
    driveWebViewLink: sanitizeUrl(input.driveWebViewLink, FIELD_LIMITS.driveWebViewLink),
  };

  try {
    const ref = doc(db, 'documents', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Memperbarui arsip dokumen', 'Dokumen', payload.title);
    } else {
      await setDoc(ref, {
        id,
        orgId: ORG_ID,
        ...payload,
        uploadedBy: actor.uid,
        uploadedByName: sanitizeRequiredString(actor.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity(actor, 'Menyimpan arsip dokumen', 'Dokumen', payload.title);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDocumentRecord(record: DocumentRecord, actor: UserProfile): Promise<void> {
  try {
    await deleteDoc(doc(db, 'documents', record.id));
    await logActivity(actor, 'Menghapus catatan dokumen', 'Dokumen', record.title);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `documents/${record.id}`);
  }
}

// -----------------------------------------------------------------------------
// Backup Export, Import JSON, and Super Admin Reset
// -----------------------------------------------------------------------------
function serializeForJson<T>(items: T[]): T[] {
  return JSON.parse(
    JSON.stringify(items, (_key, value) => {
      if (value && typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') {
        return value.toDate().toISOString();
      }
      return value;
    })
  ) as T[];
}

export function buildBackupPayload(params: {
  actor: UserProfile;
  programs: WorkProgram[];
  directives: LeadershipDirective[];
  tasks: TaskItem[];
  meetings: MeetingRecord[];
  reports: GovernanceReport[];
  documents: DocumentRecord[];
  categories?: string[];
  allowedEmails?: AllowedEmail[];
}): BackupPayload {
  return {
    app: 'Al-Bahjah GTMS',
    schemaVersion: '2.0',
    exportedAt: new Date().toISOString(),
    exportedBy: params.actor.displayName,
    collections: {
      programs: serializeForJson(params.programs),
      directives: serializeForJson(params.directives),
      tasks: serializeForJson(params.tasks),
      meetings: serializeForJson(params.meetings),
      reports: serializeForJson(params.reports),
      documents: serializeForJson(params.documents),
      ...(params.categories ? { categories: [...params.categories] } : {}),
      ...(params.actor.role === 'Super Admin' && params.allowedEmails
        ? { allowed_emails: serializeForJson(params.allowedEmails) }
        : {}),
    },
  };
}

export function parseAndValidateBackupJson(rawText: string): BackupPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File backup bukan format JSON yang valid.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Struktur JSON backup tidak dikenali.');
  }
  const obj = parsed as Partial<BackupPayload>;
  if (obj.app !== 'Al-Bahjah GTMS' || !obj.collections || typeof obj.collections !== 'object') {
    throw new Error('File JSON ini bukan backup resmi Al-Bahjah GTMS.');
  }
  const c = obj.collections;
  return {
    app: 'Al-Bahjah GTMS',
    schemaVersion: obj.schemaVersion === '2.0' ? '2.0' : '1.0',
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    exportedBy: typeof obj.exportedBy === 'string' ? obj.exportedBy : 'Pengurus',
    collections: {
      programs: Array.isArray(c.programs) ? c.programs : [],
      directives: Array.isArray(c.directives) ? c.directives : [],
      tasks: Array.isArray(c.tasks) ? c.tasks : [],
      meetings: Array.isArray(c.meetings) ? c.meetings : [],
      reports: Array.isArray(c.reports) ? c.reports : [],
      documents: Array.isArray(c.documents) ? c.documents : [],
      categories: Array.isArray(c.categories) ? sanitizeCategories(c.categories) : undefined,
      allowed_emails: Array.isArray(c.allowed_emails) ? c.allowed_emails : [],
    },
  };
}

async function fetchExistingIds(collectionName: string): Promise<Set<string>> {
  try {
    const q = query(collection(db, collectionName), where('orgId', '==', ORG_ID));
    const snap = await getDocs(q);
    return new Set(snap.docs.map((d) => d.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function importBackupToFirestore(
  payload: BackupPayload,
  mode: 'merge' | 'overwrite',
  actor: UserProfile
): Promise<{ created: number; updated: number; skipped: number }> {
  const stats = { created: 0, updated: 0, skipped: 0 };

  const [existingPrograms, existingDirectives, existingTasks, existingMeetings, existingReports, existingDocs] =
    await Promise.all([
      fetchExistingIds('programs'),
      fetchExistingIds('directives'),
      fetchExistingIds('tasks'),
      fetchExistingIds('meetings'),
      fetchExistingIds('reports'),
      fetchExistingIds('documents'),
    ]);

  const validProgramIds = new Set<string>(existingPrograms);
  const validDirectiveIds = new Set<string>(existingDirectives);

  type BatchOp = {
    collectionName: string;
    id: string;
    isUpdate: boolean;
    data: Record<string, unknown>;
  };

  const phase1Ops: BatchOp[] = [];
  const phase2Ops: BatchOp[] = [];

  for (const item of payload.collections.programs) {
    const id = sanitizeId(item.id, 'prog');
    const exists = existingPrograms.has(id);
    if (exists && mode === 'merge') {
      stats.skipped++;
      continue;
    }
    validProgramIds.add(id);
    const mutable = {
      code: sanitizeRequiredString(item.code, 2, FIELD_LIMITS.code, 'PK-01'),
      title: sanitizeRequiredString(item.title, 3, FIELD_LIMITS.programTitle, 'Program Kerja'),
      description: sanitizeString(item.description, FIELD_LIMITS.description),
      division: sanitizeRequiredString(item.division, 2, FIELD_LIMITS.division, DIVISIONS[0]),
      picUid: sanitizeString(item.picUid, FIELD_LIMITS.id),
      picName: sanitizeRequiredString(item.picName, 2, FIELD_LIMITS.displayName, actor.displayName),
      period: sanitizeRequiredString(item.period, 2, FIELD_LIMITS.period, '2026'),
      targetOutcome: sanitizeString(item.targetOutcome, FIELD_LIMITS.targetOutcome),
      budgetNote: sanitizeString(item.budgetNote, FIELD_LIMITS.budgetNote),
      progress: clampProgress(item.progress),
      status: sanitizeEnum<ProgramStatus>(item.status, ['Perencanaan', 'Berjalan', 'Evaluasi', 'Selesai'], 'Perencanaan'),
      startDate: sanitizeString(item.startDate, FIELD_LIMITS.date),
      endDate: sanitizeString(item.endDate, FIELD_LIMITS.date),
    };
    phase1Ops.push({
      collectionName: 'programs',
      id,
      isUpdate: exists,
      data: exists
        ? { ...mutable, updatedAt: serverTimestamp() }
        : {
            id,
            orgId: ORG_ID,
            ...mutable,
            createdBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
    });
  }

  for (const item of payload.collections.directives) {
    const id = sanitizeId(item.id, 'dir');
    const exists = existingDirectives.has(id);
    if (exists && mode === 'merge') {
      stats.skipped++;
      continue;
    }
    validDirectiveIds.add(id);
    const mutable = {
      referenceNo: sanitizeRequiredString(item.referenceNo, 2, FIELD_LIMITS.referenceNo, 'ARH-01'),
      date: sanitizeString(item.date, FIELD_LIMITS.date, getTodayIso()),
      title: sanitizeRequiredString(item.title, 3, FIELD_LIMITS.programTitle, 'Arahan Pimpinan'),
      content: sanitizeRequiredString(item.content, 3, FIELD_LIMITS.content, 'Instruksi pimpinan.'),
      sourceLeader: sanitizeRequiredString(item.sourceLeader, 2, FIELD_LIMITS.displayName, 'Pimpinan Pusat'),
      targetDivision: sanitizeRequiredString(item.targetDivision, 2, FIELD_LIMITS.division, DIVISIONS[0]),
      picUid: sanitizeString(item.picUid, FIELD_LIMITS.id),
      picName: sanitizeRequiredString(item.picName, 2, FIELD_LIMITS.displayName, actor.displayName),
      urgency: sanitizeEnum<DirectiveUrgency>(item.urgency, ['Normal', 'Penting', 'Segera'], 'Normal'),
      status: sanitizeEnum<DirectiveStatus>(item.status, DIRECTIVE_STATUSES, 'Belum Dimulai'),
      followUpNotes: sanitizeString(item.followUpNotes, FIELD_LIMITS.followUpNotes),
      result: sanitizeString(item.result, FIELD_LIMITS.result),
      documentUrl: sanitizeUrl(item.documentUrl, FIELD_LIMITS.driveWebViewLink),
      convertedTaskId: sanitizeString(item.convertedTaskId, FIELD_LIMITS.id),
      dueDate: sanitizeString(item.dueDate, FIELD_LIMITS.date),
    };
    phase1Ops.push({
      collectionName: 'directives',
      id,
      isUpdate: exists,
      data: exists
        ? { ...mutable, updatedAt: serverTimestamp() }
        : {
            id,
            orgId: ORG_ID,
            ...mutable,
            createdBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
    });
  }

  for (const item of payload.collections.tasks) {
    const id = sanitizeId(item.id, 'tsk');
    const exists = existingTasks.has(id);
    if (exists && mode === 'merge') {
      stats.skipped++;
      continue;
    }
    const rawProgId = sanitizeString(item.programId, FIELD_LIMITS.id);
    const rawDirId = sanitizeString(item.directiveId, FIELD_LIMITS.id);
    const mutable = {
      category: sanitizeString(item.category, FIELD_LIMITS.category, DEFAULT_CATEGORIES[0]),
      title: sanitizeRequiredString(item.title, 3, FIELD_LIMITS.title, 'Tugas'),
      description: sanitizeString(item.description, FIELD_LIMITS.description),
      division: sanitizeRequiredString(item.division, 2, FIELD_LIMITS.division, DIVISIONS[0]),
      assigneeUid: sanitizeString(item.assigneeUid, FIELD_LIMITS.id),
      assigneeName: sanitizeRequiredString(item.assigneeName, 2, FIELD_LIMITS.displayName, actor.displayName),
      involved: sanitizeString(item.involved, FIELD_LIMITS.involved),
      priority: sanitizeEnum<TaskPriority>(item.priority, TASK_PRIORITIES, 'Sedang'),
      status: sanitizeEnum<TaskStatus>(item.status, TASK_STATUSES, 'Belum Dimulai'),
      progress: clampProgress(item.progress),
      startDate: sanitizeString(item.startDate, FIELD_LIMITS.date),
      dueDate: sanitizeString(item.dueDate, FIELD_LIMITS.date),
      targetOutput: sanitizeString(item.targetOutput, FIELD_LIMITS.targetOutput),
      waketumNotes: sanitizeString(item.waketumNotes, FIELD_LIMITS.waketumNotes),
      followUp: sanitizeString(item.followUp, FIELD_LIMITS.followUp),
      evidence: sanitizeString(item.evidence, FIELD_LIMITS.evidence),
      evidenceUrl: sanitizeUrl(item.evidenceUrl, FIELD_LIMITS.driveWebViewLink),
      programId: validProgramIds.has(rawProgId) ? rawProgId : '',
      directiveId: validDirectiveIds.has(rawDirId) ? rawDirId : '',
      meetingId: sanitizeString(item.meetingId, FIELD_LIMITS.id),
    };
    phase2Ops.push({
      collectionName: 'tasks',
      id,
      isUpdate: exists,
      data: exists
        ? { ...mutable, updatedAt: serverTimestamp() }
        : {
            id,
            orgId: ORG_ID,
            ...mutable,
            createdBy: actor.uid,
            createdByName: sanitizeRequiredString(actor.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus'),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
    });
  }

  for (const item of payload.collections.meetings) {
    const id = sanitizeId(item.id, 'mtg');
    const exists = existingMeetings.has(id);
    if (exists && mode === 'merge') {
      stats.skipped++;
      continue;
    }
    const mutable = {
      title: sanitizeRequiredString(item.title, 3, FIELD_LIMITS.programTitle, 'Rapat Pengurus'),
      meetingType: sanitizeEnum<MeetingType>(
        item.meetingType,
        ['Rapat Pleno', 'Rapat Harian', 'Koordinasi Divisi', 'Evaluasi Khusus'],
        'Rapat Harian'
      ),
      date: sanitizeString(item.date, FIELD_LIMITS.date),
      time: sanitizeString(item.time, FIELD_LIMITS.time),
      locationOrLink: sanitizeString(item.locationOrLink, FIELD_LIMITS.locationOrLink),
      leaderName: sanitizeRequiredString(item.leaderName, 2, FIELD_LIMITS.displayName, actor.displayName),
      attendees: sanitizeAttendees(item.attendees),
      agenda: sanitizeString(item.agenda, FIELD_LIMITS.description),
      minutes: sanitizeString(item.minutes, FIELD_LIMITS.minutes),
      decisions: sanitizeString(item.decisions, FIELD_LIMITS.decisions),
      followUp: sanitizeString(item.followUp, FIELD_LIMITS.followUp),
      picName: sanitizeString(item.picName, FIELD_LIMITS.displayName),
      followUpDate: sanitizeString(item.followUpDate, FIELD_LIMITS.date),
      documentUrl: sanitizeUrl(item.documentUrl, FIELD_LIMITS.driveWebViewLink),
      convertedTaskId: sanitizeString(item.convertedTaskId, FIELD_LIMITS.id),
      status: sanitizeEnum<MeetingStatus>(
        item.status,
        ['Terjadwal', 'Berlangsung', 'Selesai', 'Dibatalkan'],
        'Terjadwal'
      ),
    };
    phase2Ops.push({
      collectionName: 'meetings',
      id,
      isUpdate: exists,
      data: exists
        ? { ...mutable, updatedAt: serverTimestamp() }
        : {
            id,
            orgId: ORG_ID,
            ...mutable,
            createdBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
    });
  }

  for (const item of payload.collections.reports) {
    const id = sanitizeId(item.id, 'rpt');
    const exists = existingReports.has(id);
    if (exists && mode === 'merge') {
      stats.skipped++;
      continue;
    }
    const mutable = {
      title: sanitizeRequiredString(item.title, 3, FIELD_LIMITS.programTitle, 'Laporan'),
      reportType: sanitizeEnum<ReportType>(
        item.reportType,
        ['Laporan Bulanan', 'Laporan Triwulan', 'Laporan Kegiatan', 'Laporan Khusus'],
        'Laporan Bulanan'
      ),
      division: sanitizeRequiredString(item.division, 2, FIELD_LIMITS.division, DIVISIONS[0]),
      period: sanitizeRequiredString(item.period, 2, FIELD_LIMITS.period, '2026'),
      summary: sanitizeRequiredString(item.summary, 3, FIELD_LIMITS.summary, 'Ringkasan laporan.'),
      achievements: sanitizeString(item.achievements, FIELD_LIMITS.achievements),
      challenges: sanitizeString(item.challenges, FIELD_LIMITS.challenges),
      recommendations: sanitizeString(item.recommendations, FIELD_LIMITS.recommendations),
      status: sanitizeEnum<ReportStatus>(item.status, ['Draft', 'Diajukan', 'Disetujui', 'Perlu Revisi'], 'Draft'),
      reviewedBy: sanitizeString(item.reviewedBy, FIELD_LIMITS.displayName),
    };
    phase2Ops.push({
      collectionName: 'reports',
      id,
      isUpdate: exists,
      data: exists
        ? { ...mutable, updatedAt: serverTimestamp() }
        : {
            id,
            orgId: ORG_ID,
            ...mutable,
            authorUid: actor.uid,
            authorName: sanitizeRequiredString(actor.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus'),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
    });
  }

  for (const item of payload.collections.documents) {
    const id = sanitizeId(item.id, 'doc');
    const exists = existingDocs.has(id);
    if (exists && mode === 'merge') {
      stats.skipped++;
      continue;
    }
    const mutable = {
      title: sanitizeRequiredString(item.title, 2, FIELD_LIMITS.programTitle, 'Dokumen'),
      category: sanitizeEnum<DocumentCategory>(
        item.category,
        ['SK & Legalitas', 'SOP & Panduan', 'Notulensi', 'Laporan', 'Backup JSON', 'Lainnya'],
        'Lainnya'
      ),
      division: sanitizeRequiredString(item.division, 2, FIELD_LIMITS.division, DIVISIONS[0]),
      description: sanitizeString(item.description, 1000),
      fileName: sanitizeRequiredString(item.fileName, 1, FIELD_LIMITS.fileName, 'dokumen.pdf'),
      mimeType: sanitizeString(item.mimeType, FIELD_LIMITS.mimeType, 'application/octet-stream'),
      fileSize: Math.max(0, Number(item.fileSize) || 0),
      driveFileId: sanitizeString(item.driveFileId, FIELD_LIMITS.driveFileId),
      driveWebViewLink: sanitizeUrl(item.driveWebViewLink, FIELD_LIMITS.driveWebViewLink),
    };
    phase2Ops.push({
      collectionName: 'documents',
      id,
      isUpdate: exists,
      data: exists
        ? { ...mutable, updatedAt: serverTimestamp() }
        : {
            id,
            orgId: ORG_ID,
            ...mutable,
            uploadedBy: actor.uid,
            uploadedByName: sanitizeRequiredString(actor.displayName, 2, FIELD_LIMITS.displayName, 'Pengurus'),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
    });
  }

  const commitChunked = async (ops: BatchOp[]) => {
    const CHUNK_SIZE = 400;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const slice = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of slice) {
        const ref = doc(db, op.collectionName, op.id);
        if (op.isUpdate) {
          batch.update(ref, op.data);
          stats.updated++;
        } else {
          batch.set(ref, op.data);
          stats.created++;
        }
      }
      await batch.commit();
    }
  };

  try {
    await commitChunked(phase1Ops);
    await commitChunked(phase2Ops);
    if (payload.collections.categories && payload.collections.categories.length > 0) {
      await saveOrgCategories(payload.collections.categories, actor);
    }
    await logActivity(
      actor,
      `Impor backup JSON (${mode})`,
      'Backup',
      `${stats.created} ditambah, ${stats.updated} diperbarui`
    );
    return stats;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'backup_import');
  }
}

export async function clearAllGovernanceData(actor: UserProfile): Promise<number> {
  const collectionsToClear = ['tasks', 'meetings', 'reports', 'documents', 'directives', 'programs'];
  let deletedCount = 0;
  try {
    for (const colName of collectionsToClear) {
      const q = query(collection(db, colName), where('orgId', '==', ORG_ID));
      const snap = await getDocs(q);
      const docs = snap.docs;
      for (let i = 0; i < docs.length; i += 400) {
        const slice = docs.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const d of slice) {
          batch.delete(d.ref);
          deletedCount++;
        }
        await batch.commit();
      }
    }
    await logActivity(actor, 'Mengosongkan semua data operasional', 'Sistem', `${deletedCount} catatan dihapus`);
    return deletedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'clear_all_data');
  }
}

export async function seedInitialGovernanceData(actor: UserProfile): Promise<void> {
  const now = serverTimestamp();
  const batch = writeBatch(db);

  const prog1Id = 'prog_monitoring_evaluasi';
  const prog2Id = 'prog_tata_kelola';
  const dir1Id = 'dir_pusat_01';

  batch.set(doc(db, 'org_settings', 'default'), {
    id: 'default',
    orgId: ORG_ID,
    categories: [...DEFAULT_CATEGORIES],
    updatedBy: actor.uid,
    updatedAt: now,
  });

  batch.set(doc(db, 'programs', prog1Id), {
    id: prog1Id,
    orgId: ORG_ID,
    code: 'PK-MONEV-01',
    title: 'Monitoring dan Evaluasi Tata Kelola Pusat',
    description: 'Pengawasan berkala capaian program divisi pusat dan pelaporan kinerja ke Pimpinan Yayasan.',
    division: 'Wakil Ketua Umum',
    picUid: actor.uid,
    picName: actor.displayName,
    period: 'Semester II 2026',
    targetOutcome: 'Seluruh laporan divisi masuk tepat waktu dengan rekap evaluasi bulanan.',
    budgetNote: 'Operasional koordinasi pusat',
    progress: 80,
    status: 'Berjalan',
    startDate: '2026-07-01',
    endDate: '2026-12-31',
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'programs', prog2Id), {
    id: prog2Id,
    orgId: ORG_ID,
    code: 'PK-SDM-02',
    title: 'Tata Kelola Organisasi & Kaderisasi SDM',
    description: 'Penataan struktur kelembagaan, jobdesk SDM, dan pembinaan kepejuangan pengurus pusat maupun cabang.',
    division: 'SDM dan Kepejuangan',
    picUid: actor.uid,
    picName: actor.displayName,
    period: '2026',
    targetOutcome: 'Struktur organisasi dan SOP kepegawaian tersertifikasi.',
    budgetNote: 'Rapat kerja & penyusunan SOP',
    progress: 70,
    status: 'Berjalan',
    startDate: '2026-08-01',
    endDate: '2026-12-30',
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'directives', dir1Id), {
    id: dir1Id,
    orgId: ORG_ID,
    referenceNo: 'ARH-PP-2026/014',
    date: '2026-11-19',
    title: 'Penataan Struktur Cabang & Tata Kelola Jam’iyyah',
    content: 'Mengatur tata kelola jam’iyyah, terkait jobdesk, SOP, dan SK kepengurusan serta sinkronisasi dengan pimpinan pusat.',
    sourceLeader: 'Pimpinan Pusat Yayasan Al-Bahjah',
    targetDivision: 'SDM dan Kepejuangan',
    picUid: actor.uid,
    picName: actor.displayName,
    urgency: 'Penting',
    status: 'Ditindaklanjuti',
    followUpNotes: 'Draf SK dan SOP struktur organisasi sedang disiapkan untuk tinjauan Waketum.',
    result: 'Dokumen SOP & SK Struktur Organisasi',
    documentUrl: '',
    convertedTaskId: 'tsk_sop_arsip',
    dueDate: '2026-12-05',
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'tasks', 'tsk_pedoman_mukernas'), {
    id: 'tsk_pedoman_mukernas',
    orgId: ORG_ID,
    category: 'Penyusunan kebijakan dan SOP',
    title: 'Pedoman Kebijakan Hasil Mukernas Yayasan Al-Bahjah',
    description: 'Finalisasi naskah pedoman kebijakan hasil Mukernas untuk disosialisasikan ke seluruh divisi pusat dan cabang.',
    division: 'Wakil Ketua Umum',
    assigneeUid: actor.uid,
    assigneeName: actor.displayName,
    involved: 'Tim Perumus Pusat',
    priority: 'Sangat Tinggi',
    status: 'Sedang Berjalan',
    progress: 75,
    startDate: '2026-11-18',
    dueDate: '2026-11-30',
    targetOutput: 'Naskah Pedoman Kebijakan Mukernas',
    waketumNotes: 'Prioritaskan sinkronisasi bab tata kelola antar divisi sebelum rapat pleno.',
    followUp: 'Finalisasi tinjauan bersama bagian Hukum dan Legal.',
    evidence: 'Draf Pedoman v2',
    evidenceUrl: '',
    programId: prog1Id,
    directiveId: '',
    meetingId: '',
    createdBy: actor.uid,
    createdByName: actor.displayName,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'tasks', 'tsk_sop_arsip'), {
    id: 'tsk_sop_arsip',
    orgId: ORG_ID,
    category: 'Penataan struktur organisasi',
    title: 'Penyusunan Jobdesk, SOP, dan SK Tata Kelola SDM',
    description: 'Menyusun dokumen jobdesk, SOP operasional divisi, dan SK struktur kepengurusan SDM & Kepejuangan.',
    division: 'SDM dan Kepejuangan',
    assigneeUid: actor.uid,
    assigneeName: actor.displayName,
    involved: 'Divisi SDM dan Kepejuangan',
    priority: 'Tinggi',
    status: 'Menunggu Persetujuan',
    progress: 90,
    startDate: '2026-11-17',
    dueDate: '2026-12-03',
    targetOutput: 'SK Struktur & SOP Divisi',
    waketumNotes: 'Menunggu tanda tangan pengesahan pimpinan.',
    followUp: 'Unggah salinan SK final ke arsip Google Drive.',
    evidence: 'Lampiran Draf SK',
    evidenceUrl: '',
    programId: prog2Id,
    directiveId: dir1Id,
    meetingId: '',
    createdBy: actor.uid,
    createdByName: actor.displayName,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'tasks', 'tsk_legalitas_yayasan'), {
    id: 'tsk_legalitas_yayasan',
    orgId: ORG_ID,
    category: 'Hukum dan legalitas',
    title: 'Audit Kelengkapan Dokumen Legalitas & Perizinan Unit Cabang',
    description: 'Memeriksa masa berlaku dokumen legalitas yayasan, akta pendirian, dan berkas perizinan unit operasional.',
    division: 'Hukum dan Legal',
    assigneeUid: actor.uid,
    assigneeName: actor.displayName,
    involved: 'Tim Legal Pusat',
    priority: 'Sedang',
    status: 'Sedang Berjalan',
    progress: 50,
    startDate: '2026-11-19',
    dueDate: '2026-12-10',
    targetOutput: 'Matriks Kepatuhan Legalitas Cabang',
    waketumNotes: '',
    followUp: 'Koordinasi pengumpulan scan akta cabang.',
    evidence: '',
    evidenceUrl: '',
    programId: '',
    directiveId: '',
    meetingId: '',
    createdBy: actor.uid,
    createdByName: actor.displayName,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'meetings', 'mtg_konsorsium_pusat'), {
    id: 'mtg_konsorsium_pusat',
    orgId: ORG_ID,
    title: 'Musyawarah Koordinasi Pengurus Pusat Yayasan Al-Bahjah',
    meetingType: 'Rapat Pleno',
    date: '2026-11-28',
    time: '09:00 WIB',
    locationOrLink: 'Ruang Rapat Pusat Gedung BMT Lt. 2 / Zoom',
    leaderName: actor.displayName,
    attendees: ['Ketua Umum', 'Sekretaris Umum', 'Wakil Ketua Umum Tata Kelola', 'Kepala Divisi SDM & Kepejuangan', 'Kepala Divisi Hukum & Legal'],
    agenda: '1. Evaluasi capaian program kerja & matriks tugas\n2. Tinjauan arahan pimpinan pusat\n3. Penyelarasan laporan kinerja bulanan',
    minutes: 'Pembahasan difokuskan pada percepatan tindak lanjut arahan pimpinan dan kelengkapan arsip dokumen Drive.',
    decisions: 'Seluruh divisi memperbarui progres tugas di Al-Bahjah GTMS sebelum rapat evaluasi bulanan.',
    followUp: 'Verifikasi progres tugas prioritas sangat tinggi pada akhir bulan.',
    picName: actor.displayName,
    followUpDate: '2026-11-30',
    documentUrl: '',
    convertedTaskId: '',
    status: 'Terjadwal',
    createdBy: actor.uid,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'reports', 'rpt_waketum_nov'), {
    id: 'rpt_waketum_nov',
    orgId: ORG_ID,
    title: 'Laporan Kinerja Tata Kelola Organisasi Bulan November 2026',
    reportType: 'Laporan Bulanan',
    division: 'Wakil Ketua Umum',
    period: 'November 2026',
    summary: 'Pelaksanaan koordinasi pengurus pusat berjalan tertib dengan pemantauan langsung pada matriks tugas, arahan pimpinan, dan notula rapat.',
    achievements: 'Pedoman kebijakan hasil Mukernas dan tata kelola SDM memasuki tahap finalisasi.',
    challenges: 'Penyelarasan jadwal antar unit cabang menjelang akhir tahun.',
    recommendations: 'Mengaktifkan ekspor backup JSON rutin setiap pekan dan arsip dokumen Drive terpusat.',
    status: 'Diajukan',
    authorUid: actor.uid,
    authorName: actor.displayName,
    reviewedBy: '',
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
    await logActivity(actor, 'Mengisi data awal tata kelola', 'Sistem', 'Data Awal Yayasan Al-Bahjah');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_initial_data');
  }
}
