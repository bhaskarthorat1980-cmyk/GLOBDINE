export type UserRole =
  | 'super_admin'
  | 'society_admin' // Head Office
  | 'branch_manager'
  | 'director'
  | 'secretary'
  | 'chairman'
  | 'member';

export type UiLanguage = 'en' | 'mr' | 'hi';
export type SchemeType = 'loan' | 'rd' | 'fd' | 'share' | 'savings';
export type CalculationMethod = 'reducing' | 'flat' | 'compound_quarterly' | 'simple';
export type RecoveryStatus = 'draft' | 'sent_to_branch' | 'submitted_by_branch' | 'posted';
export type PaymentMode = 'bank_transfer' | 'cheque' | 'neft_rtgs' | 'cash' | '';
export type TxnType =
  | 'savings_deposit'
  | 'savings_withdrawal'
  | 'subscription'
  | 'rd_installment'
  | 'fd_opening'
  | 'fd_withdrawal'
  | 'rd_withdrawal'
  | 'loan_disbursement'
  | 'loan_principal'
  | 'loan_interest'
  | 'other_fee'
  | 'withdrawal';

export type LoanApplicationStatus =
  | 'pending_guarantors'
  | 'pending_director'
  | 'pending_secretary'
  | 'pending_chairman'
  | 'approved_disbursed'
  | 'rejected';

