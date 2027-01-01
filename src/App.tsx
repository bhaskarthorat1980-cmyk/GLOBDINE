import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  Building2,
  FileSpreadsheet,
  Landmark,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  PiggyBank,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { DepositsView, LoansView } from './components/DepositsLoansView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LedgerView } from './components/LedgerView';
import { LoginView } from './components/LoginView';
import { MemberMobileApp } from './components/MemberMobileApp';
import { MembersView } from './components/MembersView';
import { RecoverySheetsView } from './components/RecoverySheetsView';
import { RolesView } from './components/RolesView';
import { SchemesView } from './components/SchemesView';
import { SocietiesView } from './components/SocietiesView';
import { WithdrawalsView } from './components/WithdrawalsView';
import { auth, googleProvider, testConnection } from './lib/firebase';
import {
  fetchWorkspaceData,
  initializeStarterSociety,
  resolveOrCreateUserProfile,
  updateUserPreferredLanguage,
  type WorkspaceData,
} from './services/db';
import type { UiLanguage, UserProfile } from './types/models';
import { LANGUAGE_LABELS, t } from './utils/i18n';

const EMPTY_DATA: WorkspaceData = {
  societies: [],
  branches: [],
  schemes: [],
  members: [],
  deposits: [],
  loans: [],
  loanApplications: [],
  withdrawalRequests: [],
  notifications: [],
  recoverySheets: [],
  transactions: [],
  roleAssignments: [],
};

type NavTab =
  | 'dashboard'
  | 'recovery'
  | 'societies'
  | 'schemes'
  | 'members'
  | 'deposits'
  | 'loans'
  | 'withdrawals'
  | 'ledger'
  | 'roles'
  | 'member_app';

