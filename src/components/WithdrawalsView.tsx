import React, { useState } from 'react';
import { Check, X } from 'lucide-react';
import { processWithdrawalRequest, submitWithdrawalRequest } from '../services/db';
import type { Deposit, Member, UiLanguage, WithdrawalRequest } from '../types/models';
import { calculatePrematureDepositWithdrawal, formatINR, todayISO } from '../utils/finance';
import { t } from '../utils/i18n';
import { EnglishTextInput } from './EnglishTextInput';

interface WithdrawalsViewProps {
  lang: UiLanguage;
  societyId: string;
  members: Member[];
  deposits: Deposit[];
  requests: WithdrawalRequest[];
  canApprove: boolean;
  actorName: string;
  onRefresh: () => Promise<void>;
}

export const WithdrawalsView: React.FC<WithdrawalsViewProps> = ({
  lang,
  societyId,
  members,
  deposits,
  requests,
  canApprove,
  actorName,
  onRefresh,
}) => {
  const activeDeposits = deposits.filter((d) => d.status === 'active');
  const [depositId, setDepositId] = useState(activeDeposits[0]?.id || '');
  const [reqDate, setReqDate] = useState(todayISO());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const selectedDep = activeDeposits.find((d) => d.id === (depositId || activeDeposits[0]?.id));
  const preview = selectedDep ? calculatePrematureDepositWithdrawal(selectedDep, reqDate) : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDep) return;
    const member = members.find((m) => m.id === selectedDep.memberId);
    if (!member) return;
    setError('');
    setBusy(true);
    try {
      await submitWithdrawalRequest({
        societyId,
        member,
        deposit: selectedDep,
        requestDate: reqDate,
        reason,
      });
      await onRefresh();
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (req: WithdrawalRequest, decision: 'approved' | 'rejected') => {
    setError('');
    setBusy(true);
    try {
      await processWithdrawalRequest({ request: req, decision, processedBy: actorName });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[#0F2744]">{t(lang, 'navWithdrawals')}</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Premature FD/RD payout calculator applying scheme lock-in and reduced interest rates automatically.
        </p>
      </div>

      {error ? (
        <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>
      ) : null}

      {activeDeposits.length > 0 ? (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#0F2744]">New FD / RD Withdrawal Request</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Active Deposit Account</label>
              <select
                value={depositId || activeDeposits[0]?.id || ''}
                onChange={(e) => setDepositId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {activeDeposits.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.accountNo} · {d.memberName} ({formatINR(d.balance)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Withdrawal Date</label>
              <input
                type="date"
                value={reqDate}
                onChange={(e) => setReqDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <EnglishTextInput
              lang={lang}
              label="Reason (English)"
              placeholder="Medical / Education"
              value={reason}
              onChange={setReason}
            />
          </div>

          {preview ? (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
              <div>
                <div className="text-slate-500">Elapsed</div>
                <div className="font-mono font-semibold text-slate-900">{preview.elapsedDays} days ({preview.elapsedMonths} mo)</div>
              </div>
              <div>
                <div className="text-slate-500">Mode</div>
                <div className={`font-semibold ${preview.isPremature ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {preview.isPremature ? 'Premature' : 'Matured'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Applied Rate</div>
                <div className="font-mono font-semibold">{preview.appliedRate}% p.a.</div>
              </div>
              <div>
                <div className="text-slate-500">Interest</div>
                <div className="font-mono font-semibold text-[#0F766E]">{formatINR(preview.calculatedInterest)}</div>
              </div>
              <div>
                <div className="text-slate-500">Net Payable</div>
                <div className="font-mono font-bold text-[#0F2744]">{formatINR(preview.netPayable)}</div>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] disabled:opacity-50"
            >
              {busy ? 'Submitting...' : 'Submit Withdrawal Request'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {requests.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 text-center">No withdrawal requests submitted yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Account / Member</th>
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium">Type</th>
                  <th className="py-2.5 px-4 font-medium text-right">Principal</th>
                  <th className="py-2.5 px-4 font-medium text-right">Interest</th>
                  <th className="py-2.5 px-4 font-medium text-right">Net Payable</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status / Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-mono text-xs font-medium text-[#0F2744]">{r.accountNo}</div>
                      <div className="text-xs text-slate-600">{r.memberName}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{r.requestDate}</td>
                    <td className="py-2.5 px-4 text-xs">
                      {r.depositType.toUpperCase()} · {r.isPremature ? 'Premature' : 'Matured'} ({r.appliedInterestRate}%)
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">{formatINR(r.principalBalance)}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums text-[#0F766E]">
                      {formatINR(r.calculatedInterest)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums font-semibold text-[#0F2744]">
                      {formatINR(r.netPayable)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {r.status === 'pending' && canApprove ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDecision(r, 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-emerald-700 text-white rounded hover:bg-emerald-800"
                          >
                            <Check className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDecision(r, 'rejected')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-red-300 text-red-700 rounded hover:bg-red-50"
                          >
                            <X className="w-3.5 h-3.5" /> Reject
                          </button>
                        </div>
                      ) : (
                        <span
                          className={`text-xs font-medium ${
                            r.status === 'approved'
                              ? 'text-emerald-700'
                              : r.status === 'rejected'
                                ? 'text-red-700'
                                : 'text-amber-700'
                          }`}
                        >
                          {r.status.toUpperCase()}
                        </span>
                      )}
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