export interface SocietyLoanRules {
  maxGuarantorCount: number; // MCS bye-law default: 2
  requiredGuarantors: number; // default: 2
  maxDeductionPct: number; // 50% take-home rule
  minMembershipMonths: number; // default: 6
  minRemainingServiceMonths: number; // default: 6
  shareLinkingPct: number; // default: 5%
  salaryMultiplier: number; // default: 20x
}

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  societyId?: string;
  branchId?: string;
  memberId?: string;
  customerId?: string;
  preferredLanguage?: UiLanguage;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleAssignment {
  id: string;
  email: string;
  displayName: string;
  role: Exclude<UserRole, 'super_admin'>;
  societyId: string;
  branchId?: string;
  memberId?: string;
  customerId?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Society {
  id: string;
  code: string;
  name: string;
  registrationNo?: string;
  city: string;
  state: string;
  phone?: string;
  email?: string;
  headOfficeEmail: string;
  defaultSubscriptionAmount: number;
  dividendRate: number;
  savingsInterestRate: number;
  memberSeq: number;
  shareGlCode: number;
  savingsGlCode: number;
  loanRules: SocietyLoanRules;
  status: 'active' | 'inactive';
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Branch {
  id: string;
  societyId: string;
  code: string;
  name: string;
  city: string;
  payrollOfficerName?: string;
  payrollEmail?: string;
  managerEmail?: string;
  phone?: string;
  status: 'active' | 'inactive';
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Scheme {
  id: string;
  societyId: string;
  code: string;
  glCode: number; // e.g., 8 for FD, 9 for RD, 15 for Emergency Loan
  nextSeq: number; // sequential counter starting from 1
  name: string;
  schemeType: SchemeType;
  interestRate: number;
  prematureInterestRate: number; // e.g., 6% if broken before minLockInMonths
  minLockInMonths: number; // e.g., 12 months
  tenureMonths: number;
  minAmount: number;
  maxAmount: number;
  calculationMethod: CalculationMethod;
  penaltyRate: number;
  status: 'active' | 'inactive';
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Member {
  id: string;
  societyId: string;
  branchId: string;
  customerId: string; // Shared unique account number across Member, Share & Savings
  shareAccountNo: string; // Same as customerId
  savingsAccountNo: string; // Same as customerId
  empCode: string;
  fullName: string;
  dob?: string;
  gender?: string;
  address?: string;
  designation?: string;
  department?: string;
  phone?: string;
  email?: string;
  joiningDate: string;
  retirementDate: string; // Crucial for remaining service eligibility
  monthlySalary: number;
  otherDeductions: number; // PF, tax, external deductions
  monthlySubscription: number;
  shareBalance: number;
  savingsBalance: number;
  aadhaarLast4?: string;
  panNumber?: string;
  aadhaarVerified: boolean;
  panVerified: boolean;
  nomineeName?: string;
  nomineeRelation?: string;
  nomineeDob?: string;
  nomineeAadhaarLast4?: string;
  nomineeAadhaarVerified: boolean;
  bankAccountNo?: string;
  bankIfsc?: string;
  status: 'active' | 'inactive' | 'retired';
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Deposit {
  id: string;
  societyId: string;
  branchId: string;
  memberId: string;
  customerId: string;
  memberName: string;
  accountNo: string; // e.g., "8-00001"
  glCode: number;
  seqNo: number;
  schemeId: string;
  schemeName: string;
  depositType: 'fd' | 'rd';
  principalAmount: number;
  monthlyInstallment: number;
  interestRate: number;
  prematureInterestRate: number;
  minLockInMonths: number;
  tenureMonths: number;
  startDate: string;
  maturityDate: string;
  maturityAmount: number;
  balance: number;
  accruedInterest: number;
  lastPostedDate?: string;
  status: 'active' | 'matured' | 'closed';
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Loan {
  id: string;
  societyId: string;
  branchId: string;
  memberId: string;
  customerId: string;
  memberName: string;
  loanNo: string; // e.g., "15-00001"
  glCode: number;
  seqNo: number;
  schemeId: string;
  schemeName: string;
  sanctionedAmount: number;
  outstandingPrincipal: number;
  interestRate: number;
  calculationMethod: 'reducing' | 'flat';
  tenureMonths: number;
  emiAmount: number;
  monthlyPrincipal: number;
  monthlyInterest: number;
  disbursementDate: string;
  lastInterestDate: string;
  accruedInterest: number;
  guarantor1MemberId?: string;
  guarantor1Name?: string;
  guarantor2MemberId?: string;
  guarantor2Name?: string;
  meetingDate?: string;
  resolutionNo?: string;
  status: 'active' | 'closed' | 'overdue';
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GuarantorApproval {
  memberId: string;
  customerId: string;
  memberName: string;
  status: 'pending' | 'approved' | 'rejected';
  respondedAt?: string;
  remark?: string;
}

export interface LoanApplication {
  id: string;
  societyId: string;
  branchId: string;
  memberId: string;
  customerId: string;
  memberName: string;
  schemeId: string;
  schemeName: string;
  glCode: number;
  requestedAmount: number;
  tenureMonths: number;
  estimatedEmi: number;
  interestRate: number;
  calculationMethod: 'reducing' | 'flat';
  purpose: string;
  requestDate: string; // Defaults to today, allows up to 30 days backdated
  status: LoanApplicationStatus;
  guarantor1Id: string;
  guarantor1Name: string;
  guarantor1CustomerId: string;
  guarantor1Status: 'pending' | 'approved' | 'rejected';
  guarantor2Id: string;
  guarantor2Name: string;
  guarantor2CustomerId: string;
  guarantor2Status: 'pending' | 'approved' | 'rejected';
  directorStatus: 'pending' | 'approved' | 'rejected';
  directorNote?: string;
  directorBy?: string;
  secretaryStatus: 'pending' | 'approved' | 'rejected';
  secretaryNote?: string;
  secretaryBy?: string;
  meetingDate?: string;
  resolutionNo?: string;
  chairmanStatus: 'pending' | 'approved' | 'rejected';
  chairmanNote?: string;
  chairmanBy?: string;
  disbursedLoanNo?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WithdrawalRequest {
  id: string;
  societyId: string;
  branchId: string;
  memberId: string;
  customerId: string;
  memberName: string;
  depositId: string;
  accountNo: string;
  depositType: 'fd' | 'rd';
  requestDate: string;
  elapsedDays: number;
  isPremature: boolean;
  principalBalance: number;
  appliedInterestRate: number;
  calculatedInterest: number;
  penaltyDeduction: number;
  netPayable: number;
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  processedDate?: string;
  processedBy?: string;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemberNotification {
  id: string;
  societyId: string;
  branchId: string;
  memberId: string;
  customerId: string;
  title: string;
  message: string;
  category: 'transaction' | 'loan_workflow' | 'withdrawal' | 'system';
  amount?: number;
  txnDate: string;
  isRead: boolean;
  ownerId: string;
  createdAt?: unknown;
}

export interface RecoverySheet {
  id: string;
  societyId: string;
  branchId: string;
  branchName: string;
  sheetNo: string;
  recoveryMonth: string; // YYYY-MM
  demandDate: string; // YYYY-MM-DD
  postingDate?: string; // YYYY-MM-DD
  totalDemand: number;
  totalAdjusted: number;
  totalPosted: number;
  memberCount: number;
  remittanceRef?: string;
  paymentMode?: PaymentMode;
  remarks?: string;
  status: RecoveryStatus;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RecoveryItem {
  id: string;
  sheetId: string;
  societyId: string;
  branchId: string;
  memberId: string;
  customerId: string;
  memberName: string;
  empCode: string;
  demandSubscription: number;
  demandRd: number;
  demandLoanPrincipal: number;
  demandLoanInterest: number;
  demandOther: number;
  demandTotal: number;
  actualSubscription: number;
  actualRd: number;
  actualLoanPrincipal: number;
  actualLoanInterest: number;
  actualOther: number;
  actualTotal: number;
  loanId?: string;
  rdDepositId?: string;
  calculatedInterestForPosting?: number;
  daysSinceLastInterest?: number;
  isEdited: boolean;
  remark?: string;
  itemStatus: 'pending' | 'adjusted' | 'posted';
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LedgerTransaction {
  id: string;
  societyId: string;
  branchId: string;
  memberId: string;
  customerId: string;
  memberName: string;
  accountRef?: string;
  sheetId?: string;
  txnType: TxnType;
  direction: 'credit' | 'debit';
  amount: number;
  principalPortion?: number;
  interestPortion?: number;
  postingDate: string;
  effectiveMonth?: string;
  description: string;
  balanceAfter: number;
  ownerId: string;
  createdAt?: unknown;
}
