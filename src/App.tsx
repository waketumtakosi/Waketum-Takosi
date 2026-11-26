import { useCallback, useEffect, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  Download,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AdminUsersView } from './components/views/AdminUsersView';
import { CalendarTimelineView } from './components/views/CalendarTimelineView';
import { ControlCenterView } from './components/views/ControlCenterView';
import { DashboardView } from './components/views/DashboardView';
import { DirectivesView } from './components/views/DirectivesView';
import { DocumentsBackupView } from './components/views/DocumentsBackupView';
import { MeetingsView } from './components/views/MeetingsView';
import { MonitoringView } from './components/views/MonitoringView';
import { ProgramsView } from './components/views/ProgramsView';
import { ReportsView } from './components/views/ReportsView';
import { TasksView } from './components/views/TasksView';
import {
  logoutSession,
  subscribeAuthState,
  testConnection,
  type ConnectionCheckStatus,
} from './lib/firebase';
import {
  buildBackupPayload,
  resolveOrProvisionUserProfile,
  seedInitialGovernanceData,
  subscribeAllAllowedEmails,
  subscribeAllUserProfiles,
  subscribeOrgCollection,
  subscribeOrgSettings,
} from './lib/firestoreService';
import {
  DEFAULT_CATEGORIES,
  type ActiveTab,
  type ActivityLog,
  type AllowedEmail,
  type DocumentRecord,
  type GovernanceReport,
  type LeadershipDirective,
  type MeetingRecord,
  type TaskItem,
  type ThemePreference,
  type UserDirectoryEntry,
  type UserProfile,
  type WorkProgram,
} from './types/gtms';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'dashboard', label: 'Dashboard Utama' },
  { id: 'control-center', label: 'Executive Control Center' },
  { id: 'tasks', label: 'Matriks To Do List' },
  { id: 'programs', label: 'Program Kerja' },
  { id: 'div-sdm', label: 'Divisi SDM dan Kepejuangan' },
  { id: 'div-hukum', label: 'Divisi Hukum dan Legal' },
  { id: 'directives', label: 'Arahan Pimpinan' },
  { id: 'calendar', label: 'Kalender dan Timeline' },
  { id: 'meetings', label: 'Rapat dan Notula' },
  { id: 'monitoring', label: 'Monitoring dan Evaluasi' },
  { id: 'reports', label: 'Laporan Kinerja' },
  { id: 'documents', label: 'Arsip Dokumen' },
  { id: 'admin', label: 'Pengaturan' },
];

