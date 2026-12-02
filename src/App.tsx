/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { onAuthStateChanged, sendEmailVerification, signOut, type User } from 'firebase/auth';
import { Database, LogOut, MailCheck, RefreshCw, RotateCcw } from 'lucide-react';
import { auth, FIREBASE_CONFIG_META } from './firebase';
import { AuthGate, type PortalPreference } from './components/AuthGate';
import {
  BackofficeEnterprise,
  type HrmsWorkspaceData,
} from './components/backoffice/BackofficeEnterprise';
import { EmployeeFirebasePortal } from './components/EmployeeFirebasePortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { DEMO_PERSONAS, demoStore, type DemoPersona } from './services/demoSessionStore';
import {
  restoreMissingMasterSeed,
  subscribeHrmsWorkspace,
  syncAuthenticatedUserProfile,
} from './services/hrmsFirestore';
import type {
  AnnouncementRecord,
  AttendanceRecord,
  AuditLogRecord,
  CompanyRecord,
  DepartmentRecord,
  EmployeeRecord,
  LeaveBalanceRecord,
  LeaveRequestRecord,
  NotificationRecord,
  OvertimeRequestRecord,
  PayrollRunRecord,
  PayslipRecord,
  PerformanceReviewRecord,
  PositionRecord,
  SharedPhotoRecord,
  ShiftRecord,
  SystemSettingsRecord,
  UserAccountRecord,
  UserRole,
} from './types/hrms';

const PENDING_SANDBOX_ROLE_KEY = 'kerjapay_pending_sandbox_role';
const ACTIVE_SANDBOX_ROLE_KEY = 'kerjapay_active_sandbox_role';
const SANDBOX_ROLES: Array<{ role: UserRole; label: string; portal: PortalPreference }> = [
  { role: 'Super Admin', label: 'Super Admin', portal: 'backoffice' },
  { role: 'HR Admin', label: 'HR Admin', portal: 'backoffice' },
  { role: 'Management', label: 'Management', portal: 'backoffice' },
  { role: 'Supervisor', label: 'Supervisor', portal: 'backoffice' },
  { role: 'Employee', label: 'Karyawan (ESS)', portal: 'employee' },
];

