import type {
  CalculationMethod,
  Deposit,
  Loan,
  Member,
  RecoveryItem,
  Scheme,
  SocietyLoanRules,
} from '../types/models';

export const DEFAULT_MCS_LOAN_RULES: SocietyLoanRules = {
  maxGuarantorCount: 2,
  requiredGuarantors: 2,
  maxDeductionPct: 50,
  minMembershipMonths: 6,
  minRemainingServiceMonths: 6,
  shareLinkingPct: 5,
  salaryMultiplier: 20,
};

export function roundMoney(val: number): number {
  return Math.round((Number.isFinite(val) ? val : 0) * 100) / 100;
}

export function formatINR(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(num));
}

export function formatGlAccountNo(glCode: number, seqNo: number): string {
  const g = Math.max(1, Math.round(glCode || 1));
  const s = Math.max(1, Math.round(seqNo || 1));
  return `${g}-${String(s).padStart(5, '0')}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function currentMonthISO(): string {
  return new Date().toISOString().slice(0, 7);
}

export function addMonthsISO(dateISO: string, months: number): string {
  const d = new Date(dateISO + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return dateISO;
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function diffDaysISO(fromISO: string, toISO: string): number {
  const d1 = new Date(fromISO + 'T00:00:00');
  const d2 = new Date(toISO + 'T00:00:00');
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return 0;
  const ms = d2.getTime() - d1.getTime();
  return Math.max(0, Math.round(ms / (1000 * 60 * 60 * 24)));
}

export function diffMonthsISO(fromISO: string, toISO: string): number {
  const d1 = new Date(fromISO + 'T00:00:00');
  const d2 = new Date(toISO + 'T00:00:00');
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return 0;
  return Math.max(0, (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth()));
}

export function calculateLoanEMI(
  principal: number,
  annualRatePct: number,
  tenureMonths: number,
  method: 'reducing' | 'flat'
): { emi: number; firstMonthInterest: number; firstMonthPrincipal: number } {
  const P = Math.max(0, principal);
  const n = Math.max(1, tenureMonths);
  const r = annualRatePct / 12 / 100;

  if (method === 'flat') {
    const totalInterest = P * (annualRatePct / 100) * (n / 12);
    const monthlyInterest = Math.round(totalInterest / n);
    const monthlyPrincipal = Math.round(P / n);
    return {
      emi: monthlyPrincipal + monthlyInterest,
      firstMonthInterest: monthlyInterest,
      firstMonthPrincipal: monthlyPrincipal,
    };
  }

  if (r === 0) {
    const p = Math.round(P / n);
    return { emi: p, firstMonthInterest: 0, firstMonthPrincipal: p };
  }
  const factor = Math.pow(1 + r, n);
  const emi = Math.round((P * r * factor) / (factor - 1));
  const firstMonthInterest = Math.round(P * r);
  const firstMonthPrincipal = Math.max(0, emi - firstMonthInterest);
  return { emi, firstMonthInterest, firstMonthPrincipal };
}

export function calculateFDMaturity(
  principal: number,
  annualRatePct: number,
  tenureMonths: number,
  method: CalculationMethod
): number {
  const P = Math.max(0, principal);
  const years = Math.max(0, tenureMonths) / 12;
  const r = annualRatePct / 100;
  if (method === 'compound_quarterly') {
    return Math.round(P * Math.pow(1 + r / 4, 4 * years));
  }
  return Math.round(P * (1 + r * years));
}

export function calculateRDMaturity(
  monthlyInstallment: number,
  annualRatePct: number,
  tenureMonths: number,
  method: CalculationMethod
): number {
  const R = Math.max(0, monthlyInstallment);
  const n = Math.max(1, tenureMonths);
  const r = annualRatePct / 100;

  if (method === 'simple') {
    const totalPrincipal = R * n;
    const interest = (R * (n * (n + 1))) / 2 * (r / 12);
    return Math.round(totalPrincipal + interest);
  }
  let total = 0;
  for (let i = 1; i <= n; i++) {
    const remainingMonths = n - i + 1;
    total += R * Math.pow(1 + r / 4, (remainingMonths / 12) * 4);
  }
  return Math.round(total);
}

/**
 * Date-exact interest engine for Posting Date (वसूल पोस्टिंग तारीख).
 */
export function calculateDateExactLoanInterest(
  outstandingPrincipal: number,
  annualRatePct: number,
  lastInterestDate: string,
  postingDate: string
): { days: number; interest: number } {
  const days = diffDaysISO(lastInterestDate, postingDate);
  if (days <= 0 || outstandingPrincipal <= 0 || annualRatePct <= 0) {
    return { days, interest: 0 };
  }
  const interest = Math.round(outstandingPrincipal * (annualRatePct / 100) * (days / 365));
  return { days, interest };
}

/**
 * Premature FD/RD Withdrawal Calculator driven by Head Office Scheme rules.
 * Example: Scheme lock-in = 12 months, regular rate = 8%, premature rate = 6%.
 */
export function calculatePrematureDepositWithdrawal(
  deposit: Deposit,
  asOfDate: string
): {
  elapsedDays: number;
  elapsedMonths: number;
  isPremature: boolean;
  principalBalance: number;
  appliedRate: number;
  calculatedInterest: number;
  penaltyDeduction: number;
  netPayable: number;
} {
  const elapsedDays = diffDaysISO(deposit.startDate, asOfDate);
  const elapsedMonths = diffMonthsISO(deposit.startDate, asOfDate);
  const lockInMonths = deposit.minLockInMonths || deposit.tenureMonths || 12;
  const isPremature = elapsedMonths < lockInMonths;
  const principalBalance = roundMoney(deposit.balance || deposit.principalAmount || 0);
  const appliedRate = isPremature
    ? deposit.prematureInterestRate ?? Math.max(0, deposit.interestRate - 2)
    : deposit.interestRate;

  const interestRaw = principalBalance * (appliedRate / 100) * (elapsedDays / 365);
  const calculatedInterest = Math.round(interestRaw);
  const penaltyDeduction = 0; // Rate reduction already captures premature penalty transparently
  const netPayable = Math.round(principalBalance + calculatedInterest - penaltyDeduction);

  return {
    elapsedDays,
    elapsedMonths,
    isPremature,
    principalBalance,
    appliedRate,
    calculatedInterest,
    penaltyDeduction,
    netPayable,
  };
}

export interface EligibilityReport {
  eligible: boolean;
  checks: { label: string; passed: boolean; detail: string }[];
  remainingServiceMonths: number;
  existingMonthlyDeductions: number;
  proposedEmi: number;
  maxAllowedDeduction: number;
  requiredShareAmount: number;
}

export function evaluateLoanEligibility(params: {
  member: Member;
  scheme: Scheme;
  requestedAmount: number;
  tenureMonths: number;
  requestDate: string;
  rules: SocietyLoanRules;
  existingActiveLoans: Loan[];
  guarantor1ActiveCount?: number;
  guarantor2ActiveCount?: number;
}): EligibilityReport {
  const { member, scheme, requestedAmount, tenureMonths, requestDate, rules, existingActiveLoans } = params;
  const emiInfo = calculateLoanEMI(
    requestedAmount,
    scheme.interestRate,
    tenureMonths,
    scheme.calculationMethod === 'flat' ? 'flat' : 'reducing'
  );
  const remainingServiceMonths = member.retirementDate
    ? diffMonthsISO(requestDate, member.retirementDate)
    : 999;
  const membershipMonths = diffMonthsISO(member.joiningDate, requestDate);

  const societyExistingEmi = existingActiveLoans
    .filter((l) => l.memberId === member.id && l.status === 'active')
    .reduce((s, l) => s + l.emiAmount, 0);
  const existingMonthlyDeductions = roundMoney(
    (member.otherDeductions || 0) + (member.monthlySubscription || 0) + societyExistingEmi
  );
  const totalWithNew = existingMonthlyDeductions + emiInfo.emi;
  const maxAllowedDeduction = Math.round((member.monthlySalary || 0) * (rules.maxDeductionPct / 100));
  const maxBySalary = Math.round((member.monthlySalary || 0) * rules.salaryMultiplier);
  const requiredShareAmount = Math.round(requestedAmount * (rules.shareLinkingPct / 100));

  const checks: { label: string; passed: boolean; detail: string }[] = [
    {
      label: 'Scheme Amount Limit',
      passed: requestedAmount >= scheme.minAmount && requestedAmount <= scheme.maxAmount,
      detail: `${formatINR(scheme.minAmount)} – ${formatINR(scheme.maxAmount)}`,
    },
    {
      label: 'Salary Multiplier Cap',
      passed: requestedAmount <= maxBySalary || member.monthlySalary === 0,
      detail: `Max ${rules.salaryMultiplier}x salary = ${formatINR(maxBySalary)}`,
    },
    {
      label: 'Membership Tenure',
      passed: membershipMonths >= rules.minMembershipMonths,
      detail: `${membershipMonths} mo / req ${rules.minMembershipMonths} mo`,
    },
    {
      label: 'Retirement Service Rule',
      passed:
        remainingServiceMonths >= tenureMonths &&
        remainingServiceMonths >= rules.minRemainingServiceMonths,
      detail: member.retirementDate
        ? `${remainingServiceMonths} mo left vs ${tenureMonths} mo loan (Ret: ${member.retirementDate})`
        : 'Retirement date missing on member profile',
    },
    {
      label: `Salary Deduction Cap (${rules.maxDeductionPct}%)`,
      passed: totalWithNew <= maxAllowedDeduction,
      detail: `${formatINR(totalWithNew)} / max ${formatINR(maxAllowedDeduction)}`,
    },
    {
      label: `Share Linking (${rules.shareLinkingPct}%)`,
      passed: member.shareBalance >= requiredShareAmount,
      detail: `Have ${formatINR(member.shareBalance)} / req ${formatINR(requiredShareAmount)}`,
    },
  ];

  if (params.guarantor1ActiveCount !== undefined) {
    checks.push({
      label: 'Guarantor 1 Capacity',
      passed: params.guarantor1ActiveCount < rules.maxGuarantorCount,
      detail: `${params.guarantor1ActiveCount} / max ${rules.maxGuarantorCount} active`,
    });
  }
  if (params.guarantor2ActiveCount !== undefined) {
    checks.push({
      label: 'Guarantor 2 Capacity',
      passed: params.guarantor2ActiveCount < rules.maxGuarantorCount,
      detail: `${params.guarantor2ActiveCount} / max ${rules.maxGuarantorCount} active`,
    });
  }

  return {
    eligible: checks.every((c) => c.passed),
    checks,
    remainingServiceMonths,
    existingMonthlyDeductions,
    proposedEmi: emiInfo.emi,
    maxAllowedDeduction,
    requiredShareAmount,
  };
}

export function sumRecoveryItems(items: RecoveryItem[]) {
  return items.reduce(
    (acc, item) => ({
      demandSubscription: acc.demandSubscription + item.demandSubscription,
      demandRd: acc.demandRd + item.demandRd,
      demandLoanPrincipal: acc.demandLoanPrincipal + item.demandLoanPrincipal,
      demandLoanInterest: acc.demandLoanInterest + item.demandLoanInterest,
      demandOther: acc.demandOther + item.demandOther,
      demandTotal: acc.demandTotal + item.demandTotal,
      actualSubscription: acc.actualSubscription + item.actualSubscription,
      actualRd: acc.actualRd + item.actualRd,
      actualLoanPrincipal: acc.actualLoanPrincipal + item.actualLoanPrincipal,
      actualLoanInterest: acc.actualLoanInterest + item.actualLoanInterest,
      actualOther: acc.actualOther + item.actualOther,
      actualTotal: acc.actualTotal + item.actualTotal,
    }),
    {
      demandSubscription: 0,
      demandRd: 0,
      demandLoanPrincipal: 0,
      demandLoanInterest: 0,
      demandOther: 0,
      demandTotal: 0,
      actualSubscription: 0,
      actualRd: 0,
      actualLoanPrincipal: 0,
      actualLoanInterest: 0,
      actualOther: 0,
      actualTotal: 0,
    }
  );
}

export function exportRecoveryCsv(
  sheetNo: string,
  branchName: string,
  month: string,
  items: RecoveryItem[]
): void {
  const headers = [
    'Customer ID',
    'Emp Code',
    'Member Name',
    'Demand Subscription',
    'Demand RD',
    'Demand Loan Principal',
    'Demand Loan Interest',
    'Demand Other',
    'Demand Total',
    'Actual Subscription',
    'Actual RD',
    'Actual Loan Principal',
    'Actual Loan Interest',
    'Actual Other',
    'Actual Total',
    'Remark',
  ];
  const rows = items.map((it) => [
    it.customerId,
    it.empCode,
    `"${it.memberName.replace(/"/g, '""')}"`,
    it.demandSubscription,
    it.demandRd,
    it.demandLoanPrincipal,
    it.demandLoanInterest,
    it.demandOther,
    it.demandTotal,
    it.actualSubscription,
    it.actualRd,
    it.actualLoanPrincipal,
    it.actualLoanInterest,
    it.actualOther,
    it.actualTotal,
    `"${(it.remark || '').replace(/"/g, '""')}"`,
  ]);
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sheetNo}_${branchName.replace(/\s+/g, '_')}_${month}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
