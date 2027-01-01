import React, { useState } from 'react';
import { Search } from 'lucide-react';
import type { LedgerTransaction, UiLanguage } from '../types/models';
import { formatINR } from '../utils/finance';
import { t } from '../utils/i18n';

interface LedgerViewProps {
  lang: UiLanguage;
  transactions: LedgerTransaction[];
  initialSearch?: string;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  lang,
  transactions,
  initialSearch = '',
}) => {
  const [search, setSearch] = useState(initialSearch);
  const [typeFilter, setTypeFilter] = useState('all');

  const sorted = [...transactions]
    .filter((tx) => {
      if (typeFilter !== 'all' && tx.txnType !== typeFilter) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        tx.customerId.toLowerCase().includes(q) ||
        tx.memberName.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        (tx.accountRef || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (b.postingDate || '').localeCompare(a.postingDate || ''));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2744]">{t(lang, 'navLedger')}</h2>
          <p className="text-xs text-slate-500">
            Immutable ledger stamped with exact Posting Date for audit and member passbook statements.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Customer ID or name..."
              className="pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg w-56"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">All Types</option>
            <option value="subscription">Subscription</option>
            <option value="rd_installment">RD Installment</option>
            <option value="fd_opening">FD Opening</option>
            <option value="loan_disbursement">Loan Disbursement</option>
            <option value="loan_principal">Loan Principal</option>
            <option value="loan_interest">Loan Interest</option>
            <option value="other_fee">Other Fee</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {sorted.length === 0 ? (
          <div className="p-10 text-sm text-slate-500 text-center">No ledger entries recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Posting Date</th>
                  <th className="py-2.5 px-4 font-medium">Customer ID / Member</th>
                  <th className="py-2.5 px-4 font-medium">Type</th>
                  <th className="py-2.5 px-4 font-medium">Description</th>
                  <th className="py-2.5 px-4 font-medium text-right">Amount</th>
                  <th className="py-2.5 px-4 font-medium text-right">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sorted.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {tx.postingDate}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{tx.memberName}</div>
                      <div className="font-mono text-[11px] text-slate-500">{tx.customerId}</div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {tx.txnType.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-700 max-w-xs truncate">
                      {tx.description}
                    </td>
                    <td
                      className={`py-2.5 px-4 font-mono text-xs text-right tabular-nums font-medium whitespace-nowrap ${
                        tx.direction === 'credit' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {tx.direction === 'credit' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums text-slate-700 whitespace-nowrap">
                      {formatINR(tx.balanceAfter)}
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
