import React, { useEffect, useState } from 'react';
import { Building2, Plus, Save } from 'lucide-react';
import { createBranch, createSociety, updateSocietyLoanRules } from '../services/db';
import type { Branch, Society, SocietyLoanRules, UiLanguage } from '../types/models';
import { sanitizeCode } from '../utils/englishGuard';
import { DEFAULT_MCS_LOAN_RULES, formatINR } from '../utils/finance';
import { t } from '../utils/i18n';
import { EnglishTextInput } from './EnglishTextInput';

interface SocietiesViewProps {
  lang: UiLanguage;
  societies: Society[];
  branches: Branch[];
  activeSocietyId: string;
  onSelectSociety: (id: string) => void;
  canManage: boolean;
  onRefresh: () => Promise<void>;
}

export const SocietiesView: React.FC<SocietiesViewProps> = ({
  lang,
  societies,
  branches,
  activeSocietyId,
  onSelectSociety,
  canManage,
  onRefresh,
}) => {
  const [showSocForm, setShowSocForm] = useState(false);
  const [showBrForm, setShowBrForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rulesSaved, setRulesSaved] = useState('');

  const activeSociety = societies.find((s) => s.id === activeSocietyId) || societies[0];
  const [rulesForm, setRulesForm] = useState<SocietyLoanRules>(
    activeSociety?.loanRules || DEFAULT_MCS_LOAN_RULES
  );

  useEffect(() => {
    if (activeSociety) {
      setRulesForm(activeSociety.loanRules || DEFAULT_MCS_LOAN_RULES);
      setRulesSaved('');
    }
  }, [activeSociety]);

  const [socForm, setSocForm] = useState({
    code: '',
    name: '',
    registrationNo: '',
    city: '',
    state: 'Maharashtra',
    phone: '',
    email: '',
    headOfficeEmail: '',
    defaultSubscriptionAmount: '1000',
    dividendRate: '9',
    savingsInterestRate: '4',
    shareGlCode: '1',
    savingsGlCode: '2',
  });

  const [brForm, setBrForm] = useState({
    code: '',
    name: '',
    city: '',
    payrollOfficerName: '',
    payrollEmail: '',
    managerEmail: '',
    phone: '',
  });

  const handleAddSociety = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const created = await createSociety({
        ...socForm,
        headOfficeEmail: socForm.headOfficeEmail || socForm.email,
        defaultSubscriptionAmount: Number(socForm.defaultSubscriptionAmount) || 0,
        dividendRate: Number(socForm.dividendRate) || 0,
        savingsInterestRate: Number(socForm.savingsInterestRate) || 4,
        shareGlCode: Number(socForm.shareGlCode) || 1,
        savingsGlCode: Number(socForm.savingsGlCode) || 2,
      });
      await onRefresh();
      onSelectSociety(created.id);
      setShowSocForm(false);
      setSocForm({
        code: '',
        name: '',
        registrationNo: '',
        city: '',
        state: 'Maharashtra',
        phone: '',
        email: '',
        headOfficeEmail: '',
        defaultSubscriptionAmount: '1000',
        dividendRate: '9',
        savingsInterestRate: '4',
        shareGlCode: '1',
        savingsGlCode: '2',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSociety) return;
    setError('');
    setRulesSaved('');
    setBusy(true);
    try {
      await updateSocietyLoanRules(activeSociety.id, {
        maxGuarantorCount: Math.max(1, Number(rulesForm.maxGuarantorCount) || 2),
        requiredGuarantors: Math.max(0, Number(rulesForm.requiredGuarantors) || 2),
        maxDeductionPct: Math.min(100, Math.max(1, Number(rulesForm.maxDeductionPct) || 50)),
        minMembershipMonths: Math.max(0, Number(rulesForm.minMembershipMonths) || 0),
        minRemainingServiceMonths: Math.max(0, Number(rulesForm.minRemainingServiceMonths) || 0),
        shareLinkingPct: Math.max(0, Number(rulesForm.shareLinkingPct) || 0),
        salaryMultiplier: Math.max(1, Number(rulesForm.salaryMultiplier) || 20),
      });
      await onRefresh();
      setRulesSaved('MCS loan bye-law rules saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSocietyId) return;
    setError('');
    setBusy(true);
    try {
      await createBranch({
        societyId: activeSocietyId,
        ...brForm,
      });
      await onRefresh();
      setShowBrForm(false);
      setBrForm({
        code: '',
        name: '',
        city: '',
        payrollOfficerName: '',
        payrollEmail: '',
        managerEmail: '',
        phone: '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const visibleBranches = activeSocietyId
    ? branches.filter((b) => b.societyId === activeSocietyId)
    : branches;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2744]">{t(lang, 'navSocieties')}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{t(lang, 'englishOnlyNotice')}</p>
        </div>
        {canManage ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSocForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(lang, 'addSociety')}
            </button>
            <button
              type="button"
              disabled={!activeSocietyId}
              onClick={() => setShowBrForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded-lg hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {t(lang, 'addBranch')}
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>
      ) : null}

      {showSocForm ? (
        <form onSubmit={handleAddSociety} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#0F2744]">{t(lang, 'addSociety')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <EnglishTextInput
              lang={lang}
              label="Society Code"
              required
              placeholder="GES02"
              value={socForm.code}
              onChange={(v) => setSocForm({ ...socForm, code: sanitizeCode(v) })}
            />
            <EnglishTextInput
              lang={lang}
              label="Society Name (English)"
              required
              placeholder="Globedyne Nashik Staff Society"
              value={socForm.name}
              onChange={(v) => setSocForm({ ...socForm, name: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Registration No"
              placeholder="MH-NSK-COOP-2026"
              value={socForm.registrationNo}
              onChange={(v) => setSocForm({ ...socForm, registrationNo: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="City"
              required
              placeholder="Pune"
              value={socForm.city}
              onChange={(v) => setSocForm({ ...socForm, city: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="State"
              required
              placeholder="Maharashtra"
              value={socForm.state}
              onChange={(v) => setSocForm({ ...socForm, state: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Phone"
              type="tel"
              placeholder="020-25441200"
              value={socForm.phone}
              onChange={(v) => setSocForm({ ...socForm, phone: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Official Email"
              type="email"
              placeholder="office@society.org"
              value={socForm.email}
              onChange={(v) => setSocForm({ ...socForm, email: v })}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Default Monthly Subscription (INR)</label>
              <input
                type="number"
                min={0}
                required
                value={socForm.defaultSubscriptionAmount}
                onChange={(e) => setSocForm({ ...socForm, defaultSubscriptionAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Dividend Rate (%)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                required
                value={socForm.dividendRate}
                onChange={(e) => setSocForm({ ...socForm, dividendRate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Savings Interest Rate (%)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={socForm.savingsInterestRate}
                onChange={(e) => setSocForm({ ...socForm, savingsInterestRate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Share GL Code</label>
              <input
                type="number"
                min={1}
                value={socForm.shareGlCode}
                onChange={(e) => setSocForm({ ...socForm, shareGlCode: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Savings GL Code</label>
              <input
                type="number"
                min={1}
                value={socForm.savingsGlCode}
                onChange={(e) => setSocForm({ ...socForm, savingsGlCode: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <EnglishTextInput
              lang={lang}
              label="Head Office Email"
              type="email"
              placeholder="ho@society.org"
              value={socForm.headOfficeEmail}
              onChange={(v) => setSocForm({ ...socForm, headOfficeEmail: v })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSocForm(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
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

      {showBrForm ? (
        <form onSubmit={handleAddBranch} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#0F2744]">{t(lang, 'addBranch')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <EnglishTextInput
              lang={lang}
              label="Branch Code"
              required
              placeholder="NSK"
              value={brForm.code}
              onChange={(v) => setBrForm({ ...brForm, code: sanitizeCode(v) })}
            />
            <EnglishTextInput
              lang={lang}
              label="Branch Name (English)"
              required
              placeholder="Nashik Plant Branch"
              value={brForm.name}
              onChange={(v) => setBrForm({ ...brForm, name: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="City"
              required
              placeholder="Nashik"
              value={brForm.city}
              onChange={(v) => setBrForm({ ...brForm, city: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Payroll Officer Name"
              placeholder="Mahesh Pawar"
              value={brForm.payrollOfficerName}
              onChange={(v) => setBrForm({ ...brForm, payrollOfficerName: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Payroll Email"
              type="email"
              placeholder="payroll.nashik@company.com"
              value={brForm.payrollEmail}
              onChange={(v) => setBrForm({ ...brForm, payrollEmail: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Branch Manager Login Email"
              type="email"
              placeholder="manager@company.com"
              value={brForm.managerEmail}
              onChange={(v) => setBrForm({ ...brForm, managerEmail: v })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBrForm(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50"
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
        <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0F2744]">Registered Societies ({societies.length})</h3>
        </div>
        {societies.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 text-center">No societies added yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Code</th>
                  <th className="py-2.5 px-4 font-medium">Society Name</th>
                  <th className="py-2.5 px-4 font-medium">Location</th>
                  <th className="py-2.5 px-4 font-medium text-right">Subscription</th>
                  <th className="py-2.5 px-4 font-medium text-right">Dividend</th>
                  <th className="py-2.5 px-4 font-medium text-right">Branches</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {societies.map((soc) => {
                  const selected = soc.id === activeSocietyId;
                  const count = branches.filter((b) => b.societyId === soc.id).length;
                  return (
                    <tr
                      key={soc.id}
                      onClick={() => onSelectSociety(soc.id)}
                      className={`cursor-pointer transition-colors ${selected ? 'bg-teal-50/60' : 'hover:bg-slate-50'}`}
                    >
                      <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#0F2744]">{soc.code}</td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-900 flex items-center gap-2">
                          <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>{soc.name}</span>
                        </div>
                        {soc.registrationNo ? (
                          <div className="text-xs text-slate-500 font-mono">{soc.registrationNo}</div>
                        ) : null}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600">
                        {soc.city} · {soc.state}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">
                        {formatINR(soc.defaultSubscriptionAmount)}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">
                        {soc.dividendRate}%
                      </td>
                      <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums text-[#0F766E] font-medium">
                        {count}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-[#0F2744]">Branches ({visibleBranches.length})</h3>
        </div>
        {visibleBranches.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 text-center">No branches configured for this society.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Code</th>
                  <th className="py-2.5 px-4 font-medium">Branch Name</th>
                  <th className="py-2.5 px-4 font-medium">City</th>
                  <th className="py-2.5 px-4 font-medium">Payroll Officer</th>
                  <th className="py-2.5 px-4 font-medium">Manager Login</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleBranches.map((br) => (
                  <tr key={br.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#0F2744]">{br.code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{br.name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{br.city}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-700">
                      <div>{br.payrollOfficerName || '—'}</div>
                      <div className="text-slate-500">{br.payrollEmail || ''}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{br.managerEmail || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {activeSociety && canManage ? (
        <form onSubmit={handleSaveRules} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2744]">
                {t(lang, 'navRules')} — {activeSociety.code}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure Maharashtra Cooperative Credit Society eligibility limits enforced during online loan applications.
              </p>
            </div>
            {rulesSaved ? <span className="text-xs font-medium text-emerald-700">{rulesSaved}</span> : null}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Max Guarantor Slots</label>
              <input
                type="number"
                min={1}
                value={rulesForm.maxGuarantorCount}
                onChange={(e) => setRulesForm({ ...rulesForm, maxGuarantorCount: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Req. Guarantors</label>
              <input
                type="number"
                min={0}
                value={rulesForm.requiredGuarantors}
                onChange={(e) => setRulesForm({ ...rulesForm, requiredGuarantors: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Max Deduction %</label>
              <input
                type="number"
                min={1}
                max={100}
                value={rulesForm.maxDeductionPct}
                onChange={(e) => setRulesForm({ ...rulesForm, maxDeductionPct: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Min Member (mo)</label>
              <input
                type="number"
                min={0}
                value={rulesForm.minMembershipMonths}
                onChange={(e) => setRulesForm({ ...rulesForm, minMembershipMonths: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Min Service Left</label>
              <input
                type="number"
                min={0}
                value={rulesForm.minRemainingServiceMonths}
                onChange={(e) => setRulesForm({ ...rulesForm, minRemainingServiceMonths: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Share Linking %</label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={rulesForm.shareLinkingPct}
                onChange={(e) => setRulesForm({ ...rulesForm, shareLinkingPct: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Salary Multiplier</label>
              <input
                type="number"
                min={1}
                value={rulesForm.salaryMultiplier}
                onChange={(e) => setRulesForm({ ...rulesForm, salaryMultiplier: Number(e.target.value) })}
                className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {busy ? 'Saving...' : 'Save Bye-Law Rules'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
};
