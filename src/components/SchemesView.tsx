import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { createScheme } from '../services/db';
import type { CalculationMethod, Scheme, SchemeType, UiLanguage } from '../types/models';
import { sanitizeCode } from '../utils/englishGuard';
import {
  calculateFDMaturity,
  calculateLoanEMI,
  calculateRDMaturity,
  formatINR,
} from '../utils/finance';
import { t } from '../utils/i18n';
import { EnglishTextInput } from './EnglishTextInput';

interface SchemesViewProps {
  lang: UiLanguage;
  societyId: string;
  schemes: Scheme[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
}

export const SchemesView: React.FC<SchemesViewProps> = ({
  lang,
  societyId,
  schemes,
  canManage,
  onRefresh,
}) => {
  const [filter, setFilter] = useState<'all' | SchemeType>('all');
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    code: '',
    glCode: '15',
    name: '',
    schemeType: 'loan' as SchemeType,
    interestRate: '11.5',
    prematureInterestRate: '0',
    minLockInMonths: '0',
    tenureMonths: '36',
    minAmount: '10000',
    maxAmount: '500000',
    calculationMethod: 'reducing' as CalculationMethod,
    penaltyRate: '2',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!societyId) return;
    setError('');
    setBusy(true);
    try {
      await createScheme({
        societyId,
        code: form.code,
        glCode: Number(form.glCode) || 15,
        name: form.name,
        schemeType: form.schemeType,
        interestRate: Number(form.interestRate),
        prematureInterestRate: Number(form.prematureInterestRate) || 0,
        minLockInMonths: Number(form.minLockInMonths) || 0,
        tenureMonths: Number(form.tenureMonths),
        minAmount: Number(form.minAmount),
        maxAmount: Number(form.maxAmount),
        calculationMethod: form.calculationMethod,
        penaltyRate: Number(form.penaltyRate),
      });
      await onRefresh();
      setShowForm(false);
      setForm({
        code: '',
        glCode: '15',
        name: '',
        schemeType: 'loan',
        interestRate: '11.5',
        prematureInterestRate: '0',
        minLockInMonths: '0',
        tenureMonths: '36',
        minAmount: '10000',
        maxAmount: '500000',
        calculationMethod: 'reducing',
        penaltyRate: '2',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const filtered = schemes.filter((s) => filter === 'all' || s.schemeType === filter);
  const previewAmount = Number(form.minAmount) || 0;
  const previewRate = Number(form.interestRate) || 0;
  const previewTenure = Math.max(1, Number(form.tenureMonths) || 12);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {(['all', 'loan', 'rd', 'fd', 'savings', 'share'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === k ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {k === 'all' ? 'All Schemes' : k.toUpperCase()}
            </button>
          ))}
        </div>
        {canManage ? (
          <button
            type="button"
            disabled={!societyId}
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {t(lang, 'addScheme')}
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>
      ) : null}

      {showForm ? (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#0F2744]">{t(lang, 'addScheme')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <EnglishTextInput
              lang={lang}
              label="Scheme Code"
              required
              placeholder="LN-EMERG"
              value={form.code}
              onChange={(v) => setForm({ ...form, code: sanitizeCode(v) })}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">GL Code (Account Prefix)*</label>
              <input
                type="number"
                min={1}
                required
                value={form.glCode}
                onChange={(e) => setForm({ ...form, glCode: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <EnglishTextInput
              lang={lang}
              label="Scheme Name (English)"
              required
              placeholder="Emergency Staff Loan"
              value={form.name}
              onChange={(v) => setForm({ ...form, name: v })}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Scheme Type</label>
              <select
                value={form.schemeType}
                onChange={(e) => {
                  const st = e.target.value as SchemeType;
                  const glDefault = st === 'fd' ? '8' : st === 'rd' ? '9' : st === 'savings' ? '2' : st === 'share' ? '1' : '15';
                  setForm({
                    ...form,
                    schemeType: st,
                    glCode: glDefault,
                    calculationMethod: st === 'loan' ? 'reducing' : 'compound_quarterly',
                    prematureInterestRate: st === 'fd' || st === 'rd' ? '6' : '0',
                    minLockInMonths: st === 'fd' || st === 'rd' ? '12' : '0',
                  });
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="loan">Loan Scheme</option>
                <option value="rd">RD (Recurring Deposit)</option>
                <option value="fd">FD (Fixed Deposit)</option>
                <option value="savings">Savings Scheme</option>
                <option value="share">Share / Subscription</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Annual Interest Rate (%)</label>
              <input
                type="number"
                step="0.05"
                min={0}
                required
                value={form.interestRate}
                onChange={(e) => setForm({ ...form, interestRate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Premature Rate (% for FD/RD)</label>
              <input
                type="number"
                step="0.05"
                min={0}
                value={form.prematureInterestRate}
                onChange={(e) => setForm({ ...form, prematureInterestRate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lock-in (Months)</label>
              <input
                type="number"
                min={0}
                value={form.minLockInMonths}
                onChange={(e) => setForm({ ...form, minLockInMonths: e.target.value })}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Calculation Method</label>
              <select
                value={form.calculationMethod}
                onChange={(e) => setForm({ ...form, calculationMethod: e.target.value as CalculationMethod })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {form.schemeType === 'loan' ? (
                  <>
                    <option value="reducing">Reducing Balance (Daily/Monthly)</option>
                    <option value="flat">Flat Interest Rate</option>
                  </>
                ) : (
                  <>
                    <option value="compound_quarterly">Quarterly Compounding</option>
                    <option value="simple">Simple Interest</option>
                  </>
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Min Amount (INR)</label>
              <input
                type="number"
                min={0}
                required
                value={form.minAmount}
                onChange={(e) => setForm({ ...form, minAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Max Amount (INR)</label>
              <input
                type="number"
                min={0}
                required
                value={form.maxAmount}
                onChange={(e) => setForm({ ...form, maxAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Penalty Rate (% p.a.)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={form.penaltyRate}
                onChange={(e) => setForm({ ...form, penaltyRate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 flex flex-wrap gap-6">
            {form.schemeType === 'loan' ? (
              <span>
                Sample EMI on {formatINR(previewAmount)}:{' '}
                <strong className="font-mono text-[#0F2744]">
                  {formatINR(
                    calculateLoanEMI(
                      previewAmount,
                      previewRate,
                      previewTenure,
                      form.calculationMethod === 'flat' ? 'flat' : 'reducing'
                    ).emi
                  )}
                  /mo
                </strong>
              </span>
            ) : form.schemeType === 'fd' ? (
              <span>
                Est. FD Maturity on {formatINR(previewAmount)}:{' '}
                <strong className="font-mono text-[#0F766E]">
                  {formatINR(calculateFDMaturity(previewAmount, previewRate, previewTenure, form.calculationMethod))}
                </strong>
              </span>
            ) : form.schemeType === 'rd' ? (
              <span>
                Est. RD Maturity on {formatINR(previewAmount)}/mo:{' '}
                <strong className="font-mono text-[#0F766E]">
                  {formatINR(calculateRDMaturity(previewAmount, previewRate, previewTenure, form.calculationMethod))}
                </strong>
              </span>
            ) : (
              <span>Account numbering prefix: GL-{form.glCode}.</span>
            )}
          </div>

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
              className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 disabled:opacity-60"
            >
              {busy ? 'Saving...' : t(lang, 'save')}
            </button>
          </div>
        </form>
      ) : null}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 text-center">No schemes found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">GL / Code</th>
                  <th className="py-2.5 px-4 font-medium">Scheme Name</th>
                  <th className="py-2.5 px-4 font-medium">Type</th>
                  <th className="py-2.5 px-4 font-medium text-right">Rate</th>
                  <th className="py-2.5 px-4 font-medium text-right">Premature</th>
                  <th className="py-2.5 px-4 font-medium text-right">Tenure</th>
                  <th className="py-2.5 px-4 font-medium text-right">Limits</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((sc) => (
                  <tr key={sc.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#0F2744]">
                      GL-{sc.glCode} · {sc.code}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{sc.name}</td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-700">{sc.schemeType.toUpperCase()}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums text-[#0F766E] font-medium">
                      {sc.interestRate}%
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums text-slate-600">
                      {sc.schemeType === 'fd' || sc.schemeType === 'rd'
                        ? `${sc.prematureInterestRate}% (${sc.minLockInMonths}m)`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">
                      {sc.tenureMonths} mo
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums text-slate-600 whitespace-nowrap">
                      {formatINR(sc.minAmount)} – {formatINR(sc.maxAmount)}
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