function GtmsApplication() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [accessReason, setAccessReason] = useState<'not_allowed' | 'inactive' | 'unverified' | null>(
    null
  );
  const [connectionStatus, setConnectionStatus] = useState<ConnectionCheckStatus | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [theme, setTheme] = useState<ThemePreference>('dark');

  // Live Firestore collections (zero localStorage DB)
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [programs, setPrograms] = useState<WorkProgram[]>([]);
  const [directives, setDirectives] = useState<LeadershipDirective[]>([]);
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [reports, setReports] = useState<GovernanceReport[]>([]);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [directory, setDirectory] = useState<UserDirectoryEntry[]>([]);
  const [allowedEmails, setAllowedEmails] = useState<AllowedEmail[]>([]);
  const [userProfiles, setUserProfiles] = useState<UserProfile[]>([]);
  const [categories, setCategories] = useState<string[]>([...DEFAULT_CATEGORIES]);

  // Apply Dark Emerald / Light theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const hydrateUserProfile = useCallback(async (user: User | null) => {
    if (!user) {
      setCurrentUser(null);
      setAccessReason(null);
      setAuthReady(true);
      return;
    }

    const res = await resolveOrProvisionUserProfile(user);
    if (res.profile) {
      setCurrentUser(res.profile);
      setTheme(res.profile.themePreference === 'light' ? 'light' : 'dark');
      setAccessReason(null);
    } else {
      setCurrentUser(null);
      setAccessReason(res.reason || 'not_allowed');
    }
    setAuthReady(true);
  }, []);

  useEffect(() => {
    testConnection().then(setConnectionStatus);
    const unsub = subscribeAuthState((user) => {
      setAuthUser(user);
      setAuthReady(false);
      hydrateUserProfile(user);
    });
    return unsub;
  }, [hydrateUserProfile]);

  useEffect(() => {
    if (!authReady || !currentUser) {
      setTasks([]);
      setPrograms([]);
      setDirectives([]);
      setMeetings([]);
      setReports([]);
      setDocuments([]);
      setLogs([]);
      setDirectory([]);
      setAllowedEmails([]);
      setUserProfiles([]);
      return;
    }

    const unsubs = [
      subscribeOrgCollection<TaskItem>('tasks', setTasks),
      subscribeOrgCollection<WorkProgram>('programs', setPrograms),
      subscribeOrgCollection<LeadershipDirective>('directives', setDirectives),
      subscribeOrgCollection<MeetingRecord>('meetings', setMeetings),
      subscribeOrgCollection<GovernanceReport>('reports', setReports),
      subscribeOrgCollection<DocumentRecord>('documents', setDocuments),
      subscribeOrgCollection<ActivityLog>('activity_logs', setLogs),
      subscribeOrgCollection<UserDirectoryEntry>('user_directory', setDirectory),
      subscribeOrgSettings(setCategories),
    ];

    if (currentUser.role === 'Super Admin') {
      unsubs.push(subscribeAllAllowedEmails(setAllowedEmails));
      unsubs.push(subscribeAllUserProfiles(setUserProfiles));
    }

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [authReady, currentUser]);

  if (!authReady) {
    return (
      <div className="min-h-screen gtms-canvas flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="text-base font-bold text-[#22c55e]">AL-BAHJAH GTMS</div>
          <p className="text-xs text-[var(--text-secondary)]">
            Memuat sesi pengurus &amp; database Firestore...
          </p>
        </div>
      </div>
    );
  }

  if (!authUser || !currentUser) {
    return (
      <AuthScreen
        authUser={authUser}
        accessReason={accessReason}
        onAuthRefreshed={() => hydrateUserProfile(authUser)}
      />
    );
  }

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await seedInitialGovernanceData(currentUser);
    } finally {
      setSeeding(false);
    }
  };

  const handleQuickExport = () => {
    const payload = buildBackupPayload({
      actor: currentUser,
      programs,
      directives,
      tasks,
      meetings,
      reports,
      documents,
      categories,
      allowedEmails: currentUser.role === 'Super Admin' ? allowedEmails : undefined,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Al-Bahjah-GTMS-Backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const initialLetter = (currentUser.displayName || 'P').trim().charAt(0).toUpperCase();

  return (
    <div className="min-h-screen gtms-canvas flex">
      {/* Desktop Deep Emerald Sidebar matching Screenshots */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 gtms-sidebar text-white">
        <div className="px-5 pt-5 pb-4">
          <div className="text-sm font-bold tracking-wider uppercase text-white">AL-BAHJAH GTMS</div>
          <div className="text-xs text-emerald-100/80 mt-0.5">Tata Kelola Organisasi</div>
        </div>

        <nav className="flex-1 px-2.5 py-2 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full text-left px-3.5 py-2.5 text-[13px] rounded-lg transition-colors whitespace-nowrap shrink-0 truncate cursor-pointer ${
                  active
                    ? 'bg-[#f6fbf7] text-[#115e2f] font-semibold shadow-sm'
                    : 'text-emerald-50/90 hover:bg-white/10 font-medium'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/15 space-y-3">
          <div>
            <div className="text-xs font-semibold text-white truncate">{currentUser.displayName}</div>
            <div className="text-[11px] text-emerald-100/80 truncate">
              {currentUser.role} · {currentUser.division}
            </div>
          </div>
          <button
            type="button"
            onClick={() => logoutSession()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] gtms-sidebar text-white h-full flex flex-col z-10">
            <div className="px-5 py-4 flex items-center justify-between border-b border-white/15">
              <div>
                <div className="text-sm font-bold tracking-wider uppercase">AL-BAHJAH GTMS</div>
                <div className="text-[11px] text-emerald-100/80">Tata Kelola Organisasi</div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-emerald-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 text-[13px] rounded-lg whitespace-nowrap truncate ${
                      active
                        ? 'bg-[#f6fbf7] text-[#115e2f] font-semibold'
                        : 'text-emerald-50/90 hover:bg-white/10 font-medium'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-white/15">
              <button
                type="button"
                onClick={() => logoutSession()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-white/10 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="gtms-surface border-b px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 gtms-surface-alt border rounded-lg"
              aria-label="Buka navigasi"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-medium truncate">
              Al-Bahjah Governance Task Management System
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className="w-7 h-7 rounded-full bg-[#e11d48] text-white text-xs font-bold flex items-center justify-center shrink-0"
              title={`${currentUser.displayName} (${currentUser.role})`}
            >
              {initialLetter}
            </div>
            <div className="hidden sm:block text-right">
              <div className="text-xs font-semibold whitespace-nowrap">{currentUser.displayName}</div>
              <div className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">{currentUser.role}</div>
            </div>
            <button
              type="button"
              onClick={handleQuickExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium gtms-surface-alt border rounded-lg hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              currentUser={currentUser}
              tasks={tasks}
              onNavigate={setActiveTab}
              onSeedSample={handleSeed}
              seeding={seeding}
            />
          )}
          {activeTab === 'control-center' && (
            <ControlCenterView tasks={tasks} onNavigate={setActiveTab} />
          )}
          {activeTab === 'tasks' && (
            <TasksView
              currentUser={currentUser}
              tasks={tasks}
              programs={programs}
              directives={directives}
              directory={directory}
              categories={categories}
              pageTitle="Matriks To Do List"
            />
          )}
          {activeTab === 'programs' && (
            <ProgramsView
              currentUser={currentUser}
              programs={programs}
              tasks={tasks}
              directory={directory}
            />
          )}
          {activeTab === 'div-sdm' && (
            <TasksView
              currentUser={currentUser}
              tasks={tasks}
              programs={programs}
              directives={directives}
              directory={directory}
              categories={categories}
              divisionScope="SDM dan Kepejuangan"
              pageTitle="Divisi SDM dan Kepejuangan"
            />
          )}
          {activeTab === 'div-hukum' && (
            <TasksView
              currentUser={currentUser}
              tasks={tasks}
              programs={programs}
              directives={directives}
              directory={directory}
              categories={categories}
              divisionScope="Hukum dan Legal"
              pageTitle="Divisi Hukum dan Legal"
            />
          )}
          {activeTab === 'directives' && (
            <DirectivesView
              currentUser={currentUser}
              directives={directives}
              directory={directory}
            />
          )}
          {activeTab === 'calendar' && (
            <CalendarTimelineView
              tasks={tasks}
              meetings={meetings}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'meetings' && (
            <MeetingsView currentUser={currentUser} meetings={meetings} />
          )}
          {activeTab === 'monitoring' && (
            <MonitoringView tasks={tasks} logs={logs} />
          )}
          {activeTab === 'reports' && (
            <ReportsView
              currentUser={currentUser}
              reports={reports}
              tasks={tasks}
            />
          )}
          {activeTab === 'documents' && (
            <DocumentsBackupView
              currentUser={currentUser}
              documents={documents}
              tasks={tasks}
              directives={directives}
              meetings={meetings}
            />
          )}
          {activeTab === 'admin' && (
            <AdminUsersView
              currentUser={currentUser}
              theme={theme}
              onThemeChanged={setTheme}
              categories={categories}
              programs={programs}
              directives={directives}
              tasks={tasks}
              meetings={meetings}
              reports={reports}
              documents={documents}
              allowedEmails={allowedEmails}
              userProfiles={userProfiles}
              connectionStatus={connectionStatus}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <GtmsApplication />
    </ErrorBoundary>
  );
}
