import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Plus } from 'lucide-react';
import type {
  Branch,
  Deposit,
  Loan,
  Member,
  RecoverySheet,
  Society,
  UiLanguage,
} from '../types/models';
import { formatINR } from '../utils/finance';
import { t } from '../utils/i18n';

interface DashboardViewProps {
  lang: UiLanguage;
  societies: Society[];
  branches: Branch[];
  members: Member[];
  deposits: Deposit[];
  loans: Loan[];
  recoverySheets: RecoverySheet[];
  canManage: boolean;
  onInitializeStarter: () => void;
  initializing: boolean;
  onNavigate: (tab: string) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  lang,
  societies,
  branches,
  members,
  deposits,
  loans,
  recoverySheets,
  canManage,
  onInitializeStarter,
  initializing,
  onNavigate,
}) => {
  const totalShare = members.reduce((s, m) => s + (m.shareBalance || 0), 0);
  const totalSavings = members.reduce((s, m) => s + (m.savingsBalance || 0), 0);
  const totalDepositBal = deposits
    .filter((d) => d.status === 'active')
    .reduce((s, d) => s + (d.balance || 0), 0);
  const totalLoanOut = loans
    .filter((l) => l.status === 'active')
    .reduce((s, l) => s + (l.outstandingPrincipal || 0), 0);
  const pendingRecovery = recoverySheets
    .filter((r) => r.status !== 'posted')
    .reduce((s, r) => s + (r.totalAdjusted || r.totalDemand || 0), 0);
  const postedRecovery = recoverySheets
    .filter((r) => r.status === 'posted')
    .reduce((s, r) => s + (r.totalPosted || 0), 0);

  const branchChartData = branches.slice(0, 8).map((br) => {
    const brLoans = loans
      .filter((l) => l.branchId === br.id && l.status === 'active')
      .reduce((s, l) => s + l.outstandingPrincipal, 0);
    const brDeposits = deposits
      .filter((d) => d.branchId === br.id && d.status === 'active')
      .reduce((s, d) => s + d.balance, 0);
    return {
      branch: br.code,
      Loans: Math.round(brLoans),
      Deposits: Math.round(brDeposits),
    };
  });

  if (societies.length === 0 && canManage) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 max-w-2xl">
        <h2 className="text-xl font-semibold text-[#0F2744] mb-2">
          {t(lang, 'noDataTitle')}
        </h2>
        <p className="text-sm text-slate-600 mb-6 leading-relaxed">
          Register your first employee cooperative society manually under Register Societies, or initialize a sample Globedyne Employee Cooperative Credit Society with 2 branches, Loan/RD/FD schemes (GL codes), and 2 active members.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onInitializeStarter}
            disabled={initializing}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            {initializing ? 'Creating...' : 'Initialize Sample Society'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('societies')}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            {t(lang, 'addSociety')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500 mb-1">{t(lang, 'totalMembers')}</div>
          <div className="text-xl font-semibold text-[#0F2744] font-mono tabular-nums">
            {members.filter((m) => m.status === 'active').length}
          </div>
          <div className="text-xs text-slate-500 mt-1">{branches.length} {t(lang, 'branch')}</div>
        </div>
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500 mb-1">{t(lang, 'totalShareCapital')}</div>
          <div className="text-lg font-semibold text-[#0F2744] font-mono tabular-nums">
            {formatINR(totalShare)}
          </div>
          <div className="text-xs text-slate-500 mt-1">GL-1</div>
        </div>
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500 mb-1">{t(lang, 'totalSavings')}</div>
          <div className="text-lg font-semibold text-[#0F766E] font-mono tabular-nums">
            {formatINR(totalSavings)}
          </div>
          <div className="text-xs text-slate-500 mt-1">GL-2</div>
        </div>
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500 mb-1">{t(lang, 'totalDeposits')}</div>
          <div className="text-lg font-semibold text-[#0F766E] font-mono tabular-nums">
            {formatINR(totalDepositBal)}
          </div>
          <div className="text-xs text-slate-500 mt-1">{deposits.length} accounts</div>
        </div>
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500 mb-1">{t(lang, 'activeLoans')}</div>
          <div className="text-lg font-semibold text-[#0F2744] font-mono tabular-nums">
            {formatINR(totalLoanOut)}
          </div>
          <div className="text-xs text-slate-500 mt-1">{loans.filter((l) => l.status === 'active').length} active</div>
        </div>
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500 mb-1">{t(lang, 'pendingRecovery')}</div>
          <div className="text-lg font-semibold text-amber-700 font-mono tabular-nums">
            {formatINR(pendingRecovery)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {recoverySheets.filter((r) => r.status !== 'posted').length} sheets
          </div>
        </div>
        <div className="bg-white p-4">
          <div className="text-xs text-slate-500 mb-1">{t(lang, 'postedRecovery')}</div>
          <div className="text-lg font-semibold text-emerald-700 font-mono tabular-nums">
            {formatINR(postedRecovery)}
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {recoverySheets.filter((r) => r.status === 'posted').length} posted
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2744]">Branch Portfolio Overview</h3>
              <p className="text-xs text-slate-500">Active loans vs deposits across branches (INR)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('societies')}
              className="text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0"
            >
              {t(lang, 'navSocieties')}
            </button>
          </div>
          {branchChartData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-slate-400 py-12">
              No branch portfolio data yet.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={branchChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="branch" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                  <Tooltip
                    formatter={(val: unknown) => formatINR(Number(val))}
                    contentStyle={{ borderRadius: 8, border: '1px solid #CBD5E1', fontSize: 12 }}
                  />
                  <Bar dataKey="Deposits" fill="#0F766E" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Loans" fill="#0F2744" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h3 className="text-sm font-semibold text-[#0F2744]">{t(lang, 'navRecovery')}</h3>
            <button
              type="button"
              onClick={() => onNavigate('recovery')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0F766E] hover:underline whitespace-nowrap shrink-0"
            >
              Open <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recoverySheets.length === 0 ? (
            <div className="flex-1 flex flex-col items-start justify-center py-8">
              <p className="text-sm text-slate-500 mb-4">
                Generate your first monthly branch demand sheet to notify payroll officers and post recoveries by remittance date.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('recovery')}
                className="px-4 py-2 text-xs font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] transition-colors whitespace-nowrap shrink-0"
              >
                {t(lang, 'generateRecovery')}
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 text-left">
                    <th className="py-2 font-medium">Sheet / Branch</th>
                    <th className="py-2 font-medium">Month</th>
                    <th className="py-2 font-medium text-right">Amount</th>
                    <th className="py-2 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recoverySheets.slice(0, 6).map((rs) => (
                    <tr key={rs.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-2">
                        <div className="font-mono text-xs text-[#0F2744]">{rs.sheetNo}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[140px]">{rs.branchName}</div>
                      </td>
                      <td className="py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{rs.recoveryMonth}</td>
                      <td className="py-2.5 font-mono text-xs text-right tabular-nums text-slate-900">
                        {formatINR(rs.status === 'posted' ? rs.totalPosted : rs.totalAdjusted)}
                      </td>
                      <td className="py-2.5 text-right text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            rs.status === 'posted'
                              ? 'text-emerald-700'
                              : rs.status === 'submitted_by_branch'
                                ? 'text-teal-700'
                                : 'text-amber-700'
                          }
                        >
                          {rs.status === 'posted'
                            ? t(lang, 'statusPosted')
                            : rs.status === 'submitted_by_branch'
                              ? t(lang, 'statusSubmitted')
                              : rs.status === 'sent_to_branch'
                                ? t(lang, 'statusSent')
                                : t(lang, 'statusDraft')}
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
    </div>
  );
};