const INITIAL_WORKSPACE: HrmsWorkspaceData = {
  users: [],
  employees: [],
  departments: [],
  positions: [],
  shifts: [],
  attendance: [],
  leaves: [],
  leaveBalances: [],
  overtime: [],
  payrollRuns: [],
  payslips: [],
  performance: [],
  announcements: [],
  auditLogs: [],
  sharedPhotos: [],
  hasPendingWrites: false,
};

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [demoPersona, setDemoPersona] = useState<DemoPersona | null>(() =>
    demoStore.getActivePersona()
  );
  const [userAccount, setUserAccount] = useState<UserAccountRecord | null>(null);
  const [linkedEmployee, setLinkedEmployee] = useState<EmployeeRecord | null>(null);
  const [portalPreference, setPortalPreference] = useState<PortalPreference>(
    () => demoStore.getActivePersona()?.portal || 'employee'
  );
  const [sandboxRole, setSandboxRole] = useState<UserRole | null>(() => {
    try {
      const saved = window.sessionStorage.getItem(ACTIVE_SANDBOX_ROLE_KEY);
      if (
        saved === 'Super Admin' ||
        saved === 'HR Admin' ||
        saved === 'Management' ||
        saved === 'Supervisor' ||
        saved === 'Employee'
      ) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const [sandboxNotice, setSandboxNotice] = useState<string | null>(null);
  const [seedingBusy, setSeedingBusy] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  const [workspace, setWorkspace] = useState<HrmsWorkspaceData>(INITIAL_WORKSPACE);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      setAuthError(null);

      if (!user) {
        setUserAccount(null);
        setLinkedEmployee(null);
        if (!demoStore.getActivePersona()) {
          setWorkspace(INITIAL_WORKSPACE);
          setNotifications([]);
        }
        setAuthReady(true);
        return;
      }

      // Real Firebase sign-in supersedes any active Demo Sandbox session.
      demoStore.logoutDemo();
      setDemoPersona(null);

      if (!user.emailVerified) {
        setUserAccount(null);
        setAuthReady(true);
        return;
      }

      setLoadingProfile(true);
      try {
        const res = await syncAuthenticatedUserProfile();
        setUserAccount(res.userAccount);
        setLinkedEmployee(res.employee);

        let pendingRole: UserRole | null = null;
        try {
          const rawPending = window.sessionStorage.getItem(PENDING_SANDBOX_ROLE_KEY);
          window.sessionStorage.removeItem(PENDING_SANDBOX_ROLE_KEY);
          if (
            rawPending === 'Super Admin' ||
            rawPending === 'HR Admin' ||
            rawPending === 'Management' ||
            rawPending === 'Supervisor' ||
            rawPending === 'Employee'
          ) {
            pendingRole = rawPending;
          }
        } catch {
          pendingRole = null;
        }

        if (pendingRole) {
          if (res.userAccount.role === 'Super Admin') {
            setSandboxRole(pendingRole);
            try {
              window.sessionStorage.setItem(ACTIVE_SANDBOX_ROLE_KEY, pendingRole);
            } catch {
              // ignore
            }
            setPortalPreference(pendingRole === 'Employee' ? 'employee' : 'backoffice');
            setSandboxNotice(null);
          } else if (pendingRole === 'Employee') {
            setSandboxRole(null);
            setPortalPreference('employee');
            setSandboxNotice(null);
          } else if (res.userAccount.role === pendingRole) {
            setSandboxRole(null);
            setPortalPreference('backoffice');
            setSandboxNotice(null);
          } else {
            setSandboxRole(null);
            setPortalPreference(res.userAccount.role === 'Employee' ? 'employee' : 'backoffice');
            setSandboxNotice(
              `Akun Anda terhubung online ke Cloud Firestore sebagai ${res.userAccount.role}. Peran Backoffice lain hanya dapat dibuka dari akun Super Admin atau melalui pengaturan RBAC.`
            );
          }
        } else if (res.userAccount.role === 'Employee') {
          setSandboxRole(null);
          setPortalPreference('employee');
        }
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Gagal memuat profil pengguna dari Firestore.'
        );
      } finally {
        setLoadingProfile(false);
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const isDemoSession = Boolean(demoPersona && !fbUser);
  const liveUserRecord = fbUser
    ? workspace.users.find((u) => u.uid === fbUser.uid)
    : undefined;
  const realRole = liveUserRecord?.role || userAccount?.role;
  const isRealSuperAdmin = !isDemoSession && realRole === 'Super Admin';
  const subscribedRole: UserRole | undefined = isDemoSession
    ? demoPersona?.userAccount.role
    : isRealSuperAdmin && sandboxRole
    ? sandboxRole
    : realRole;
  const subscribedUid: string | undefined = isDemoSession
    ? demoPersona?.userAccount.uid
    : fbUser?.uid;

  useEffect(() => {
    const isLiveAuth = Boolean(authReady && fbUser && fbUser.emailVerified && userAccount);
    if ((!isDemoSession && !isLiveAuth) || !subscribedRole || !subscribedUid) {
      return;
    }

    const unsubWorkspace = subscribeHrmsWorkspace(subscribedRole, subscribedUid, {
      onCompanies: (items: CompanyRecord[], pending: boolean) =>
        setWorkspace((prev) => ({ ...prev, company: items[0], hasPendingWrites: pending })),
      onSettings: (items: SystemSettingsRecord[]) =>
        setWorkspace((prev) => ({ ...prev, settings: items[0] })),
      onUsers: (items: UserAccountRecord[]) =>
        setWorkspace((prev) => ({ ...prev, users: items })),
      onEmployees: (items: EmployeeRecord[], pending: boolean) =>
        setWorkspace((prev) => ({ ...prev, employees: items, hasPendingWrites: pending })),
      onDepartments: (items: DepartmentRecord[]) =>
        setWorkspace((prev) => ({ ...prev, departments: items })),
      onPositions: (items: PositionRecord[]) =>
        setWorkspace((prev) => ({ ...prev, positions: items })),
      onShifts: (items: ShiftRecord[]) =>
        setWorkspace((prev) => ({ ...prev, shifts: items })),
      onAttendance: (items: AttendanceRecord[], pending: boolean) =>
        setWorkspace((prev) => ({ ...prev, attendance: items, hasPendingWrites: pending })),
      onLeaves: (items: LeaveRequestRecord[]) =>
        setWorkspace((prev) => ({ ...prev, leaves: items })),
      onLeaveBalances: (items: LeaveBalanceRecord[]) =>
        setWorkspace((prev) => ({ ...prev, leaveBalances: items })),
      onOvertime: (items: OvertimeRequestRecord[]) =>
        setWorkspace((prev) => ({ ...prev, overtime: items })),
      onPayrollRuns: (items: PayrollRunRecord[]) =>
        setWorkspace((prev) => ({ ...prev, payrollRuns: items })),
      onPayslips: (items: PayslipRecord[]) =>
        setWorkspace((prev) => ({ ...prev, payslips: items })),
      onPerformance: (items: PerformanceReviewRecord[]) =>
        setWorkspace((prev) => ({ ...prev, performance: items })),
      onAnnouncements: (items: AnnouncementRecord[]) =>
        setWorkspace((prev) => ({ ...prev, announcements: items })),
      onNotifications: (items: NotificationRecord[]) => setNotifications(items),
      onAuditLogs: (items: AuditLogRecord[]) =>
        setWorkspace((prev) => ({ ...prev, auditLogs: items })),
      onSharedPhotos: (items: SharedPhotoRecord[], pending: boolean) =>
        setWorkspace((prev) => ({ ...prev, sharedPhotos: items, hasPendingWrites: pending })),
      onSyncState: (meta) =>
        setWorkspace((prev) => ({
          ...prev,
          hasPendingWrites: meta.hasPendingWrites,
          lastSyncedAt: meta.lastSyncedAt,
        })),
    });

    return () => {
      unsubWorkspace();
    };
  }, [authReady, isDemoSession, fbUser, userAccount, subscribedRole, subscribedUid]);

  const handleDemoLogin = async (persona: DemoPersona) => {
    if (auth.currentUser) {
      await signOut(auth);
    }
    const active = demoStore.loginDemo(persona.id);
    setDemoPersona(active);
    setPortalPreference(active.portal);
    setSandboxRole(null);
    setSandboxNotice(null);
    setAuthError(null);
  };

  const handleSwitchDemoPersona = (persona: DemoPersona) => {
    const active = demoStore.loginDemo(persona.id);
    setDemoPersona(active);
    setPortalPreference(active.portal);
    setSandboxNotice(null);
  };

  const handleResetDemoData = async () => {
    setSeedingBusy(true);
    try {
      await demoStore.resetOnlineDemoData();
      setSandboxNotice('Data demo sandbox di server online berhasil direset ke kondisi awal.');
    } catch (err) {
      setSandboxNotice(
        err instanceof Error ? err.message : 'Gagal mereset data demo sandbox di server.'
      );
    } finally {
      setSeedingBusy(false);
    }
  };

  const handleSwitchSandboxRole = (targetRole: UserRole, targetPortal: PortalPreference) => {
    if (!isRealSuperAdmin) return;
    setSandboxRole(targetRole);
    setPortalPreference(targetPortal);
    setSandboxNotice(null);
    try {
      window.sessionStorage.setItem(ACTIVE_SANDBOX_ROLE_KEY, targetRole);
    } catch {
      // ignore
    }
  };

  const handleRestoreSeed = async () => {
    if (!fbUser || !isRealSuperAdmin) return;
    setSeedingBusy(true);
    try {
      const count = await restoreMissingMasterSeed(fbUser.uid, fbUser.email || '');
      setSandboxNotice(
        count > 0
          ? `${count} data master awal yang kosong berhasil dipulihkan ke Cloud Firestore.`
          : 'Semua data master awal sudah tersedia dan sinkron di Cloud Firestore.'
      );
    } catch (err) {
      setSandboxNotice(
        err instanceof Error ? err.message : 'Gagal menyinkronkan data awal ke Cloud Firestore.'
      );
    } finally {
      setSeedingBusy(false);
    }
  };

  const handleLogout = async () => {
    demoStore.logoutDemo();
    setDemoPersona(null);
    setSandboxRole(null);
    setSandboxNotice(null);
    try {
      window.sessionStorage.removeItem(PENDING_SANDBOX_ROLE_KEY);
      window.sessionStorage.removeItem(ACTIVE_SANDBOX_ROLE_KEY);
    } catch {
      // ignore
    }
    setWorkspace(INITIAL_WORKSPACE);
    setNotifications([]);
    if (auth.currentUser) {
      await signOut(auth);
    }
  };

  if (!authReady || loadingProfile) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl border border-slate-200 px-6 py-5 text-sm text-slate-700 flex items-center gap-3">
          <RefreshCw className="h-4 w-4 animate-spin text-emerald-700" />
          <span>Menghubungkan ke Cloud Firestore KerjaPay HRM...</span>
        </div>
      </div>
    );
  }

  if (fbUser && !fbUser.emailVerified) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <MailCheck className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">Verifikasi Alamat Email Diperlukan</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sesuai kebijakan keamanan Firestore, klik tautan verifikasi yang dikirim ke{' '}
            <strong>{fbUser.email}</strong> sebelum mengakses data perusahaan.
          </p>
          {verifyNotice && <p className="text-xs text-emerald-700">{verifyNotice}</p>}
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={async () => {
                await fbUser.reload();
                if (auth.currentUser?.emailVerified) {
                  window.location.reload();
                } else {
                  setVerifyNotice('Email belum terverifikasi. Periksa kotak masuk atau folder spam Anda.');
                }
              }}
              className="w-full min-h-[42px] rounded-xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Saya Sudah Verifikasi (Lanjutkan)
            </button>
            <button
              type="button"
              onClick={async () => {
                await sendEmailVerification(fbUser);
                setVerifyNotice('Email verifikasi baru telah dikirim.');
              }}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 text-xs font-medium text-slate-700"
            >
              Kirim Ulang Tautan Verifikasi
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full min-h-[38px] text-xs font-medium text-rose-700"
            >
              Keluar &amp; Gunakan Akun Lain
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeUid = isDemoSession ? demoPersona?.userAccount.uid || '' : fbUser?.uid || '';
  const baseAccount = isDemoSession
    ? workspace.users.find((u) => u.uid === activeUid) || demoPersona?.userAccount || null
    : (activeUid ? workspace.users.find((u) => u.uid === activeUid) : undefined) || userAccount;

  if (!baseAccount || !activeUid || (!isDemoSession && !fbUser)) {
    return (
      <AuthGate
        portalPreference={portalPreference}
        onPortalPreferenceChange={setPortalPreference}
        onDemoLogin={handleDemoLogin}
        authError={authError}
      />
    );
  }

  if (baseAccount.status !== 'active') {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h1 className="text-lg font-bold text-slate-900">Akun Dinonaktifkan</h1>
          <p className="text-sm text-slate-600">
            Akun Anda ({baseAccount.email}) sedang berstatus tidak aktif. Hubungi Super Admin untuk
            mengaktifkan akses kembali.
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full min-h-[42px] rounded-xl bg-slate-900 text-xs font-semibold text-white"
          >
            Keluar
          </button>
        </div>
      </div>
    );
  }

  const effectiveRole: UserRole =
    isRealSuperAdmin && sandboxRole ? sandboxRole : baseAccount.role;
  const activeAccount: UserAccountRecord = {
    ...baseAccount,
    role: effectiveRole,
  };

  const canOpenBackoffice =
    activeAccount.role === 'Super Admin' ||
    activeAccount.role === 'HR Admin' ||
    activeAccount.role === 'Management' ||
    activeAccount.role === 'Supervisor';

  const resolvedEmployee =
    workspace.employees.find(
      (e) => e.uid === activeUid || e.employeeId === activeAccount.employeeId
    ) || linkedEmployee;

  const onlineSandboxBar = isDemoSession ? (
    <div className="bg-emerald-950 text-emerald-50 border-b border-emerald-900 px-4 sm:px-6 py-2 text-xs">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Database className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span className="font-medium truncate">
            Sandbox Demo Online · Sinkron Real-Time Lintas Perangkat (Tanpa Email Pribadi) · Akun:{' '}
            <strong>{activeAccount.displayName}</strong> ({activeAccount.role})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {DEMO_PERSONAS.map((persona) => {
            const active = demoPersona?.id === persona.id;
            return (
              <button
                key={persona.id}
                type="button"
                onClick={() => handleSwitchDemoPersona(persona)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-emerald-900/70 text-emerald-100 hover:bg-emerald-800'
                }`}
              >
                {persona.label}
              </button>
            );
          })}
          <button
            type="button"
            disabled={seedingBusy}
            onClick={handleResetDemoData}
            className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-900/60 px-2.5 py-1 text-[11px] font-medium text-emerald-100 hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
          >
            <RotateCcw className={`h-3 w-3 ${seedingBusy ? 'animate-spin' : ''}`} />
            <span>{seedingBusy ? 'Mereset...' : 'Reset Data Demo'}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-700/70 bg-rose-950/60 px-2.5 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-900 whitespace-nowrap"
          >
            <LogOut className="h-3 w-3" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
      {sandboxNotice && (
        <div className="max-w-7xl mx-auto mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-emerald-900/80 px-3 py-1.5 text-[11px] text-emerald-100">
          <span>{sandboxNotice}</span>
          <button
            type="button"
            onClick={() => setSandboxNotice(null)}
            className="font-semibold underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}
    </div>
  ) : isRealSuperAdmin || sandboxNotice ? (
    <div className="bg-emerald-950 text-emerald-50 border-b border-emerald-900 px-4 sm:px-6 py-2 text-xs">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Database className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span className="font-medium truncate">
            Cloud Firestore ({FIREBASE_CONFIG_META.projectId}) · Peran Aktif:{' '}
            <strong>{activeAccount.role}</strong>
          </span>
        </div>

        {isRealSuperAdmin && (
          <div className="flex flex-wrap items-center gap-1.5">
            {SANDBOX_ROLES.map((item) => {
              const active = activeAccount.role === item.role;
              return (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => handleSwitchSandboxRole(item.role, item.portal)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-emerald-900/70 text-emerald-100 hover:bg-emerald-800'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            <button
              type="button"
              disabled={seedingBusy}
              onClick={handleRestoreSeed}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-700 bg-emerald-900/60 px-2.5 py-1 text-[11px] font-medium text-emerald-100 hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap"
            >
              <RotateCcw className={`h-3 w-3 ${seedingBusy ? 'animate-spin' : ''}`} />
              <span>{seedingBusy ? 'Memulihkan...' : 'Sinkronkan Data Awal'}</span>
            </button>
          </div>
        )}
      </div>
      {sandboxNotice && (
        <div className="max-w-7xl mx-auto mt-1.5 flex items-center justify-between gap-2 rounded-lg bg-emerald-900/80 px-3 py-1.5 text-[11px] text-emerald-100">
          <span>{sandboxNotice}</span>
          <button
            type="button"
            onClick={() => setSandboxNotice(null)}
            className="font-semibold underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}
    </div>
  ) : null;

  if (canOpenBackoffice && portalPreference === 'backoffice') {
    return (
      <>
        {onlineSandboxBar}
        <BackofficeEnterprise
          currentUser={activeAccount}
          data={workspace}
          onSwitchToEmployeePortal={() => setPortalPreference('employee')}
          onLogout={handleLogout}
        />
      </>
    );
  }

  const effectiveEmpId =
    resolvedEmployee?.employeeId ||
    activeAccount.employeeId ||
    `emp_${activeUid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 16)}`;

  return (
    <>
      {onlineSandboxBar}
      <EmployeeFirebasePortal
        currentUser={activeAccount}
        employee={resolvedEmployee}
        employees={workspace.employees}
        company={workspace.company}
        settings={workspace.settings}
        departments={workspace.departments}
        positions={workspace.positions}
        shifts={workspace.shifts}
        attendance={workspace.attendance}
        leaves={workspace.leaves.filter((l) => l.uid === activeUid || l.employeeId === effectiveEmpId)}
        leaveBalances={workspace.leaveBalances.filter((b) => b.uid === activeUid || b.employeeId === effectiveEmpId)}
        overtime={workspace.overtime.filter((o) => o.uid === activeUid || o.employeeId === effectiveEmpId)}
        payslips={workspace.payslips.filter((p) => p.uid === activeUid || p.employeeId === effectiveEmpId)}
        performance={workspace.performance.filter((r) => r.uid === activeUid || r.employeeId === effectiveEmpId)}
        announcements={workspace.announcements}
        notifications={notifications.filter((n) => n.recipientUid === activeUid)}
        sharedPhotos={workspace.sharedPhotos}
        hasPendingWrites={workspace.hasPendingWrites}
        lastSyncedAt={workspace.lastSyncedAt}
        isDemoMode={false}
        canOpenBackoffice={canOpenBackoffice}
        onSwitchToBackoffice={() => setPortalPreference('backoffice')}
        onLogout={handleLogout}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <OfflineIndicator />
      <AppContent />
    </ErrorBoundary>
  );
}
