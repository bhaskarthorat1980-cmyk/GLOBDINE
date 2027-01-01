import React, { useState } from 'react';
import { Bell, Check, CreditCard, Landmark, PiggyBank, ReceiptText, X } from 'lucide-react';
import { advanceLoanApplication } from '../services/db';
import type {
  Branch,
  Deposit,
  LedgerTransaction,
  Loan,
  LoanApplication,
  Member,
  MemberNotification,
  Society,
  UiLanguage,
  WithdrawalRequest,
} from '../types/models';
import { formatINR } from '../utils/finance';
import { t } from '../utils/i18n';

interface MemberMobileAppProps {
  lang: UiLanguage;
  society?: Society;
  branches: Branch[];
  members: Member[];
  deposits: Deposit[];
  loans: Loan[];
  loanApplications?: LoanApplication[];
  withdrawalRequests?: WithdrawalRequest[];
  notifications?: MemberNotification[];
  transactions: LedgerTransaction[];
  lockedMemberId?: string;
  onRefresh?: () => Promise<void>;
}

export const MemberMobileApp: React.FC<MemberMobileAppProps> = ({
  lang,
  society,
  branches,
  members,
  deposits,
  loans,
  loanApplications = [],
  withdrawalRequests = [],
  notifications = [],
  transactions,
  lockedMemberId,
  onRefresh,
}) => {
  const [selectedId, setSelectedId] = useState(lockedMemberId || members[0]?.id || '');
  const [subTab, setSubTab] = useState<'summary' | 'deposits' | 'loans' | 'passbook'>('summary');
  const [busyId, setBusyId] = useState('');

  const member = members.find((m) => m.id === (lockedMemberId || selectedId || members[0]?.id));
  if (!member) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        No member profile is linked to this login yet. Ask your Society Admin to link your email to your Customer ID.
      </div>
    );
  }

  const branch = branches.find((b) => b.id === member.branchId);
  const myDeposits = deposits.filter((d) => d.memberId === member.id);
  const myLoans = loans.filter((l) => l.memberId === member.id);
  const myTxns = transactions
    .filter((tx) => tx.memberId === member.id)
    .sort((a, b) => (b.postingDate || '').localeCompare(a.postingDate || ''));

  const myWithdrawals = withdrawalRequests.filter((w) => w.memberId === member.id);
  const myNotifs = notifications.filter((n) => n.memberId === member.id);
  const guarantorRequests = loanApplications.filter(
    (app) =>
      app.status === 'pending_guarantors' &&
      ((app.guarantor1Id === member.id && app.guarantor1Status === 'pending') ||
        (app.guarantor2Id === member.id && app.guarantor2Status === 'pending'))
  );

  const handleGuarantorDecision = async (app: LoanApplication, decision: 'approved' | 'rejected') => {
    setBusyId(app.id);
    try {
      const stage = app.guarantor1Id === member.id ? 'guarantor1' : 'guarantor2';
      await advanceLoanApplication({
        app,
        stage,
        decision,
        actorName: member.fullName,
      });
      if (onRefresh) await onRefresh();
    } finally {
      setBusyId('');
    }
  };

  const totalDep = myDeposits.reduce((s, d) => s + d.balance, 0);
  const totalLoan = myLoans.filter((l) => l.status === 'active').reduce((s, l) => s + l.outstandingPrincipal, 0);

  return (
    <div className="space-y-6">
      {!lockedMemberId && members.length > 1 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
          <span className="text-xs font-medium text-slate-600">Preview Member Account</span>
          <select
            value={member.id}
            onChange={(e) => setSelectedId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.customerId} — {m.fullName}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        {/* Member Header Card */}
        <div className="bg-[#0F2744] text-white p-5">
          <div className="text-[11px] text-teal-200 font-medium mb-1">
            {society?.name || t(lang, 'appName')}
          </div>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="text-lg font-semibold leading-snug">{member.fullName}</h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {branch?.name || 'Member Branch'} · {member.designation || 'Employee'}
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[10px] text-slate-300">Member / Share / Sav ID</div>
              <div className="font-mono text-sm font-semibold">{member.customerId}</div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-white/15 grid grid-cols-4 gap-2 text-xs">
            <div>
              <div className="text-slate-300 text-[10px]">Shares</div>
              <div className="font-mono font-semibold tabular-nums mt-0.5">
                {formatINR(member.shareBalance)}
              </div>
            </div>
            <div>
              <div className="text-slate-300 text-[10px]">Savings</div>
              <div className="font-mono font-semibold tabular-nums text-sky-200 mt-0.5">
                {formatINR(member.savingsBalance || 0)}
              </div>
            </div>
            <div>
              <div className="text-slate-300 text-[10px]">Deposits</div>
              <div className="font-mono font-semibold tabular-nums text-teal-200 mt-0.5">
                {formatINR(totalDep)}
              </div>
            </div>
            <div>
              <div className="text-slate-300 text-[10px]">Loan Due</div>
              <div className="font-mono font-semibold tabular-nums text-amber-200 mt-0.5">
                {formatINR(totalLoan)}
              </div>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 min-h-[360px] space-y-4">
          {subTab === 'summary' ? (
            <>
              {guarantorRequests.length > 0 ? (
                <div className="border border-amber-200 bg-amber-50/60 rounded-xl p-3.5 space-y-2.5 text-xs">
                  <div className="font-semibold text-amber-900">Pending Guarantor Requests</div>
                  {guarantorRequests.map((app) => (
                    <div key={app.id} className="bg-white border border-amber-200 rounded-lg p-2.5 space-y-2">
                      <div className="flex justify-between font-medium text-slate-900">
                        <span>{app.memberName}</span>
                        <span className="font-mono">{formatINR(app.requestedAmount)}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {app.schemeName} · {app.tenureMonths} mo
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={() => handleGuarantorDecision(app, 'approved')}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium bg-emerald-700 text-white rounded"
                        >
                          <Check className="w-3 h-3" /> Consent
                        </button>
                        <button
                          type="button"
                          disabled={busyId === app.id}
                          onClick={() => handleGuarantorDecision(app, 'rejected')}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-medium border border-red-300 text-red-700 rounded"
                        >
                          <X className="w-3 h-3" /> Decline
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                <div className="font-semibold text-[#0F2744] mb-1">Monthly Salary Deduction</div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t(lang, 'subscription')}</span>
                  <span className="font-mono tabular-nums">{formatINR(member.monthlySubscription)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Active RD Installment</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(
                      myDeposits
                        .filter((d) => d.depositType === 'rd' && d.status === 'active')
                        .reduce((s, d) => s + d.monthlyInstallment, 0)
                    )}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Loan EMI</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(
                      myLoans
                        .filter((l) => l.status === 'active')
                        .reduce((s, l) => s + l.emiAmount, 0)
                    )}
                  </span>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 space-y-1.5 text-xs">
                <div className="font-semibold text-[#0F2744] mb-1">Profile & Nominee</div>
                <div className="flex justify-between"><span className="text-slate-500">Emp Code</span><span className="font-mono">{member.empCode}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Phone</span><span className="font-mono">{member.phone || '—'}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Nominee</span><span>{member.nomineeName || '—'}</span></div>
                <div className="flex justify-between"><span className="text-slate-500">Joined</span><span className="font-mono">{member.joiningDate}</span></div>
              </div>

              {myNotifs.length > 0 ? (
                <div className="border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="font-semibold text-[#0F2744] flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5" /> Alerts
                  </div>
                  {myNotifs.slice(0, 4).map((n) => (
                    <div key={n.id} className="text-[11px] border-t border-slate-100 pt-1.5">
                      <div className="font-medium text-slate-800">{n.title}</div>
                      <div className="text-slate-500">{n.message}</div>
                    </div>
                  ))}
                </div>
              ) : null}

              {myWithdrawals.length > 0 ? (
                <div className="border border-slate-200 rounded-xl p-3.5 space-y-1.5 text-xs">
                  <div className="font-semibold text-[#0F2744]">Withdrawal Requests</div>
                  {myWithdrawals.slice(0, 3).map((w) => (
                    <div key={w.id} className="flex justify-between text-[11px]">
                      <span className="font-mono">{w.accountNo} ({w.requestDate})</span>
                      <span className="font-medium text-[#0F766E]">{w.status.toUpperCase()}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}

          {subTab === 'deposits' ? (
            myDeposits.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">No FD or RD accounts yet.</p>
            ) : (
              <div className="space-y-3">
                {myDeposits.map((d) => (
                  <div key={d.id} className="border border-slate-200 rounded-xl p-3.5 text-xs">
                    <div className="flex justify-between font-medium text-[#0F2744]">
                      <span>{d.schemeName}</span>
                      <span className="font-mono">{d.depositType.toUpperCase()}</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">{d.accountNo}</div>
                    <div className="mt-2 pt-2 border-t border-slate-100 flex justify-between">
                      <span className="text-slate-600">Balance: <strong className="font-mono text-[#0F766E]">{formatINR(d.balance)}</strong></span>
                      <span className="text-slate-600">Mat: <strong className="font-mono">{formatINR(d.maturityAmount)}</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}

          {subTab === 'loans' ? (
            myLoans.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">No active loans.</p>
            ) : (
              <div className="space-y-3">
                {myLoans.map((l) => (
                  <div key={l.id} className="border border-slate-200 rounded-xl p-3.5 text-xs">
                    <div className="flex justify-between font-medium text-[#0F2744]">
                      <span>{l.schemeName}</span>
                      <span className="font-mono">{l.interestRate}%</span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                      {l.loanNo} · Last Int: {l.lastInterestDate}
                    </div>
                    <div className="mt-2 pt-2 border-t border-slate-100 flex justify-between">
                      <span className="text-slate-600">Outstanding: <strong className="font-mono text-[#0F2744]">{formatINR(l.outstandingPrincipal)}</strong></span>
                      <span className="text-slate-600">EMI: <strong className="font-mono">{formatINR(l.emiAmount)}</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}

          {subTab === 'passbook' ? (
            myTxns.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">No transactions posted yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {myTxns.slice(0, 15).map((tx) => (
                  <div key={tx.id} className="px-3 py-2.5 flex items-center justify-between text-xs">
                    <div className="min-w-0 pr-2">
                      <div className="font-medium text-slate-800 truncate">{tx.description}</div>
                      <div className="font-mono text-[11px] text-slate-500">{tx.postingDate}</div>
                    </div>
                    <div
                      className={`font-mono font-semibold tabular-nums whitespace-nowrap ${
                        tx.direction === 'credit' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {tx.direction === 'credit' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}
        </div>

        {/* Bottom Thumb Navigation */}
        <div className="grid grid-cols-4 border-t border-slate-200 bg-slate-50">
          {(
            [
              ['summary', 'Overview', CreditCard],
              ['deposits', 'Deposits', PiggyBank],
              ['loans', 'Loans', Landmark],
              ['passbook', 'Passbook', ReceiptText],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`flex flex-col items-center justify-center py-2.5 text-[11px] font-medium transition-colors ${
                subTab === id ? 'text-[#0F766E] bg-white' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