function SocietyWorkspace() {
  const [lang, setLang] = useState<UiLanguage>(() => {
    const saved = localStorage.getItem('ges_lang');
    return saved === 'mr' || saved === 'hi' ? saved : 'en';
  });
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [data, setData] = useState<WorkspaceData>(EMPTY_DATA);
  const [loadingData, setLoadingData] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [initializing, setInitializing] = useState(false);
  const [authError, setAuthError] = useState('');
  const [dataError, setDataError] = useState('');

  const [activeSocietyId, setActiveSocietyId] = useState('');
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const changeLang = (next: UiLanguage) => {
    setLang(next);
    localStorage.setItem('ges_lang', next);
    if (profile?.uid) {
      void updateUserPreferredLanguage(profile.uid, next);
    }
  };

  const loadWorkspace = useCallback(async (userProfile: UserProfile) => {
    setLoadingData(true);
    setDataError('');
    try {
      const snapshot = await fetchWorkspaceData(userProfile);
      setData(snapshot);
      setActiveSocietyId((prev) => {
        if (prev && snapshot.societies.some((s) => s.id === prev)) return prev;
        return snapshot.societies[0]?.id || userProfile.societyId || '';
      });
    } catch (err) {
      setDataError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setProfile(null);
        setData(EMPTY_DATA);
        setAuthReady(true);
        return;
      }
      try {
        const resolved = await resolveOrCreateUserProfile();
        setProfile(resolved);
        if (resolved.role === 'member') {
          setActiveTab('member_app');
        } else if (resolved.role === 'branch_manager') {
          setActiveTab('recovery');
        }
        await loadWorkspace(resolved);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : String(err));
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [loadWorkspace]);

  const handleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : String(err));
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setProfile(null);
    setData(EMPTY_DATA);
    setActiveSocietyId('');
    setActiveTab('dashboard');
  };

  const handleInitializeStarter = async () => {
    if (!profile) return;
    setInitializing(true);
    setDataError('');
    try {
      await initializeStarterSociety();
      await loadWorkspace(profile);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : String(err));
    } finally {
      setInitializing(false);
    }
  };

  const refresh = useCallback(async () => {
    if (!profile) return;
    await loadWorkspace(profile);
  }, [profile, loadWorkspace]);

  const isSuperAdmin = profile?.role === 'super_admin';
  const isGovernanceRole =
    profile?.role === 'director' || profile?.role === 'secretary' || profile?.role === 'chairman';
  const canManageSociety = profile?.role === 'super_admin' || profile?.role === 'society_admin';
  const canApproveGovernance = canManageSociety || isGovernanceRole;
  const isBranchRole = profile?.role === 'branch_manager';
  const isMemberRole = profile?.role === 'member';

  const activeSociety = useMemo(
    () => data.societies.find((s) => s.id === activeSocietyId) || data.societies[0],
    [data.societies, activeSocietyId]
  );

  // Scoped records for the currently selected society (and branch if branch_manager)
  const scopedBranches = useMemo(() => {
    const bySoc = activeSociety ? data.branches.filter((b) => b.societyId === activeSociety.id) : data.branches;
    return isBranchRole && profile?.branchId ? bySoc.filter((b) => b.id === profile.branchId) : bySoc;
  }, [data.branches, activeSociety, isBranchRole, profile?.branchId]);

  const scopedSchemes = useMemo(
    () => (activeSociety ? data.schemes.filter((s) => s.societyId === activeSociety.id) : data.schemes),
    [data.schemes, activeSociety]
  );

  const scopedMembers = useMemo(
    () => (activeSociety ? data.members.filter((m) => m.societyId === activeSociety.id) : data.members),
    [data.members, activeSociety]
  );

  const scopedDeposits = useMemo(
    () => (activeSociety ? data.deposits.filter((d) => d.societyId === activeSociety.id) : data.deposits),
    [data.deposits, activeSociety]
  );

  const scopedLoans = useMemo(
    () => (activeSociety ? data.loans.filter((l) => l.societyId === activeSociety.id) : data.loans),
    [data.loans, activeSociety]
  );

  const scopedSheets = useMemo(
    () =>
      (activeSociety ? data.recoverySheets.filter((r) => r.societyId === activeSociety.id) : data.recoverySheets).sort(
        (a, b) => (b.recoveryMonth || '').localeCompare(a.recoveryMonth || '')
      ),
    [data.recoverySheets, activeSociety]
  );

  const scopedLoanApps = useMemo(
    () => (activeSociety ? data.loanApplications.filter((a) => a.societyId === activeSociety.id) : data.loanApplications),
    [data.loanApplications, activeSociety]
  );

  const scopedWithdrawals = useMemo(
    () =>
      activeSociety
        ? data.withdrawalRequests.filter((w) => w.societyId === activeSociety.id)
        : data.withdrawalRequests,
    [data.withdrawalRequests, activeSociety]
  );

  const scopedNotifications = useMemo(
    () => (activeSociety ? data.notifications.filter((n) => n.societyId === activeSociety.id) : data.notifications),
    [data.notifications, activeSociety]
  );

  const scopedTransactions = useMemo(
    () => (activeSociety ? data.transactions.filter((tx) => tx.societyId === activeSociety.id) : data.transactions),
    [data.transactions, activeSociety]
  );

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F8FA] text-sm text-slate-500">
        Loading Globedyne Employee Society...
      </div>
    );
  }

  if (!profile) {
    return (
      <LoginView
        lang={lang}
        onChangeLang={changeLang}
        onSignIn={handleSignIn}
        loading={signingIn}
        error={authError}
      />
    );
  }

  const navItems: { id: NavTab; label: string; icon: typeof LayoutDashboard; show: boolean }[] = [
    { id: 'dashboard', label: t(lang, 'navDashboard'), icon: LayoutDashboard, show: !isMemberRole },
    { id: 'recovery', label: t(lang, 'navRecovery'), icon: FileSpreadsheet, show: !isMemberRole },
    { id: 'societies', label: t(lang, 'navSocieties'), icon: Building2, show: canManageSociety },
    { id: 'schemes', label: t(lang, 'navSchemes'), icon: Layers, show: canApproveGovernance || isBranchRole },
    { id: 'members', label: t(lang, 'navMembers'), icon: Users, show: !isMemberRole },
    { id: 'deposits', label: t(lang, 'navDeposits'), icon: PiggyBank, show: !isMemberRole },
    { id: 'loans', label: t(lang, 'navLoans'), icon: Landmark, show: !isMemberRole },
    { id: 'withdrawals', label: t(lang, 'navWithdrawals'), icon: ReceiptText, show: !isMemberRole },
    { id: 'ledger', label: t(lang, 'navLedger'), icon: ReceiptText, show: !isMemberRole },
    { id: 'roles', label: t(lang, 'navRoles'), icon: ShieldCheck, show: isSuperAdmin },
    { id: 'member_app', label: t(lang, 'navMemberApp'), icon: Smartphone, show: true },
  ];

  const roleLabel =
    profile.role === 'super_admin'
      ? t(lang, 'roleSuperAdmin')
      : profile.role === 'society_admin'
        ? t(lang, 'roleSocietyAdmin')
        : profile.role === 'director'
          ? t(lang, 'roleDirector')
          : profile.role === 'secretary'
            ? t(lang, 'roleSecretary')
            : profile.role === 'chairman'
              ? t(lang, 'roleChairman')
              : profile.role === 'branch_manager'
                ? t(lang, 'roleBranchManager')
                : t(lang, 'roleMember');

  return (
    <div className="min-h-screen flex bg-[#F6F8FA]">
      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-[#0F2744] text-white shrink-0 no-print">
        <div className="px-5 py-5 border-b border-white/10">
          <div className="text-base font-bold tracking-tight leading-snug">
            {t(lang, 'appName')}
          </div>
          <div className="text-[11px] text-teal-200 mt-1">{roleLabel}</div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems
            .filter((it) => it.show)
            .map((it) => {
              const Icon = it.icon;
              const active = activeTab === it.id;
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => setActiveTab(it.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors text-left ${
                    active
                      ? 'bg-[#0F766E] text-white'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{it.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs">
          <div className="font-medium truncate">{profile.displayName}</div>
          <div className="text-[11px] text-slate-300 truncate mb-3">{profile.email}</div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            {t(lang, 'signOut')}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-64 max-w-[80vw] bg-[#0F2744] text-white flex flex-col z-10">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="text-sm font-bold truncate">{t(lang, 'appName')}</div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems
                .filter((it) => it.show)
                .map((it) => {
                  const Icon = it.icon;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(it.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium text-left ${
                        activeTab === it.id ? 'bg-[#0F766E] text-white' : 'text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{it.label}</span>
                    </button>
                  );
                })}
            </nav>
            <div className="p-4 border-t border-white/10">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white/10 text-xs font-medium"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t(lang, 'signOut')}
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 lg:px-6 py-3 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 text-slate-700"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            {data.societies.length > 0 && !isMemberRole ? (
              <select
                value={activeSociety?.id || ''}
                onChange={(e) => setActiveSocietyId(e.target.value)}
                className="px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg text-[#0F2744] max-w-[260px] truncate"
              >
                {data.societies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="text-sm font-semibold text-[#0F2744] truncate">
                {activeSociety?.name || t(lang, 'appName')}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg">
              {(['en', 'mr', 'hi'] as UiLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => changeLang(code)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    lang === code ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {LANGUAGE_LABELS[code]}
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {dataError ? (
            <div className="mb-4 px-4 py-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg no-print">
              {dataError}
            </div>
          ) : null}

          {loadingData && data.societies.length === 0 ? (
            <div className="py-16 text-center text-sm text-slate-500">Loading society records...</div>
          ) : null}

          {activeTab === 'dashboard' && !isMemberRole ? (
            <DashboardView
              lang={lang}
              societies={data.societies}
              branches={scopedBranches}
              members={scopedMembers}
              deposits={scopedDeposits}
              loans={scopedLoans}
              recoverySheets={scopedSheets}
              canManage={canManageSociety}
              onInitializeStarter={handleInitializeStarter}
              initializing={initializing}
              onNavigate={(tab) => setActiveTab(tab as NavTab)}
            />
          ) : null}

          {activeTab === 'societies' && canManageSociety ? (
            <SocietiesView
              lang={lang}
              societies={data.societies}
              branches={data.branches}
              activeSocietyId={activeSociety?.id || ''}
              onSelectSociety={setActiveSocietyId}
              canManage={canManageSociety}
              onRefresh={refresh}
            />
          ) : null}

          {activeTab === 'schemes' && (canApproveGovernance || isBranchRole) ? (
            <SchemesView
              lang={lang}
              societyId={activeSociety?.id || ''}
              schemes={scopedSchemes}
              canManage={canManageSociety}
              onRefresh={refresh}
            />
          ) : null}

          {activeTab === 'members' && !isMemberRole ? (
            <MembersView
              lang={lang}
              societyId={activeSociety?.id || ''}
              branches={scopedBranches}
              members={scopedMembers}
              canManage={canManageSociety}
              defaultSubscription={activeSociety?.defaultSubscriptionAmount || 1000}
              onRefresh={refresh}
              onOpenPassbook={(cid) => {
                setLedgerSearch(cid);
                setActiveTab('ledger');
              }}
            />
          ) : null}

          {activeTab === 'deposits' && !isMemberRole ? (
            <DepositsView
              lang={lang}
              societyId={activeSociety?.id || ''}
              members={scopedMembers}
              schemes={scopedSchemes}
              deposits={scopedDeposits}
              canManage={canManageSociety}
              onRefresh={refresh}
            />
          ) : null}

          {activeTab === 'loans' && !isMemberRole ? (
            <LoansView
              lang={lang}
              society={activeSociety}
              societyId={activeSociety?.id || ''}
              members={scopedMembers}
              schemes={scopedSchemes}
              loans={scopedLoans}
              loanApplications={scopedLoanApps}
              canManage={canManageSociety}
              userRole={profile.role}
              actorName={profile.displayName}
              onRefresh={refresh}
            />
          ) : null}

          {activeTab === 'withdrawals' && !isMemberRole ? (
            <WithdrawalsView
              lang={lang}
              societyId={activeSociety?.id || ''}
              members={scopedMembers}
              deposits={scopedDeposits}
              requests={scopedWithdrawals}
              canApprove={canApproveGovernance}
              actorName={profile.displayName}
              onRefresh={refresh}
            />
          ) : null}

          {activeTab === 'recovery' && !isMemberRole ? (
            <RecoverySheetsView
              lang={lang}
              society={activeSociety}
              branches={scopedBranches}
              members={scopedMembers}
              deposits={scopedDeposits}
              loans={scopedLoans}
              sheets={scopedSheets}
              isBranchRole={isBranchRole}
              canManageSociety={canManageSociety}
              onRefresh={refresh}
            />
          ) : null}

          {activeTab === 'ledger' && !isMemberRole ? (
            <LedgerView
              lang={lang}
              transactions={scopedTransactions}
              initialSearch={ledgerSearch}
            />
          ) : null}

          {activeTab === 'roles' && isSuperAdmin ? (
            <RolesView
              lang={lang}
              societies={data.societies}
              branches={data.branches}
              members={data.members}
              assignments={data.roleAssignments}
              onRefresh={refresh}
            />
          ) : null}

          {activeTab === 'member_app' ? (
            <MemberMobileApp
              lang={lang}
              society={activeSociety}
              branches={scopedBranches}
              members={scopedMembers}
              deposits={scopedDeposits}
              loans={scopedLoans}
              loanApplications={scopedLoanApps}
              withdrawalRequests={scopedWithdrawals}
              notifications={scopedNotifications}
              transactions={scopedTransactions}
              lockedMemberId={isMemberRole ? profile.memberId : undefined}
              onRefresh={refresh}
            />
          ) : null}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SocietyWorkspace />
    </ErrorBoundary>
  );
}
