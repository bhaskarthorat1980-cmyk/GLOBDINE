import React, { useState } from 'react';
import { Check, CheckCircle2, Plus, X, XCircle } from 'lucide-react';
import {
  advanceLoanApplication,
  openDepositAccount,
  sanctionLoan,
  submitLoanApplication,
} from '../services/db';
import type {
  Deposit,
  Loan,
  LoanApplication,
  Member,
  Scheme,
  Society,
  UiLanguage,
  UserRole,
} from '../types/models';
import {
  calculateFDMaturity,
  calculateLoanEMI,
  calculateRDMaturity,
  DEFAULT_MCS_LOAN_RULES,
  evaluateLoanEligibility,
  formatINR,
  todayISO,
} from '../utils/finance';
import { t } from '../utils/i18n';
import { EnglishTextInput } from './EnglishTextInput';

interface DepositsViewProps {
  lang: UiLanguage;
  societyId: string;
  members: Member[];
  schemes: Scheme[];
  deposits: Deposit[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
}

export const DepositsView: React.FC<DepositsViewProps> = ({
  lang,
  societyId,
  members,
  schemes,
  deposits,
  canManage,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<'all' | 'fd' | 'rd'>('all');
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const depositSchemes = schemes.filter((s) => s.schemeType === 'fd' || s.schemeType === 'rd');
  const [form, setForm] = useState({
    memberId: members[0]?.id || '',
    schemeId: depositSchemes[0]?.id || '',
    accountNo: '',
    amount: '25000',
    startDate: todayISO(),
  });

  const selectedScheme = depositSchemes.find((s) => s.id === (form.schemeId || depositSchemes[0]?.id));
  const selectedMember = members.find((m) => m.id === (form.memberId || members[0]?.id));
  const amountNum = Number(form.amount) || 0;
  const estMaturity = selectedScheme
    ? selectedScheme.schemeType === 'fd'
      ? calculateFDMaturity(amountNum, selectedScheme.interestRate, selectedScheme.tenureMonths, selectedScheme.calculationMethod)
      : calculateRDMaturity(amountNum, selectedScheme.interestRate, selectedScheme.tenureMonths, selectedScheme.calculationMethod)
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember || !selectedScheme) {
      setError('Please select a valid member and FD/RD scheme.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await openDepositAccount({
        societyId,
        member: selectedMember,
        scheme: selectedScheme,
        accountNo: form.accountNo,
        amount: amountNum,
        startDate: form.startDate,
      });
      await onRefresh();
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const filtered = deposits.filter((d) => filter === 'all' || d.depositType === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(['all', 'fd', 'rd'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
                filter === k ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600'
              }`}
            >
              {k === 'all' ? 'All Deposits' : k.toUpperCase()}
            </button>
          ))}
        </div>
        {canManage ? (
          <button
            type="button"
            disabled={members.length === 0 || depositSchemes.length === 0}
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {t(lang, 'openDeposit')}
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>
      ) : null}

      {showForm ? (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#0F2744]">{t(lang, 'openDeposit')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'member')}*</label>
              <select
                value={form.memberId || members[0]?.id || ''}
                onChange={(e) => setForm({ ...form, memberId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.customerId} — {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Scheme*</label>
              <select
                value={form.schemeId || depositSchemes[0]?.id || ''}
                onChange={(e) => setForm({ ...form, schemeId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {depositSchemes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.schemeType.toUpperCase()} · {s.name} ({s.interestRate}%)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {selectedScheme?.schemeType === 'rd' ? 'Monthly Installment (INR)' : 'FD Principal (INR)'}
              </label>
              <input
                type="number"
                min={100}
                required
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Account No (optional)</label>
              <input
                type="text"
                placeholder="Auto"
                value={form.accountNo}
                onChange={(e) => setForm({ ...form, accountNo: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          {selectedScheme ? (
            <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5">
              Est. Maturity after {selectedScheme.tenureMonths} months at {selectedScheme.interestRate}%:{' '}
              <strong className="font-mono text-[#0F766E]">{formatINR(estMaturity)}</strong>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-teal-800"
            >
              {busy ? 'Opening...' : t(lang, 'save')}
            </button>
          </div>
        </form>
      ) : null}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 text-center">No deposit accounts yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Account No</th>
                  <th className="py-2.5 px-4 font-medium">Member</th>
                  <th className="py-2.5 px-4 font-medium">Scheme</th>
                  <th className="py-2.5 px-4 font-medium text-right">Rate</th>
                  <th className="py-2.5 px-4 font-medium text-right">Balance</th>
                  <th className="py-2.5 px-4 font-medium text-right">Maturity</th>
                  <th className="py-2.5 px-4 font-medium text-right">Maturity Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#0F2744]">
                      {d.accountNo}
                      <div className="text-[11px] text-slate-400 font-normal">{d.depositType.toUpperCase()}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{d.memberName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{d.customerId}</div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">
                      {d.schemeName}
                      {d.depositType === 'rd' ? (
                        <div className="text-slate-500 font-mono">{formatINR(d.monthlyInstallment)}/mo</div>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">{d.interestRate}%</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums font-medium text-[#0F766E]">
                      {formatINR(d.balance)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">
                      {formatINR(d.maturityAmount)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right text-slate-600">{d.maturityDate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

interface LoansViewProps {
  lang: UiLanguage;
  society?: Society;
  societyId: string;
  members: Member[];
  schemes: Scheme[];
  loans: Loan[];
  loanApplications: LoanApplication[];
  canManage: boolean;
  userRole: UserRole;
  actorName: string;
  onRefresh: () => Promise<void>;
}

export const LoansView: React.FC<LoansViewProps> = ({
  lang,
  society,
  societyId,
  members,
  schemes,
  loans,
  loanApplications,
  canManage,
  userRole,
  actorName,
  onRefresh,
}) => {
  const [mode, setMode] = useState<'none' | 'apply' | 'sanction'>('none');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [meetingDate, setMeetingDate] = useState(todayISO());
  const [resolutionNo, setResolutionNo] = useState('');

  const loanSchemes = schemes.filter((s) => s.schemeType === 'loan');
  const rules = society?.loanRules || DEFAULT_MCS_LOAN_RULES;

  const [form, setForm] = useState({
    memberId: members[0]?.id || '',
    schemeId: loanSchemes[0]?.id || '',
    loanNo: '',
    sanctionedAmount: '100000',
    tenureMonths: String(loanSchemes[0]?.tenureMonths || 36),
    disbursementDate: todayISO(),
    purpose: 'Personal / Family Need',
    guarantor1Id: members[1]?.id || '',
    guarantor2Id: members[2]?.id || '',
    guarantor1Name: '',
    guarantor2Name: '',
  });

  const selectedMember = members.find((m) => m.id === (form.memberId || members[0]?.id));
  const selectedScheme = loanSchemes.find((s) => s.id === (form.schemeId || loanSchemes[0]?.id));
  const g1 = members.find((m) => m.id === form.guarantor1Id && m.id !== selectedMember?.id);
  const g2 = members.find(
    (m) => m.id === form.guarantor2Id && m.id !== selectedMember?.id && m.id !== g1?.id
  );

  const countActiveGuarantees = (memberId: string) =>
    loans.filter(
      (l) => l.status === 'active' && (l.guarantor1MemberId === memberId || l.guarantor2MemberId === memberId)
    ).length;

  const amountNum = Number(form.sanctionedAmount) || 0;
  const tenureNum = Number(form.tenureMonths) || selectedScheme?.tenureMonths || 36;

  const emiPreview = selectedScheme
    ? calculateLoanEMI(
        amountNum,
        selectedScheme.interestRate,
        tenureNum,
        selectedScheme.calculationMethod === 'flat' ? 'flat' : 'reducing'
      )
    : null;

  const eligibility =
    selectedMember && selectedScheme
      ? evaluateLoanEligibility({
          member: selectedMember,
          scheme: selectedScheme,
          requestedAmount: amountNum,
          tenureMonths: tenureNum,
          requestDate: form.disbursementDate || todayISO(),
          rules,
          existingActiveLoans: loans,
          guarantor1ActiveCount: g1 ? countActiveGuarantees(g1.id) : undefined,
          guarantor2ActiveCount: g2 ? countActiveGuarantees(g2.id) : undefined,
        })
      : null;

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember || !selectedScheme) {
      setError('Please select a member and loan scheme.');
      return;
    }
    if (!g1 || !g2) {
      setError('Select two distinct guarantor members.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await submitLoanApplication({
        societyId,
        member: selectedMember,
        scheme: selectedScheme,
        requestedAmount: amountNum,
        tenureMonths: tenureNum,
        purpose: form.purpose,
        requestDate: form.disbursementDate || todayISO(),
        guarantor1: g1,
        guarantor2: g2,
      });
      await onRefresh();
      setMode('none');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSanctionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember || !selectedScheme) {
      setError('Please select a member and loan scheme.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await sanctionLoan({
        societyId,
        member: selectedMember,
        scheme: selectedScheme,
        loanNo: form.loanNo,
        sanctionedAmount: amountNum,
        tenureMonths: tenureNum,
        disbursementDate: form.disbursementDate,
        guarantor1MemberId: g1?.id,
        guarantor1Name: g1?.fullName || form.guarantor1Name,
        guarantor2MemberId: g2?.id,
        guarantor2Name: g2?.fullName || form.guarantor2Name,
      });
      await onRefresh();
      setMode('none');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAdvance = async (
    app: LoanApplication,
    stage: 'guarantor1' | 'guarantor2' | 'director' | 'secretary' | 'chairman',
    decision: 'approved' | 'rejected'
  ) => {
    setError('');
    setBusy(true);
    try {
      await advanceLoanApplication({
        app,
        stage,
        decision,
        actorName,
        meetingDate: stage === 'secretary' ? meetingDate : undefined,
        resolutionNo: stage === 'secretary' ? resolutionNo : undefined,
        member: members.find((m) => m.id === app.memberId),
        scheme: schemes.find((s) => s.id === app.schemeId),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const isGovApprover = ['super_admin', 'society_admin', 'director', 'secretary', 'chairman'].includes(userRole);
  const canActAsDirector = canManage || userRole === 'director';
  const canActAsSecretary = canManage || userRole === 'secretary';
  const canActAsChairman = canManage || userRole === 'chairman';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2744]">{t(lang, 'navLoans')}</h2>
          <p className="text-xs text-slate-500">
            MCS eligibility checks, online Guarantor → Director → Secretary → Chairman workflow, and date-exact interest tracking.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={members.length === 0 || loanSchemes.length === 0}
            onClick={() => setMode((m) => (m === 'apply' ? 'none' : 'apply'))}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Online Application
          </button>
          {canManage ? (
            <button
              type="button"
              disabled={members.length === 0 || loanSchemes.length === 0}
              onClick={() => setMode((m) => (m === 'sanction' ? 'none' : 'sanction'))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Direct Sanction
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>
      ) : null}

      {mode !== 'none' ? (
        <form
          onSubmit={mode === 'apply' ? handleApplySubmit : handleSanctionSubmit}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-[#0F2744]">
            {mode === 'apply' ? 'Submit Online Loan Application (Workflow)' : 'Direct Loan Sanction & Disbursement'}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'member')}*</label>
              <select
                value={form.memberId || members[0]?.id || ''}
                onChange={(e) => setForm({ ...form, memberId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.customerId} — {m.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Loan Scheme*</label>
              <select
                value={form.schemeId || loanSchemes[0]?.id || ''}
                onChange={(e) => {
                  const sc = loanSchemes.find((x) => x.id === e.target.value);
                  setForm({
                    ...form,
                    schemeId: e.target.value,
                    tenureMonths: sc ? String(sc.tenureMonths) : form.tenureMonths,
                  });
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {loanSchemes.map((s) => (
                  <option key={s.id} value={s.id}>
                    GL-{s.glCode} · {s.name} ({s.interestRate}%)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amount (INR)</label>
              <input
                type="number"
                min={1000}
                required
                value={form.sanctionedAmount}
                onChange={(e) => setForm({ ...form, sanctionedAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tenure (Months)</label>
              <input
                type="number"
                min={1}
                required
                value={form.tenureMonths}
                onChange={(e) => setForm({ ...form, tenureMonths: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {mode === 'apply' ? 'Application Date' : 'Disbursement Date'}
              </label>
              <input
                type="date"
                value={form.disbursementDate}
                onChange={(e) => setForm({ ...form, disbursementDate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            {mode === 'apply' ? (
              <EnglishTextInput
                lang={lang}
                label="Loan Purpose (English)"
                value={form.purpose}
                onChange={(v) => setForm({ ...form, purpose: v })}
              />
            ) : (
              <EnglishTextInput
                lang={lang}
                label="Loan No (optional — auto GL)"
                placeholder="Auto"
                value={form.loanNo}
                onChange={(v) => setForm({ ...form, loanNo: v.toUpperCase() })}
              />
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Guarantor 1 {mode === 'apply' ? '*' : '(optional)'}
              </label>
              <select
                value={form.guarantor1Id}
                onChange={(e) => setForm({ ...form, guarantor1Id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Member</option>
                {members
                  .filter((m) => m.id !== selectedMember?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.customerId} — {m.fullName}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Guarantor 2 {mode === 'apply' ? '*' : '(optional)'}
              </label>
              <select
                value={form.guarantor2Id}
                onChange={(e) => setForm({ ...form, guarantor2Id: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Member</option>
                {members
                  .filter((m) => m.id !== selectedMember?.id && m.id !== g1?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.customerId} — {m.fullName}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {emiPreview ? (
            <div className="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex flex-wrap gap-6">
              <span>Monthly EMI: <strong className="font-mono text-[#0F2744]">{formatINR(emiPreview.emi)}</strong></span>
              <span>First Principal: <strong className="font-mono">{formatINR(emiPreview.firstMonthPrincipal)}</strong></span>
              <span>First Interest: <strong className="font-mono text-[#0F766E]">{formatINR(emiPreview.firstMonthInterest)}</strong></span>
            </div>
          ) : null}

          {eligibility ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
              {eligibility.checks.map((c) => (
                <div
                  key={c.label}
                  className={`flex items-start gap-2 px-3 py-2 rounded-lg border text-xs ${
                    c.passed
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50/70 border-amber-200 text-amber-900'
                  }`}
                >
                  {c.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-amber-700 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-medium leading-tight">{c.label}</div>
                    <div className="text-[11px] font-mono opacity-80 truncate">{c.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode('none')}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
            >
              {busy ? 'Saving...' : mode === 'apply' ? 'Submit Application' : 'Sanction & Disburse'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Approval Queue */}
      {loanApplications.length > 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[#0F2744]">
              Online Loan Applications & Approval Queue ({loanApplications.length})
            </h3>
            {canActAsSecretary ? (
              <div className="flex items-center gap-2 text-xs">
                <input
                  type="date"
                  value={meetingDate}
                  onChange={(e) => setMeetingDate(e.target.value)}
                  className="px-2 py-1 font-mono border border-slate-300 rounded"
                  title="Meeting Date for Secretary resolution"
                />
                <input
                  type="text"
                  placeholder="Resolution No (e.g. RES-12)"
                  value={resolutionNo}
                  onChange={(e) => setResolutionNo(e.target.value)}
                  className="px-2 py-1 font-mono border border-slate-300 rounded w-44"
                />
              </div>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Applicant / Scheme</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount / EMI</th>
                  <th className="py-2.5 px-4 font-medium">Guarantors</th>
                  <th className="py-2.5 px-4 font-medium">Stage Status</th>
                  <th className="py-2.5 px-4 font-medium text-right">Workflow Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loanApplications.map((app) => (
                  <tr key={app.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{app.memberName}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {app.customerId} · {app.schemeName} ({app.requestDate})
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">
                      <div className="font-semibold text-[#0F2744]">{formatINR(app.requestedAmount)}</div>
                      <div className="text-slate-500">EMI {formatINR(app.estimatedEmi)}</div>
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-slate-600 space-y-0.5">
                      <div>
                        1. {app.guarantor1Name}:{' '}
                        <span className="font-medium">{app.guarantor1Status}</span>
                      </div>
                      <div>
                        2. {app.guarantor2Name}:{' '}
                        <span className="font-medium">{app.guarantor2Status}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs">
                      <div className="font-medium text-[#0F766E]">{app.status.replace(/_/g, ' ').toUpperCase()}</div>
                      {app.disbursedLoanNo ? (
                        <div className="font-mono text-[11px] text-slate-500">Loan: {app.disbursedLoanNo}</div>
                      ) : app.resolutionNo ? (
                        <div className="font-mono text-[11px] text-slate-500">Res: {app.resolutionNo}</div>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {app.status === 'pending_guarantors' && isGovApprover ? (
                        <div className="inline-flex flex-wrap justify-end gap-1">
                          {app.guarantor1Status === 'pending' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleAdvance(app, 'guarantor1', 'approved')}
                              className="px-2 py-1 text-[11px] font-medium bg-slate-800 text-white rounded hover:bg-slate-700"
                            >
                              Mark G1 OK
                            </button>
                          ) : null}
                          {app.guarantor2Status === 'pending' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleAdvance(app, 'guarantor2', 'approved')}
                              className="px-2 py-1 text-[11px] font-medium bg-slate-800 text-white rounded hover:bg-slate-700"
                            >
                              Mark G2 OK
                            </button>
                          ) : null}
                        </div>
                      ) : app.status === 'pending_director' && canActAsDirector ? (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAdvance(app, 'director', 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-700 text-white rounded"
                          >
                            <Check className="w-3 h-3" /> Director OK
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAdvance(app, 'director', 'rejected')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-red-300 text-red-700 rounded"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : app.status === 'pending_secretary' && canActAsSecretary ? (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAdvance(app, 'secretary', 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-700 text-white rounded"
                          >
                            <Check className="w-3 h-3" /> Record Res
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAdvance(app, 'secretary', 'rejected')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-red-300 text-red-700 rounded"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : app.status === 'pending_chairman' && canActAsChairman ? (
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAdvance(app, 'chairman', 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-[#0F766E] text-white rounded"
                          >
                            <Check className="w-3 h-3" /> Disburse
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAdvance(app, 'chairman', 'rejected')}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs border border-red-300 text-red-700 rounded"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loans.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 text-center">No loans disbursed yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Loan No</th>
                  <th className="py-2.5 px-4 font-medium">Member</th>
                  <th className="py-2.5 px-4 font-medium">Scheme</th>
                  <th className="py-2.5 px-4 font-medium text-right">Sanctioned</th>
                  <th className="py-2.5 px-4 font-medium text-right">Outstanding</th>
                  <th className="py-2.5 px-4 font-medium text-right">EMI</th>
                  <th className="py-2.5 px-4 font-medium text-right">Last Interest Date</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loans.map((ln) => (
                  <tr key={ln.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#0F2744]">{ln.loanNo}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{ln.memberName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{ln.customerId}</div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">
                      {ln.schemeName} · {ln.interestRate}%
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">
                      {formatINR(ln.sanctionedAmount)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums font-semibold text-[#0F2744]">
                      {formatINR(ln.outstandingPrincipal)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">
                      {formatINR(ln.emiAmount)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right text-slate-600">{ln.lastInterestDate}</td>
                    <td className="py-2.5 px-4 text-right text-xs font-medium">
                      <span className={ln.status === 'closed' ? 'text-slate-500' : 'text-emerald-700'}>
                        {ln.status.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
