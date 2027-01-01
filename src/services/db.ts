import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type {
  Branch,
  Deposit,
  LedgerTransaction,
  Loan,
  LoanApplication,
  Member,
  MemberNotification,
  PaymentMode,
  RecoveryItem,
  RecoverySheet,
  RoleAssignment,
  Scheme,
  Society,
  SocietyLoanRules,
  UiLanguage,
  UserProfile,
  WithdrawalRequest,
} from '../types/models';
import { ensureEnglishText, sanitizeCode } from '../utils/englishGuard';
import {
  addMonthsISO,
  calculateDateExactLoanInterest,
  calculateFDMaturity,
  calculateLoanEMI,
  calculatePrematureDepositWithdrawal,
  calculateRDMaturity,
  currentMonthISO,
  DEFAULT_MCS_LOAN_RULES,
  formatGlAccountNo,
  roundMoney,
  todayISO,
} from '../utils/finance';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in first.');
  return uid;
}

export async function resolveOrCreateUserProfile(): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Authentication required.');
  }
  const email = user.email.toLowerCase();
  const displayName = (user.displayName || email.split('@')[0]).replace(/[^\x20-\x7E]/g, '').trim() || 'Society User';
  const ref = doc(db, 'users', user.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
  }

  const isSuperAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  let invite: RoleAssignment | null = null;
  if (!isSuperAdmin) {
    try {
      const q = query(collection(db, 'role_assignments'), where('email', '==', email), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const d = snap.docs[0];
        invite = { id: d.id, ...(d.data() as Omit<RoleAssignment, 'id'>) };
      }
    } catch {
      // ignore
    }
  }

  if (existingSnap && existingSnap.exists()) {
    const data = existingSnap.data() as Omit<UserProfile, 'id'>;
    return {
      id: existingSnap.id,
      ...data,
      role: isSuperAdmin ? 'super_admin' : invite?.role || data.role,
      societyId: invite?.societyId || data.societyId,
      branchId: invite?.branchId || data.branchId,
      memberId: invite?.memberId || data.memberId,
      customerId: invite?.customerId || data.customerId,
    };
  }

  const payload = {
    uid: user.uid,
    email,
    displayName,
    role: isSuperAdmin ? 'super_admin' : 'member',
    preferredLanguage: 'en' as UiLanguage,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}`);
  }

  return {
    id: user.uid,
    uid: user.uid,
    email,
    displayName,
    role: isSuperAdmin ? 'super_admin' : invite?.role || 'member',
    societyId: invite?.societyId,
    branchId: invite?.branchId,
    memberId: invite?.memberId,
    customerId: invite?.customerId,
    preferredLanguage: 'en',
  };
}

export async function updateUserPreferredLanguage(uid: string, lang: UiLanguage): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferredLanguage: lang,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal preference update
  }
}

export interface WorkspaceData {
  societies: Society[];
  branches: Branch[];
  schemes: Scheme[];
  members: Member[];
  deposits: Deposit[];
  loans: Loan[];
  loanApplications: LoanApplication[];
  withdrawalRequests: WithdrawalRequest[];
  notifications: MemberNotification[];
  recoverySheets: RecoverySheet[];
  transactions: LedgerTransaction[];
  roleAssignments: RoleAssignment[];
}

function normalizeSociety(raw: Record<string, unknown> & { id: string }): Society {
  return {
    ...(raw as unknown as Society),
    headOfficeEmail: (raw.headOfficeEmail as string) || (raw.email as string) || '',
    savingsInterestRate: Number(raw.savingsInterestRate ?? 4),
    memberSeq: Number(raw.memberSeq ?? 1001),
    shareGlCode: Number(raw.shareGlCode ?? 1),
    savingsGlCode: Number(raw.savingsGlCode ?? 2),
    loanRules: (raw.loanRules as SocietyLoanRules) || DEFAULT_MCS_LOAN_RULES,
  };
}

function normalizeScheme(raw: Record<string, unknown> & { id: string }): Scheme {
  const st = (raw.schemeType as Scheme['schemeType']) || 'loan';
  return {
    ...(raw as unknown as Scheme),
    glCode: Number(raw.glCode ?? (st === 'fd' ? 8 : st === 'rd' ? 9 : st === 'savings' ? 2 : st === 'share' ? 1 : 15)),
    nextSeq: Number(raw.nextSeq ?? 1),
    prematureInterestRate: Number(raw.prematureInterestRate ?? Math.max(0, Number(raw.interestRate || 0) - 2)),
    minLockInMonths: Number(raw.minLockInMonths ?? Math.min(12, Number(raw.tenureMonths || 12))),
  };
}

function normalizeMember(raw: Record<string, unknown> & { id: string }): Member {
  const cid = String(raw.customerId || '');
  return {
    ...(raw as unknown as Member),
    shareAccountNo: (raw.shareAccountNo as string) || cid,
    savingsAccountNo: (raw.savingsAccountNo as string) || cid,
    retirementDate: (raw.retirementDate as string) || addMonthsISO(String(raw.joiningDate || todayISO()), 180),
    otherDeductions: Number(raw.otherDeductions ?? 0),
    savingsBalance: Number(raw.savingsBalance ?? 0),
    aadhaarVerified: Boolean(raw.aadhaarVerified),
    panVerified: Boolean(raw.panVerified),
    nomineeAadhaarVerified: Boolean(raw.nomineeAadhaarVerified),
  };
}

function normalizeDeposit(raw: Record<string, unknown> & { id: string }): Deposit {
  return {
    ...(raw as unknown as Deposit),
    glCode: Number(raw.glCode ?? (raw.depositType === 'rd' ? 9 : 8)),
    seqNo: Number(raw.seqNo ?? 1),
    prematureInterestRate: Number(raw.prematureInterestRate ?? Math.max(0, Number(raw.interestRate || 0) - 2)),
    minLockInMonths: Number(raw.minLockInMonths ?? Math.min(12, Number(raw.tenureMonths || 12))),
  };
}

function normalizeLoan(raw: Record<string, unknown> & { id: string }): Loan {
  return {
    ...(raw as unknown as Loan),
    glCode: Number(raw.glCode ?? 15),
    seqNo: Number(raw.seqNo ?? 1),
  };
}

export async function fetchWorkspaceData(profile: UserProfile): Promise<WorkspaceData> {
  const isSuper = profile.role === 'super_admin';
  const isGov = ['society_admin', 'director', 'secretary', 'chairman'].includes(profile.role) && !!profile.societyId;
  const isBranch = profile.role === 'branch_manager' && !!profile.branchId;
  const isMember = profile.role === 'member' && !!profile.memberId;

  const empty: WorkspaceData = {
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

  if (!isSuper && !isGov && !isBranch && !isMember) {
    return empty;
  }

  const safeList = async <T extends { id: string }>(
    colName: string,
    constraints: ReturnType<typeof where>[]
  ): Promise<T[]> => {
    try {
      const q = query(collection(db, colName), ...constraints, limit(200));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as unknown as T[];
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
  };

  const optionalList = async <T extends { id: string }>(
    colName: string,
    constraints: ReturnType<typeof where>[]
  ): Promise<T[]> => {
    try {
      const q = query(collection(db, colName), ...constraints, limit(200));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as unknown as T[];
    } catch {
      return [];
    }
  };

  if (isSuper) {
    const [
      societies,
      branches,
      schemes,
      members,
      deposits,
      loans,
      loanApplications,
      withdrawalRequests,
      notifications,
      recoverySheets,
      transactions,
      roleAssignments,
    ] = await Promise.all([
      safeList<Record<string, unknown> & { id: string }>('societies', []),
      safeList<Branch>('branches', []),
      safeList<Record<string, unknown> & { id: string }>('schemes', []),
      safeList<Record<string, unknown> & { id: string }>('members', []),
      safeList<Record<string, unknown> & { id: string }>('deposits', []),
      safeList<Record<string, unknown> & { id: string }>('loans', []),
      optionalList<LoanApplication>('loan_applications', []),
      optionalList<WithdrawalRequest>('withdrawal_requests', []),
      optionalList<MemberNotification>('member_notifications', []),
      safeList<RecoverySheet>('recovery_sheets', []),
      safeList<LedgerTransaction>('transactions', []),
      safeList<RoleAssignment>('role_assignments', []),
    ]);
    return {
      societies: societies.map(normalizeSociety),
      branches,
      schemes: schemes.map(normalizeScheme),
      members: members.map(normalizeMember),
      deposits: deposits.map(normalizeDeposit),
      loans: loans.map(normalizeLoan),
      loanApplications,
      withdrawalRequests,
      notifications,
      recoverySheets,
      transactions,
      roleAssignments,
    };
  }

  if (isGov && profile.societyId) {
    const s = where('societyId', '==', profile.societyId);
    const [branches, schemes, members, deposits, loans, loanApplications, withdrawalRequests, notifications, recoverySheets, transactions] =
      await Promise.all([
        safeList<Branch>('branches', [s]),
        safeList<Record<string, unknown> & { id: string }>('schemes', [s]),
        safeList<Record<string, unknown> & { id: string }>('members', [s]),
        safeList<Record<string, unknown> & { id: string }>('deposits', [s]),
        safeList<Record<string, unknown> & { id: string }>('loans', [s]),
        optionalList<LoanApplication>('loan_applications', [s]),
        optionalList<WithdrawalRequest>('withdrawal_requests', [s]),
        optionalList<MemberNotification>('member_notifications', [s]),
        safeList<RecoverySheet>('recovery_sheets', [s]),
        safeList<LedgerTransaction>('transactions', [s]),
      ]);
    let societies: Society[] = [];
    try {
      const socDoc = await getDoc(doc(db, 'societies', profile.societyId));
      if (socDoc.exists()) {
        societies = [normalizeSociety({ id: socDoc.id, ...(socDoc.data() as Record<string, unknown>) })];
      }
    } catch {
      // ignore
    }
    return {
      societies,
      branches,
      schemes: schemes.map(normalizeScheme),
      members: members.map(normalizeMember),
      deposits: deposits.map(normalizeDeposit),
      loans: loans.map(normalizeLoan),
      loanApplications,
      withdrawalRequests,
      notifications,
      recoverySheets,
      transactions,
      roleAssignments: [],
    };
  }

  if (isBranch && profile.branchId && profile.societyId) {
    const b = where('branchId', '==', profile.branchId);
    const s = where('societyId', '==', profile.societyId);
    const [branches, schemes, members, deposits, loans, loanApplications, withdrawalRequests, recoverySheets, transactions] =
      await Promise.all([
        safeList<Branch>('branches', [s]),
        safeList<Record<string, unknown> & { id: string }>('schemes', [s]),
        safeList<Record<string, unknown> & { id: string }>('members', [b]),
        safeList<Record<string, unknown> & { id: string }>('deposits', [b]),
        safeList<Record<string, unknown> & { id: string }>('loans', [b]),
        optionalList<LoanApplication>('loan_applications', [b]),
        optionalList<WithdrawalRequest>('withdrawal_requests', [b]),
        safeList<RecoverySheet>('recovery_sheets', [b]),
        safeList<LedgerTransaction>('transactions', [b]),
      ]);
    let societies: Society[] = [];
    try {
      const socDoc = await getDoc(doc(db, 'societies', profile.societyId));
      if (socDoc.exists()) {
        societies = [normalizeSociety({ id: socDoc.id, ...(socDoc.data() as Record<string, unknown>) })];
      }
    } catch {
      // ignore
    }
    return {
      societies,
      branches,
      schemes: schemes.map(normalizeScheme),
      members: members.map(normalizeMember),
      deposits: deposits.map(normalizeDeposit),
      loans: loans.map(normalizeLoan),
      loanApplications,
      withdrawalRequests,
      notifications: [],
      recoverySheets,
      transactions,
      roleAssignments: [],
    };
  }

  if (isMember && profile.memberId) {
    const m = where('memberId', '==', profile.memberId);
    const [deposits, loans, loanApplications, withdrawalRequests, notifications, transactions] = await Promise.all([
      safeList<Record<string, unknown> & { id: string }>('deposits', [m]),
      safeList<Record<string, unknown> & { id: string }>('loans', [m]),
      optionalList<LoanApplication>('loan_applications', [m]),
      optionalList<WithdrawalRequest>('withdrawal_requests', [m]),
      optionalList<MemberNotification>('member_notifications', [m]),
      safeList<LedgerTransaction>('transactions', [m]),
    ]);
    let members: Member[] = [];
    let societies: Society[] = [];
    let branches: Branch[] = [];
    try {
      const mDoc = await getDoc(doc(db, 'members', profile.memberId));
      if (mDoc.exists()) members = [normalizeMember({ id: mDoc.id, ...(mDoc.data() as Record<string, unknown>) })];
      if (profile.societyId) {
        const socDoc = await getDoc(doc(db, 'societies', profile.societyId));
        if (socDoc.exists()) societies = [normalizeSociety({ id: socDoc.id, ...(socDoc.data() as Record<string, unknown>) })];
      }
      if (profile.branchId) {
        const bDoc = await getDoc(doc(db, 'branches', profile.branchId));
        if (bDoc.exists()) branches = [{ id: bDoc.id, ...(bDoc.data() as Omit<Branch, 'id'>) }];
      }
    } catch {
      // ignore
    }
    return {
      societies,
      branches,
      schemes: [],
      members,
      deposits: deposits.map(normalizeDeposit),
      loans: loans.map(normalizeLoan),
      loanApplications,
      withdrawalRequests,
      notifications,
      recoverySheets: [],
      transactions,
      roleAssignments: [],
    };
  }

  return empty;
}

export async function fetchRecoveryItems(sheetId: string): Promise<RecoveryItem[]> {
  const path = `recovery_sheets/${sheetId}/items`;
  try {
    const q = query(collection(db, 'recovery_sheets', sheetId, 'items'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RecoveryItem, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSociety(input: {
  code: string;
  name: string;
  registrationNo: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  headOfficeEmail?: string;
  defaultSubscriptionAmount: number;
  dividendRate: number;
  savingsInterestRate?: number;
  shareGlCode?: number;
  savingsGlCode?: number;
}): Promise<Society> {
  const ownerId = requireUid();
  const id = makeId('soc');
  const code = sanitizeCode(input.code) || `SOC${Math.floor(Math.random() * 900 + 100)}`;
  const email = ensureEnglishText(input.email || '', 'Email').toLowerCase();
  const payload = {
    code,
    name: ensureEnglishText(input.name, 'Society Name'),
    registrationNo: ensureEnglishText(input.registrationNo || '', 'Registration No'),
    city: ensureEnglishText(input.city, 'City'),
    state: ensureEnglishText(input.state, 'State'),
    phone: ensureEnglishText(input.phone || '', 'Phone'),
    email,
    headOfficeEmail: ensureEnglishText(input.headOfficeEmail || email, 'Head Office Email').toLowerCase(),
    defaultSubscriptionAmount: roundMoney(Number(input.defaultSubscriptionAmount) || 500),
    dividendRate: roundMoney(Number(input.dividendRate) || 0),
    savingsInterestRate: roundMoney(Number(input.savingsInterestRate ?? 4)),
    memberSeq: 1001,
    shareGlCode: Math.max(1, Math.round(Number(input.shareGlCode ?? 1))),
    savingsGlCode: Math.max(1, Math.round(Number(input.savingsGlCode ?? 2))),
    loanRules: DEFAULT_MCS_LOAN_RULES,
    status: 'active' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'societies', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `societies/${id}`);
  }
  return { id, ...payload };
}

export async function updateSocietyLoanRules(societyId: string, rules: SocietyLoanRules): Promise<void> {
  try {
    await updateDoc(doc(db, 'societies', societyId), {
      loanRules: rules,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `societies/${societyId}`);
  }
}

export async function createBranch(input: {
  societyId: string;
  code: string;
  name: string;
  city: string;
  payrollOfficerName: string;
  payrollEmail: string;
  managerEmail: string;
  phone: string;
}): Promise<Branch> {
  const ownerId = requireUid();
  const id = makeId('br');
  const code = sanitizeCode(input.code) || `BR${Math.floor(Math.random() * 900 + 100)}`;
  const payload = {
    societyId: input.societyId,
    code,
    name: ensureEnglishText(input.name, 'Branch Name'),
    city: ensureEnglishText(input.city, 'City'),
    payrollOfficerName: ensureEnglishText(input.payrollOfficerName || '', 'Payroll Officer'),
    payrollEmail: ensureEnglishText(input.payrollEmail || '', 'Payroll Email'),
    managerEmail: ensureEnglishText(input.managerEmail || '', 'Manager Email').toLowerCase(),
    phone: ensureEnglishText(input.phone || '', 'Phone'),
    status: 'active' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'branches', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `branches/${id}`);
  }
  return { id, ...payload };
}

export async function createScheme(
  input: Omit<Scheme, 'id' | 'ownerId' | 'status' | 'createdAt' | 'updatedAt' | 'nextSeq'>
): Promise<Scheme> {
  const ownerId = requireUid();
  const id = makeId('sch');
  const code = sanitizeCode(input.code) || `SCH${Math.floor(Math.random() * 900 + 100)}`;
  const payload = {
    societyId: input.societyId,
    code,
    glCode: Math.max(1, Math.round(Number(input.glCode || 1))),
    nextSeq: 1,
    name: ensureEnglishText(input.name, 'Scheme Name'),
    schemeType: input.schemeType,
    interestRate: roundMoney(Number(input.interestRate)),
    prematureInterestRate: roundMoney(Number(input.prematureInterestRate ?? Math.max(0, input.interestRate - 2))),
    minLockInMonths: Math.max(0, Math.round(Number(input.minLockInMonths ?? 12))),
    tenureMonths: Math.max(1, Math.round(Number(input.tenureMonths))),
    minAmount: roundMoney(Number(input.minAmount)),
    maxAmount: roundMoney(Number(input.maxAmount)),
    calculationMethod: input.calculationMethod,
    penaltyRate: roundMoney(Number(input.penaltyRate) || 0),
    status: 'active' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'schemes', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `schemes/${id}`);
  }
  return { id, ...payload };
}

export async function createMember(input: {
  societyId: string;
  branchId: string;
  customerId: string;
  empCode: string;
  fullName: string;
  dob?: string;
  gender?: string;
  address?: string;
  designation: string;
  department: string;
  phone: string;
  email: string;
  joiningDate: string;
  retirementDate?: string;
  monthlySalary: number;
  otherDeductions?: number;
  monthlySubscription: number;
  shareBalance: number;
  savingsBalance?: number;
  aadhaarLast4?: string;
  panNumber?: string;
  aadhaarVerified?: boolean;
  panVerified?: boolean;
  nomineeName: string;
  nomineeRelation: string;
  nomineeDob?: string;
  nomineeAadhaarLast4?: string;
  nomineeAadhaarVerified?: boolean;
  bankAccountNo: string;
  bankIfsc: string;
}): Promise<Member> {
  const ownerId = requireUid();
  const id = makeId('mem');
  const customerId = sanitizeCode(input.customerId) || `CUST${Math.floor(10000 + Math.random() * 90000)}`;
  const joiningDate = input.joiningDate || todayISO();
  const payload = {
    societyId: input.societyId,
    branchId: input.branchId,
    customerId,
    shareAccountNo: customerId,
    savingsAccountNo: customerId,
    empCode: ensureEnglishText(input.empCode, 'Employee Code'),
    fullName: ensureEnglishText(input.fullName, 'Full Name'),
    dob: input.dob || '',
    gender: ensureEnglishText(input.gender || '', 'Gender'),
    address: ensureEnglishText(input.address || '', 'Address'),
    designation: ensureEnglishText(input.designation || '', 'Designation'),
    department: ensureEnglishText(input.department || '', 'Department'),
    phone: ensureEnglishText(input.phone || '', 'Phone'),
    email: ensureEnglishText(input.email || '', 'Email').toLowerCase(),
    joiningDate,
    retirementDate: input.retirementDate || addMonthsISO(joiningDate, 180),
    monthlySalary: roundMoney(Number(input.monthlySalary) || 0),
    otherDeductions: roundMoney(Number(input.otherDeductions) || 0),
    monthlySubscription: roundMoney(Number(input.monthlySubscription) || 0),
    shareBalance: roundMoney(Number(input.shareBalance) || 0),
    savingsBalance: roundMoney(Number(input.savingsBalance) || 0),
    aadhaarLast4: ensureEnglishText(input.aadhaarLast4 || '', 'Aadhaar Last 4'),
    panNumber: ensureEnglishText(input.panNumber || '', 'PAN Number').toUpperCase(),
    aadhaarVerified: Boolean(input.aadhaarVerified),
    panVerified: Boolean(input.panVerified),
    nomineeName: ensureEnglishText(input.nomineeName || '', 'Nominee Name'),
    nomineeRelation: ensureEnglishText(input.nomineeRelation || '', 'Nominee Relation'),
    nomineeDob: input.nomineeDob || '',
    nomineeAadhaarLast4: ensureEnglishText(input.nomineeAadhaarLast4 || '', 'Nominee Aadhaar'),
    nomineeAadhaarVerified: Boolean(input.nomineeAadhaarVerified),
    bankAccountNo: ensureEnglishText(input.bankAccountNo || '', 'Bank Account No'),
    bankIfsc: ensureEnglishText(input.bankIfsc || '', 'Bank IFSC').toUpperCase(),
    status: 'active' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'members', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `members/${id}`);
  }
  return { id, ...payload };
}

export async function openDepositAccount(input: {
  societyId: string;
  member: Member;
  scheme: Scheme;
  accountNo: string;
  amount: number;
  startDate: string;
}): Promise<Deposit> {
  const ownerId = requireUid();
  const id = makeId('dep');
  const depositType = input.scheme.schemeType === 'fd' ? 'fd' : 'rd';
  const startDate = input.startDate || todayISO();
  const maturityDate = addMonthsISO(startDate, input.scheme.tenureMonths);
  const amount = roundMoney(Number(input.amount));
  const maturityAmount =
    depositType === 'fd'
      ? calculateFDMaturity(amount, input.scheme.interestRate, input.scheme.tenureMonths, input.scheme.calculationMethod)
      : calculateRDMaturity(amount, input.scheme.interestRate, input.scheme.tenureMonths, input.scheme.calculationMethod);
  const seqNo = input.scheme.nextSeq || 1;
  const glCode = input.scheme.glCode || (depositType === 'fd' ? 8 : 9);
  const accountNo = sanitizeCode(input.accountNo) || formatGlAccountNo(glCode, seqNo);

  const payload = {
    societyId: input.societyId,
    branchId: input.member.branchId,
    memberId: input.member.id,
    customerId: input.member.customerId,
    memberName: ensureEnglishText(input.member.fullName, 'Member Name'),
    accountNo,
    glCode,
    seqNo,
    schemeId: input.scheme.id,
    schemeName: ensureEnglishText(input.scheme.name, 'Scheme Name'),
    depositType: depositType as 'fd' | 'rd',
    principalAmount: depositType === 'fd' ? amount : 0,
    monthlyInstallment: depositType === 'rd' ? amount : 0,
    interestRate: input.scheme.interestRate,
    prematureInterestRate: input.scheme.prematureInterestRate ?? Math.max(0, input.scheme.interestRate - 2),
    minLockInMonths: input.scheme.minLockInMonths ?? Math.min(12, input.scheme.tenureMonths),
    tenureMonths: input.scheme.tenureMonths,
    startDate,
    maturityDate,
    maturityAmount,
    balance: depositType === 'fd' ? amount : 0,
    accruedInterest: 0,
    lastPostedDate: startDate,
    status: 'active' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'deposits', id), payload);
  batch.update(doc(db, 'schemes', input.scheme.id), {
    nextSeq: seqNo + 1,
    updatedAt: serverTimestamp(),
  });
  if (depositType === 'fd' && amount > 0) {
    batch.set(doc(db, 'transactions', makeId('txn')), {
      societyId: input.societyId,
      branchId: input.member.branchId,
      memberId: input.member.id,
      customerId: input.member.customerId,
      memberName: payload.memberName,
      accountRef: accountNo,
      txnType: 'fd_opening',
      direction: 'credit',
      amount,
      postingDate: startDate,
      effectiveMonth: startDate.slice(0, 7),
      description: `FD Opened (${accountNo}) under ${payload.schemeName}`,
      balanceAfter: amount,
      ownerId,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `deposits/${id}`);
  }
  return { id, ...payload };
}

export async function sanctionLoan(input: {
  societyId: string;
  member: Member;
  scheme: Scheme;
  loanNo: string;
  sanctionedAmount: number;
  tenureMonths: number;
  disbursementDate: string;
  guarantor1MemberId?: string;
  guarantor1Name: string;
  guarantor2MemberId?: string;
  guarantor2Name: string;
  meetingDate?: string;
  resolutionNo?: string;
}): Promise<Loan> {
  const ownerId = requireUid();
  const id = makeId('ln');
  const amount = roundMoney(Number(input.sanctionedAmount));
  const tenure = Math.max(1, Math.round(Number(input.tenureMonths) || input.scheme.tenureMonths));
  const method: 'reducing' | 'flat' = input.scheme.calculationMethod === 'flat' ? 'flat' : 'reducing';
  const emiInfo = calculateLoanEMI(amount, input.scheme.interestRate, tenure, method);
  const seqNo = input.scheme.nextSeq || 1;
  const glCode = input.scheme.glCode || 15;
  const loanNo = sanitizeCode(input.loanNo) || formatGlAccountNo(glCode, seqNo);
  const disbursementDate = input.disbursementDate || todayISO();

  const payload = {
    societyId: input.societyId,
    branchId: input.member.branchId,
    memberId: input.member.id,
    customerId: input.member.customerId,
    memberName: ensureEnglishText(input.member.fullName, 'Member Name'),
    loanNo,
    glCode,
    seqNo,
    schemeId: input.scheme.id,
    schemeName: ensureEnglishText(input.scheme.name, 'Scheme Name'),
    sanctionedAmount: amount,
    outstandingPrincipal: amount,
    interestRate: input.scheme.interestRate,
    calculationMethod: method,
    tenureMonths: tenure,
    emiAmount: emiInfo.emi,
    monthlyPrincipal: emiInfo.firstMonthPrincipal,
    monthlyInterest: emiInfo.firstMonthInterest,
    disbursementDate,
    lastInterestDate: disbursementDate,
    accruedInterest: 0,
    guarantor1MemberId: input.guarantor1MemberId || '',
    guarantor1Name: ensureEnglishText(input.guarantor1Name || '', 'Guarantor 1'),
    guarantor2MemberId: input.guarantor2MemberId || '',
    guarantor2Name: ensureEnglishText(input.guarantor2Name || '', 'Guarantor 2'),
    meetingDate: input.meetingDate || '',
    resolutionNo: ensureEnglishText(input.resolutionNo || '', 'Resolution No'),
    status: 'active' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(doc(db, 'loans', id), payload);
  batch.update(doc(db, 'schemes', input.scheme.id), {
    nextSeq: seqNo + 1,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'transactions', makeId('txn')), {
    societyId: input.societyId,
    branchId: input.member.branchId,
    memberId: input.member.id,
    customerId: input.member.customerId,
    memberName: payload.memberName,
    accountRef: loanNo,
    txnType: 'loan_disbursement',
    direction: 'debit',
    amount,
    principalPortion: amount,
    interestPortion: 0,
    postingDate: disbursementDate,
    effectiveMonth: disbursementDate.slice(0, 7),
    description: `Loan Disbursed (${loanNo}) under ${payload.schemeName}`,
    balanceAfter: amount,
    ownerId,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `loans/${id}`);
  }
  return { id, ...payload };
}

// --- Online Loan Application & Approval Workflow ---
export async function submitLoanApplication(input: {
  societyId: string;
  member: Member;
  scheme: Scheme;
  requestedAmount: number;
  tenureMonths: number;
  purpose: string;
  requestDate: string;
  guarantor1: Member;
  guarantor2: Member;
}): Promise<LoanApplication> {
  const ownerId = requireUid();
  const id = makeId('la');
  const method: 'reducing' | 'flat' = input.scheme.calculationMethod === 'flat' ? 'flat' : 'reducing';
  const emiInfo = calculateLoanEMI(input.requestedAmount, input.scheme.interestRate, input.tenureMonths, method);
  const payload = {
    societyId: input.societyId,
    branchId: input.member.branchId,
    memberId: input.member.id,
    customerId: input.member.customerId,
    memberName: input.member.fullName,
    schemeId: input.scheme.id,
    schemeName: input.scheme.name,
    glCode: input.scheme.glCode || 15,
    requestedAmount: roundMoney(input.requestedAmount),
    tenureMonths: Math.max(1, Math.round(input.tenureMonths)),
    estimatedEmi: emiInfo.emi,
    interestRate: input.scheme.interestRate,
    calculationMethod: method,
    purpose: ensureEnglishText(input.purpose || 'Personal Need', 'Purpose'),
    requestDate: input.requestDate || todayISO(),
    status: 'pending_guarantors' as const,
    guarantor1Id: input.guarantor1.id,
    guarantor1Name: input.guarantor1.fullName,
    guarantor1CustomerId: input.guarantor1.customerId,
    guarantor1Status: 'pending' as const,
    guarantor2Id: input.guarantor2.id,
    guarantor2Name: input.guarantor2.fullName,
    guarantor2CustomerId: input.guarantor2.customerId,
    guarantor2Status: 'pending' as const,
    directorStatus: 'pending' as const,
    secretaryStatus: 'pending' as const,
    chairmanStatus: 'pending' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'loan_applications', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `loan_applications/${id}`);
  }
  return { id, ...payload };
}

export async function advanceLoanApplication(input: {
  app: LoanApplication;
  stage: 'guarantor1' | 'guarantor2' | 'director' | 'secretary' | 'chairman';
  decision: 'approved' | 'rejected';
  actorName: string;
  note?: string;
  meetingDate?: string;
  resolutionNo?: string;
  member?: Member;
  scheme?: Scheme;
}): Promise<void> {
  const { app, stage, decision, actorName, note = '', meetingDate = '', resolutionNo = '' } = input;
  const cleanNote = ensureEnglishText(note, 'Note');
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (stage === 'guarantor1') {
    updates.guarantor1Status = decision;
    updates.status =
      decision === 'rejected'
        ? 'rejected'
        : app.guarantor2Status === 'approved'
          ? 'pending_director'
          : 'pending_guarantors';
  } else if (stage === 'guarantor2') {
    updates.guarantor2Status = decision;
    updates.status =
      decision === 'rejected'
        ? 'rejected'
        : app.guarantor1Status === 'approved'
          ? 'pending_director'
          : 'pending_guarantors';
  } else if (stage === 'director') {
    updates.directorStatus = decision;
    updates.directorNote = cleanNote;
    updates.directorBy = ensureEnglishText(actorName, 'Director Name');
    updates.status = decision === 'rejected' ? 'rejected' : 'pending_secretary';
  } else if (stage === 'secretary') {
    updates.secretaryStatus = decision;
    updates.secretaryNote = cleanNote;
    updates.secretaryBy = ensureEnglishText(actorName, 'Secretary Name');
    updates.meetingDate = meetingDate || todayISO();
    updates.resolutionNo = ensureEnglishText(resolutionNo || '', 'Resolution No');
    updates.status = decision === 'rejected' ? 'rejected' : 'pending_chairman';
  } else if (stage === 'chairman') {
    updates.chairmanStatus = decision;
    updates.chairmanNote = cleanNote;
    updates.chairmanBy = ensureEnglishText(actorName, 'Chairman Name');
    if (decision === 'rejected') {
      updates.status = 'rejected';
    } else if (input.member && input.scheme) {
      const loan = await sanctionLoan({
        societyId: app.societyId,
        member: input.member,
        scheme: input.scheme,
        loanNo: '',
        sanctionedAmount: app.requestedAmount,
        tenureMonths: app.tenureMonths,
        disbursementDate: todayISO(),
        guarantor1MemberId: app.guarantor1Id,
        guarantor1Name: app.guarantor1Name,
        guarantor2MemberId: app.guarantor2Id,
        guarantor2Name: app.guarantor2Name,
        meetingDate: app.meetingDate || todayISO(),
        resolutionNo: app.resolutionNo || '',
      });
      updates.status = 'approved_disbursed';
      updates.disbursedLoanNo = loan.loanNo;
    } else {
      updates.status = 'approved_disbursed';
    }
  }

  try {
    await updateDoc(doc(db, 'loan_applications', app.id), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `loan_applications/${app.id}`);
  }
}

// --- FD/RD Premature Withdrawal Requests ---
export async function submitWithdrawalRequest(input: {
  societyId: string;
  member: Member;
  deposit: Deposit;
  requestDate: string;
  reason: string;
}): Promise<WithdrawalRequest> {
  const ownerId = requireUid();
  const id = makeId('wdr');
  const calc = calculatePrematureDepositWithdrawal(input.deposit, input.requestDate || todayISO());
  const payload = {
    societyId: input.societyId,
    branchId: input.member.branchId,
    memberId: input.member.id,
    customerId: input.member.customerId,
    memberName: input.member.fullName,
    depositId: input.deposit.id,
    accountNo: input.deposit.accountNo,
    depositType: input.deposit.depositType,
    requestDate: input.requestDate || todayISO(),
    elapsedDays: calc.elapsedDays,
    isPremature: calc.isPremature,
    principalBalance: calc.principalBalance,
    appliedInterestRate: calc.appliedRate,
    calculatedInterest: calc.calculatedInterest,
    penaltyDeduction: calc.penaltyDeduction,
    netPayable: calc.netPayable,
    reason: ensureEnglishText(input.reason || 'Withdrawal request', 'Reason'),
    status: 'pending' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'withdrawal_requests', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `withdrawal_requests/${id}`);
  }
  return { id, ...payload };
}

export async function processWithdrawalRequest(input: {
  request: WithdrawalRequest;
  decision: 'approved' | 'rejected';
  processedBy: string;
}): Promise<void> {
  const ownerId = requireUid();
  const today = todayISO();
  const batch = writeBatch(db);
  batch.update(doc(db, 'withdrawal_requests', input.request.id), {
    status: input.decision,
    processedDate: today,
    processedBy: ensureEnglishText(input.processedBy, 'Processed By'),
    updatedAt: serverTimestamp(),
  });

  if (input.decision === 'approved') {
    batch.update(doc(db, 'deposits', input.request.depositId), {
      balance: 0,
      status: 'closed',
      lastPostedDate: today,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'transactions', makeId('txn')), {
      societyId: input.request.societyId,
      branchId: input.request.branchId,
      memberId: input.request.memberId,
      customerId: input.request.customerId,
      memberName: input.request.memberName,
      accountRef: input.request.accountNo,
      txnType: input.request.depositType === 'fd' ? 'fd_withdrawal' : 'rd_withdrawal',
      direction: 'debit',
      amount: input.request.netPayable,
      principalPortion: input.request.principalBalance,
      interestPortion: input.request.calculatedInterest,
      postingDate: today,
      effectiveMonth: today.slice(0, 7),
      description: `${input.request.depositType.toUpperCase()} Closed (${input.request.isPremature ? 'Premature' : 'Matured'} @ ${input.request.appliedInterestRate}%)`,
      balanceAfter: 0,
      ownerId,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `withdrawal_requests/${input.request.id}`);
  }
}

export async function createRoleAssignment(input: {
  email: string;
  displayName: string;
  role: Exclude<RoleAssignment['role'], 'super_admin'>;
  societyId: string;
  branchId?: string;
  memberId?: string;
  customerId?: string;
}): Promise<RoleAssignment> {
  const ownerId = requireUid();
  const id = makeId('role');
  const payload = {
    email: ensureEnglishText(input.email, 'Email').toLowerCase(),
    displayName: ensureEnglishText(input.displayName, 'Display Name'),
    role: input.role,
    societyId: input.societyId,
    ...(input.branchId ? { branchId: input.branchId } : {}),
    ...(input.memberId ? { memberId: input.memberId } : {}),
    ...(input.customerId ? { customerId: input.customerId } : {}),
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'role_assignments', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `role_assignments/${id}`);
  }
  return { id, ...payload };
}

export async function deleteRoleAssignment(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'role_assignments', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `role_assignments/${id}`);
  }
}

// --- Recovery Sheets ---
export async function generateRecoverySheet(input: {
  societyId: string;
  branch: Branch;
  recoveryMonth: string;
  demandDate: string;
  members: Member[];
  deposits: Deposit[];
  loans: Loan[];
}): Promise<{ sheet: RecoverySheet; items: RecoveryItem[] }> {
  const ownerId = requireUid();
  const sheetId = makeId('rs');
  const monthCode = input.recoveryMonth.replace('-', '');
  const sheetNo = sanitizeCode(`VS-${input.branch.code}-${monthCode}-${Date.now().toString().slice(-3)}`);

  const branchMembers = input.members.filter(
    (m) => m.societyId === input.societyId && m.branchId === input.branch.id && m.status === 'active'
  );
  if (branchMembers.length === 0) {
    throw new Error('No active members found in the selected branch.');
  }

  let totalDemand = 0;
  const items: RecoveryItem[] = [];
  const batch = writeBatch(db);

  for (const member of branchMembers) {
    const activeRd = input.deposits.find(
      (d) => d.memberId === member.id && d.depositType === 'rd' && d.status === 'active'
    );
    const activeLoan = input.loans.find(
      (l) => l.memberId === member.id && l.status === 'active' && l.outstandingPrincipal > 0
    );

    const demandSubscription = roundMoney(member.monthlySubscription || 0);
    const demandRd = roundMoney(activeRd?.monthlyInstallment || 0);

    let demandLoanPrincipal = 0;
    let demandLoanInterest = 0;
    let daysSinceLastInterest = 0;

    if (activeLoan) {
      const calc = calculateDateExactLoanInterest(
        activeLoan.outstandingPrincipal,
        activeLoan.interestRate,
        activeLoan.lastInterestDate,
        input.demandDate
      );
      daysSinceLastInterest = calc.days;
      demandLoanInterest =
        activeLoan.calculationMethod === 'flat'
          ? activeLoan.monthlyInterest
          : calc.days > 0
            ? calc.interest
            : activeLoan.monthlyInterest;
      demandLoanPrincipal = Math.min(
        activeLoan.outstandingPrincipal,
        Math.max(0, Math.round(activeLoan.emiAmount - demandLoanInterest))
      );
    }

    const demandOther = 0;
    const demandTotal = roundMoney(
      demandSubscription + demandRd + demandLoanPrincipal + demandLoanInterest + demandOther
    );
    totalDemand += demandTotal;

    const itemId = makeId('ri');
    const itemPayload = {
      sheetId,
      societyId: input.societyId,
      branchId: input.branch.id,
      memberId: member.id,
      customerId: member.customerId,
      memberName: member.fullName,
      empCode: member.empCode,
      demandSubscription,
      demandRd,
      demandLoanPrincipal,
      demandLoanInterest,
      demandOther,
      demandTotal,
      actualSubscription: demandSubscription,
      actualRd: demandRd,
      actualLoanPrincipal: demandLoanPrincipal,
      actualLoanInterest: demandLoanInterest,
      actualOther: demandOther,
      actualTotal: demandTotal,
      ...(activeLoan ? { loanId: activeLoan.id } : {}),
      ...(activeRd ? { rdDepositId: activeRd.id } : {}),
      calculatedInterestForPosting: demandLoanInterest,
      daysSinceLastInterest,
      isEdited: false,
      remark: '',
      itemStatus: 'pending' as const,
      ownerId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(doc(db, 'recovery_sheets', sheetId, 'items', itemId), itemPayload);
    items.push({ id: itemId, ...itemPayload });
  }

  const sheetPayload = {
    societyId: input.societyId,
    branchId: input.branch.id,
    branchName: input.branch.name,
    sheetNo,
    recoveryMonth: input.recoveryMonth,
    demandDate: input.demandDate,
    postingDate: '',
    totalDemand: roundMoney(totalDemand),
    totalAdjusted: roundMoney(totalDemand),
    totalPosted: 0,
    memberCount: items.length,
    remittanceRef: '',
    paymentMode: '' as PaymentMode,
    remarks: '',
    status: 'draft' as const,
    ownerId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  batch.set(doc(db, 'recovery_sheets', sheetId), sheetPayload);

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `recovery_sheets/${sheetId}`);
  }

  return { sheet: { id: sheetId, ...sheetPayload }, items };
}

export async function saveRecoverySheetAdjustments(input: {
  sheet: RecoverySheet;
  items: RecoveryItem[];
  newStatus?: RecoverySheet['status'];
  remittanceRef?: string;
  paymentMode?: PaymentMode;
  remarks?: string;
}): Promise<void> {
  const batch = writeBatch(db);
  let totalAdjusted = 0;

  for (const item of input.items) {
    const cleanRemark = ensureEnglishText(item.remark || '', 'Remark');
    const actualTotal = roundMoney(
      Number(item.actualSubscription) +
        Number(item.actualRd) +
        Number(item.actualLoanPrincipal) +
        Number(item.actualLoanInterest) +
        Number(item.actualOther)
    );
    totalAdjusted += actualTotal;
    const isEdited = actualTotal !== item.demandTotal || cleanRemark.length > 0;

    batch.update(doc(db, 'recovery_sheets', input.sheet.id, 'items', item.id), {
      actualSubscription: roundMoney(Number(item.actualSubscription)),
      actualRd: roundMoney(Number(item.actualRd)),
      actualLoanPrincipal: roundMoney(Number(item.actualLoanPrincipal)),
      actualLoanInterest: roundMoney(Number(item.actualLoanInterest)),
      actualOther: roundMoney(Number(item.actualOther)),
      actualTotal,
      calculatedInterestForPosting: roundMoney(Number(item.calculatedInterestForPosting || item.actualLoanInterest)),
      daysSinceLastInterest: Math.max(0, Math.round(Number(item.daysSinceLastInterest || 0))),
      isEdited,
      remark: cleanRemark,
      itemStatus: isEdited ? 'adjusted' : 'pending',
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'recovery_sheets', input.sheet.id), {
    totalAdjusted: roundMoney(totalAdjusted),
    remittanceRef: ensureEnglishText(input.remittanceRef ?? input.sheet.remittanceRef ?? '', 'Remittance Ref'),
    paymentMode: input.paymentMode ?? input.sheet.paymentMode ?? '',
    remarks: ensureEnglishText(input.remarks ?? input.sheet.remarks ?? '', 'Remarks'),
    status: input.newStatus ?? input.sheet.status,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `recovery_sheets/${input.sheet.id}`);
  }
}

export async function postRecoverySheetByDate(input: {
  sheet: RecoverySheet;
  items: RecoveryItem[];
  postingDate: string;
  remittanceRef: string;
  paymentMode: PaymentMode;
  remarks: string;
  members: Member[];
  deposits: Deposit[];
  loans: Loan[];
}): Promise<void> {
  const ownerId = requireUid();
  if (!input.postingDate) throw new Error('Please choose a valid Posting Date.');

  const cleanRef = ensureEnglishText(input.remittanceRef || '', 'Remittance Reference');
  const cleanRemarks = ensureEnglishText(input.remarks || '', 'Remarks');

  let batch = writeBatch(db);
  let opCount = 0;
  const commitIfNeeded = async () => {
    if (opCount >= 380) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  };

  let totalPosted = 0;

  for (const item of input.items) {
    const sub = roundMoney(Number(item.actualSubscription) || 0);
    const rd = roundMoney(Number(item.actualRd) || 0);
    const loanP = roundMoney(Number(item.actualLoanPrincipal) || 0);
    const loanI = roundMoney(Number(item.actualLoanInterest) || 0);
    const other = roundMoney(Number(item.actualOther) || 0);
    const itemTotal = roundMoney(sub + rd + loanP + loanI + other);
    totalPosted += itemTotal;

    const member = input.members.find((m) => m.id === item.memberId);
    const rdDeposit = item.rdDepositId ? input.deposits.find((d) => d.id === item.rdDepositId) : undefined;
    const loan = item.loanId ? input.loans.find((l) => l.id === item.loanId) : undefined;

    if (member && sub > 0) {
      const newShare = roundMoney(member.shareBalance + sub);
      batch.update(doc(db, 'members', member.id), {
        shareBalance: newShare,
        updatedAt: serverTimestamp(),
      });
      opCount++;
      batch.set(doc(db, 'transactions', makeId('txn')), {
        societyId: input.sheet.societyId,
        branchId: input.sheet.branchId,
        memberId: member.id,
        customerId: member.customerId,
        memberName: member.fullName,
        accountRef: input.sheet.sheetNo,
        sheetId: input.sheet.id,
        txnType: 'subscription',
        direction: 'credit',
        amount: sub,
        postingDate: input.postingDate,
        effectiveMonth: input.sheet.recoveryMonth,
        description: `Monthly Subscription via ${input.sheet.sheetNo}`,
        balanceAfter: newShare,
        ownerId,
        createdAt: serverTimestamp(),
      });
      opCount++;
      await commitIfNeeded();
    }

    if (rdDeposit && rd > 0) {
      const newBal = roundMoney(rdDeposit.balance + rd);
      batch.update(doc(db, 'deposits', rdDeposit.id), {
        balance: newBal,
        lastPostedDate: input.postingDate,
        updatedAt: serverTimestamp(),
      });
      opCount++;
      batch.set(doc(db, 'transactions', makeId('txn')), {
        societyId: input.sheet.societyId,
        branchId: input.sheet.branchId,
        memberId: item.memberId,
        customerId: item.customerId,
        memberName: item.memberName,
        accountRef: rdDeposit.accountNo,
        sheetId: input.sheet.id,
        txnType: 'rd_installment',
        direction: 'credit',
        amount: rd,
        postingDate: input.postingDate,
        effectiveMonth: input.sheet.recoveryMonth,
        description: `RD Installment via ${input.sheet.sheetNo}`,
        balanceAfter: newBal,
        ownerId,
        createdAt: serverTimestamp(),
      });
      opCount++;
      await commitIfNeeded();
    }

    if (loan && (loanP > 0 || loanI > 0)) {
      const newPrincipal = Math.max(0, roundMoney(loan.outstandingPrincipal - loanP));
      const newAccrued = roundMoney(loan.accruedInterest + loanI);
      batch.update(doc(db, 'loans', loan.id), {
        outstandingPrincipal: newPrincipal,
        lastInterestDate: input.postingDate,
        accruedInterest: newAccrued,
        status: newPrincipal <= 0 ? 'closed' : 'active',
        updatedAt: serverTimestamp(),
      });
      opCount++;

      if (loanP > 0) {
        batch.set(doc(db, 'transactions', makeId('txn')), {
          societyId: input.sheet.societyId,
          branchId: input.sheet.branchId,
          memberId: item.memberId,
          customerId: item.customerId,
          memberName: item.memberName,
          accountRef: loan.loanNo,
          sheetId: input.sheet.id,
          txnType: 'loan_principal',
          direction: 'credit',
          amount: loanP,
          principalPortion: loanP,
          interestPortion: 0,
          postingDate: input.postingDate,
          effectiveMonth: input.sheet.recoveryMonth,
          description: `Loan Principal Recovery (${input.sheet.sheetNo})`,
          balanceAfter: newPrincipal,
          ownerId,
          createdAt: serverTimestamp(),
        });
        opCount++;
      }

      if (loanI > 0) {
        batch.set(doc(db, 'transactions', makeId('txn')), {
          societyId: input.sheet.societyId,
          branchId: input.sheet.branchId,
          memberId: item.memberId,
          customerId: item.customerId,
          memberName: item.memberName,
          accountRef: loan.loanNo,
          sheetId: input.sheet.id,
          txnType: 'loan_interest',
          direction: 'credit',
          amount: loanI,
          principalPortion: 0,
          interestPortion: loanI,
          postingDate: input.postingDate,
          effectiveMonth: input.sheet.recoveryMonth,
          description: `Loan Interest up to ${input.postingDate} (${input.sheet.sheetNo})`,
          balanceAfter: newPrincipal,
          ownerId,
          createdAt: serverTimestamp(),
        });
        opCount++;
      }
      await commitIfNeeded();
    }

    if (other > 0) {
      batch.set(doc(db, 'transactions', makeId('txn')), {
        societyId: input.sheet.societyId,
        branchId: input.sheet.branchId,
        memberId: item.memberId,
        customerId: item.customerId,
        memberName: item.memberName,
        accountRef: input.sheet.sheetNo,
        sheetId: input.sheet.id,
        txnType: 'other_fee',
        direction: 'credit',
        amount: other,
        postingDate: input.postingDate,
        effectiveMonth: input.sheet.recoveryMonth,
        description: `Other Recovery Charge (${input.sheet.sheetNo})`,
        balanceAfter: 0,
        ownerId,
        createdAt: serverTimestamp(),
      });
      opCount++;
    }

    batch.update(doc(db, 'recovery_sheets', input.sheet.id, 'items', item.id), {
      actualSubscription: sub,
      actualRd: rd,
      actualLoanPrincipal: loanP,
      actualLoanInterest: loanI,
      actualOther: other,
      actualTotal: itemTotal,
      calculatedInterestForPosting: loanI,
      itemStatus: 'posted',
      isEdited: itemTotal !== item.demandTotal,
      remark: ensureEnglishText(item.remark || '', 'Remark'),
      updatedAt: serverTimestamp(),
    });
    opCount++;
    await commitIfNeeded();
  }

  batch.update(doc(db, 'recovery_sheets', input.sheet.id), {
    postingDate: input.postingDate,
    totalAdjusted: roundMoney(totalPosted),
    totalPosted: roundMoney(totalPosted),
    remittanceRef: cleanRef,
    paymentMode: input.paymentMode || 'bank_transfer',
    remarks: cleanRemarks,
    status: 'posted',
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `recovery_sheets/${input.sheet.id}`);
  }
}

export async function initializeStarterSociety(): Promise<void> {
  const ownerId = requireUid();
  const socId = 'soc_globedyne_main';
  const existing = await getDoc(doc(db, 'societies', socId));
  if (existing.exists()) {
    return;
  }
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.set(doc(db, 'societies', socId), {
    code: 'GES01',
    name: 'Globedyne Employee Cooperative Credit Society',
    registrationNo: 'MH-PN-COOP-2026-001',
    city: 'Pune',
    state: 'Maharashtra',
    phone: '020-25441200',
    email: 'office@globedynesociety.org',
    headOfficeEmail: 'office@globedynesociety.org',
    defaultSubscriptionAmount: 1000,
    dividendRate: 9.5,
    savingsInterestRate: 4.0,
    memberSeq: 1003,
    shareGlCode: 1,
    savingsGlCode: 2,
    loanRules: DEFAULT_MCS_LOAN_RULES,
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });

  const brPune = 'br_pune_hq';
  const brMumbai = 'br_mumbai_west';
  batch.set(doc(db, 'branches', brPune), {
    societyId: socId,
    code: 'PNQ',
    name: 'Pune Head Office Branch',
    city: 'Pune',
    payrollOfficerName: 'Rajesh Kulkarni',
    payrollEmail: 'payroll.pune@globedyne.com',
    managerEmail: '',
    phone: '9822011223',
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(doc(db, 'branches', brMumbai), {
    societyId: socId,
    code: 'BOM',
    name: 'Mumbai Regional Branch',
    city: 'Mumbai',
    payrollOfficerName: 'Sneha Deshmukh',
    payrollEmail: 'payroll.mumbai@globedyne.com',
    managerEmail: '',
    phone: '9821033445',
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });

  const loanSch = 'sch_personal_loan';
  const rdSch = 'sch_monthly_rd';
  const fdSch = 'sch_annual_fd';
  batch.set(doc(db, 'schemes', loanSch), {
    societyId: socId,
    code: 'LN-PERS',
    glCode: 15,
    nextSeq: 2,
    name: 'Employee Personal Loan',
    schemeType: 'loan',
    interestRate: 11.5,
    prematureInterestRate: 0,
    minLockInMonths: 0,
    tenureMonths: 36,
    minAmount: 10000,
    maxAmount: 500000,
    calculationMethod: 'reducing',
    penaltyRate: 2.0,
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(doc(db, 'schemes', rdSch), {
    societyId: socId,
    code: 'RD-STD',
    glCode: 9,
    nextSeq: 2,
    name: 'Regular Monthly RD',
    schemeType: 'rd',
    interestRate: 7.75,
    prematureInterestRate: 5.75,
    minLockInMonths: 12,
    tenureMonths: 24,
    minAmount: 500,
    maxAmount: 25000,
    calculationMethod: 'compound_quarterly',
    penaltyRate: 0,
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(doc(db, 'schemes', fdSch), {
    societyId: socId,
    code: 'FD-12M',
    glCode: 8,
    nextSeq: 1,
    name: 'Term Fixed Deposit 12M',
    schemeType: 'fd',
    interestRate: 8.25,
    prematureInterestRate: 6.25,
    minLockInMonths: 12,
    tenureMonths: 12,
    minAmount: 5000,
    maxAmount: 1000000,
    calculationMethod: 'compound_quarterly',
    penaltyRate: 0,
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });

  const m1 = 'mem_1001';
  const m2 = 'mem_1002';
  batch.set(doc(db, 'members', m1), {
    societyId: socId,
    branchId: brPune,
    customerId: 'GES1001',
    shareAccountNo: 'GES1001',
    savingsAccountNo: 'GES1001',
    empCode: 'EMP-401',
    fullName: 'Amit Patil',
    designation: 'Senior Engineer',
    department: 'Operations',
    phone: '9823012345',
    email: 'amit.patil@globedyne.com',
    joiningDate: '2024-04-01',
    retirementDate: '2048-04-01',
    monthlySalary: 72000,
    otherDeductions: 4500,
    monthlySubscription: 1000,
    shareBalance: 24000,
    savingsBalance: 12500,
    aadhaarVerified: true,
    panVerified: true,
    nomineeName: 'Priya Patil',
    nomineeRelation: 'Spouse',
    nomineeAadhaarVerified: false,
    bankAccountNo: '30249981201',
    bankIfsc: 'SBIN0001234',
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });
  batch.set(doc(db, 'members', m2), {
    societyId: socId,
    branchId: brPune,
    customerId: 'GES1002',
    shareAccountNo: 'GES1002',
    savingsAccountNo: 'GES1002',
    empCode: 'EMP-402',
    fullName: 'Sunita Joshi',
    designation: 'Accounts Executive',
    department: 'Finance',
    phone: '9823098765',
    email: 'sunita.joshi@globedyne.com',
    joiningDate: '2023-06-15',
    retirementDate: '2045-06-15',
    monthlySalary: 58000,
    otherDeductions: 3200,
    monthlySubscription: 1000,
    shareBalance: 32000,
    savingsBalance: 18200,
    aadhaarVerified: true,
    panVerified: true,
    nomineeName: 'Suresh Joshi',
    nomineeRelation: 'Spouse',
    nomineeAadhaarVerified: false,
    bankAccountNo: '30249985512',
    bankIfsc: 'SBIN0001234',
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });

  const lastMonth = addMonthsISO(`${currentMonthISO()}-01`, -1);
  const emi = calculateLoanEMI(200000, 11.5, 36, 'reducing');
  batch.set(doc(db, 'loans', 'ln_1001'), {
    societyId: socId,
    branchId: brPune,
    memberId: m1,
    customerId: 'GES1001',
    memberName: 'Amit Patil',
    loanNo: '15-00001',
    glCode: 15,
    seqNo: 1,
    schemeId: loanSch,
    schemeName: 'Employee Personal Loan',
    sanctionedAmount: 200000,
    outstandingPrincipal: 172000,
    interestRate: 11.5,
    calculationMethod: 'reducing',
    tenureMonths: 36,
    emiAmount: emi.emi,
    monthlyPrincipal: emi.firstMonthPrincipal,
    monthlyInterest: Math.round(172000 * (11.5 / 1200)),
    disbursementDate: '2025-11-05',
    lastInterestDate: lastMonth,
    accruedInterest: 16400,
    guarantor1MemberId: m2,
    guarantor1Name: 'Sunita Joshi',
    guarantor2Name: 'Rajesh Kulkarni',
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });

  batch.set(doc(db, 'deposits', 'dep_rd_1001'), {
    societyId: socId,
    branchId: brPune,
    memberId: m2,
    customerId: 'GES1002',
    memberName: 'Sunita Joshi',
    accountNo: '9-00001',
    glCode: 9,
    seqNo: 1,
    schemeId: rdSch,
    schemeName: 'Regular Monthly RD',
    depositType: 'rd',
    principalAmount: 0,
    monthlyInstallment: 2000,
    interestRate: 7.75,
    prematureInterestRate: 5.75,
    minLockInMonths: 12,
    tenureMonths: 24,
    startDate: '2025-07-01',
    maturityDate: '2027-07-01',
    maturityAmount: calculateRDMaturity(2000, 7.75, 24, 'compound_quarterly'),
    balance: 26000,
    accruedInterest: 1020,
    lastPostedDate: lastMonth,
    status: 'active',
    ownerId,
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'societies/soc_globedyne_main');
  }
}
