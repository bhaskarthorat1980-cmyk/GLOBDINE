import React, { useState } from 'react';
import { Plus, Upload, CheckCircle2, Search } from 'lucide-react';
import { createMember } from '../services/db';
import type { Branch, Member, UiLanguage } from '../types/models';
import { sanitizeCode } from '../utils/englishGuard';
import { formatINR, todayISO } from '../utils/finance';
import { t } from '../utils/i18n';
import { EnglishTextInput } from './EnglishTextInput';

interface MembersViewProps {
  lang: UiLanguage;
  societyId: string;
  branches: Branch[];
  members: Member[];
  canManage: boolean;
  defaultSubscription: number;
  onRefresh: () => Promise<void>;
  onOpenPassbook: (customerId: string) => void;
}

export const MembersView: React.FC<MembersViewProps> = ({
  lang,
  societyId,
  branches,
  members,
  canManage,
  defaultSubscription,
  onRefresh,
  onOpenPassbook,
}) => {
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ocrBusy, setOcrBusy] = useState('');
  const [ocrNotice, setOcrNotice] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    branchId: branches[0]?.id || '',
    customerId: '',
    empCode: '',
    fullName: '',
    dob: '',
    gender: '',
    address: '',
    designation: '',
    department: '',
    phone: '',
    email: '',
    joiningDate: todayISO(),
    retirementDate: '',
    monthlySalary: '50000',
    otherDeductions: '0',
    monthlySubscription: String(defaultSubscription || 1000),
    shareBalance: '5000',
    savingsBalance: '0',
    aadhaarLast4: '',
    panNumber: '',
    aadhaarVerified: false,
    panVerified: false,
    nomineeName: '',
    nomineeRelation: 'Spouse',
    nomineeDob: '',
    nomineeAadhaarLast4: '',
    nomineeAadhaarVerified: false,
    bankAccountNo: '',
    bankIfsc: '',
  });

  const handleOcrUpload = async (
    docType: 'aadhaar' | 'pan' | 'nominee_aadhaar',
    file: File | null
  ) => {
    if (!file) return;
    setError('');
    setOcrNotice('');
    setOcrBusy(docType);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/ocr-kyc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ docType, mimeType: file.type, base64Data }),
      });
      const contentType = resp.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          'Automatic card OCR is unavailable on static hosting. Please enter Aadhaar/PAN details manually.'
        );
      }
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        data?: Record<string, string>;
      };
      if (!resp.ok || !json.ok || !json.data) {
        throw new Error(json.error || 'KYC OCR extraction failed.');
      }

      const d = json.data;
      if (docType === 'aadhaar') {
        const digits = (d.aadhaarNumber || '').replace(/\D/g, '');
        setForm((prev) => ({
          ...prev,
          fullName: d.fullName || prev.fullName,
          dob: d.dob || prev.dob,
          gender: d.gender || prev.gender,
          address: d.address || prev.address,
          phone: d.phone || prev.phone,
          aadhaarLast4: digits ? digits.slice(-4) : prev.aadhaarLast4,
          aadhaarVerified: true,
        }));
        setOcrNotice('Aadhaar details extracted in English and auto-filled.');
      } else if (docType === 'pan') {
        setForm((prev) => ({
          ...prev,
          fullName: prev.fullName || d.fullName || '',
          dob: prev.dob || d.dob || '',
          panNumber: (d.panNumber || prev.panNumber).toUpperCase(),
          panVerified: true,
        }));
        setOcrNotice('PAN details extracted in English and auto-filled.');
      } else {
        const digits = (d.aadhaarNumber || '').replace(/\D/g, '');
        setForm((prev) => ({
          ...prev,
          nomineeName: d.fullName || prev.nomineeName,
          nomineeDob: d.dob || prev.nomineeDob,
          nomineeAadhaarLast4: digits ? digits.slice(-4) : prev.nomineeAadhaarLast4,
          nomineeAadhaarVerified: true,
        }));
        setOcrNotice('Nominee Aadhaar details extracted in English.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setOcrBusy('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetBranch = form.branchId || branches[0]?.id;
    if (!societyId || !targetBranch) {
      setError('Please create at least one branch first.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await createMember({
        societyId,
        branchId: targetBranch,
        customerId: form.customerId || `GES${Math.floor(1000 + Math.random() * 9000)}`,
        empCode: form.empCode,
        fullName: form.fullName,
        dob: form.dob,
        gender: form.gender,
        address: form.address,
        designation: form.designation,
        department: form.department,
        phone: form.phone,
        email: form.email,
        joiningDate: form.joiningDate,
        retirementDate: form.retirementDate,
        monthlySalary: Number(form.monthlySalary) || 0,
        otherDeductions: Number(form.otherDeductions) || 0,
        monthlySubscription: Number(form.monthlySubscription) || 0,
        shareBalance: Number(form.shareBalance) || 0,
        savingsBalance: Number(form.savingsBalance) || 0,
        aadhaarLast4: form.aadhaarLast4,
        panNumber: form.panNumber,
        aadhaarVerified: form.aadhaarVerified,
        panVerified: form.panVerified,
        nomineeName: form.nomineeName,
        nomineeRelation: form.nomineeRelation,
        nomineeDob: form.nomineeDob,
        nomineeAadhaarLast4: form.nomineeAadhaarLast4,
        nomineeAadhaarVerified: form.nomineeAadhaarVerified,
        bankAccountNo: form.bankAccountNo,
        bankIfsc: form.bankIfsc,
      });
      await onRefresh();
      setShowForm(false);
      setOcrNotice('');
      setForm({
        ...form,
        customerId: '',
        empCode: '',
        fullName: '',
        dob: '',
        gender: '',
        address: '',
        designation: '',
        department: '',
        phone: '',
        email: '',
        aadhaarLast4: '',
        panNumber: '',
        aadhaarVerified: false,
        panVerified: false,
        nomineeName: '',
        nomineeDob: '',
        nomineeAadhaarLast4: '',
        nomineeAadhaarVerified: false,
        bankAccountNo: '',
        bankIfsc: '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const filtered = members.filter((m) => {
    if (branchFilter !== 'all' && m.branchId !== branchFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      m.fullName.toLowerCase().includes(q) ||
      m.customerId.toLowerCase().includes(q) ||
      m.empCode.toLowerCase().includes(q)
    );
  });

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || '—';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t(lang, 'search')}
              className="pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg w-56 focus:outline-none focus:border-[#0F766E]"
            />
          </div>
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="all">{t(lang, 'allBranches')}</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code} — {b.name}
              </option>
            ))}
          </select>
        </div>

        {canManage ? (
          <button
            type="button"
            disabled={!societyId || branches.length === 0}
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {t(lang, 'addMember')}
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>
      ) : null}
      {ocrNotice ? (
        <div className="px-4 py-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">{ocrNotice}</div>
      ) : null}

      {showForm ? (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0F2744]">{t(lang, 'addMember')}</h3>
            <span className="text-xs text-slate-500">{t(lang, 'englishOnlyNotice')}</span>
          </div>

          {/* Aadhaar / PAN OCR Auto-Fill Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            {(
              [
                ['aadhaar', 'Upload Aadhaar Card (OCR)', form.aadhaarVerified],
                ['pan', 'Upload PAN Card (OCR)', form.panVerified],
                ['nominee_aadhaar', 'Nominee Aadhaar (OCR)', form.nomineeAadhaarVerified],
              ] as const
            ).map(([key, label, verified]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-2 px-3 py-2 bg-white border border-slate-300 rounded-lg cursor-pointer hover:border-[#0F766E] text-xs"
              >
                <span className="flex items-center gap-2 font-medium text-slate-700 truncate">
                  {verified ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                  )}
                  <span className="truncate">{ocrBusy === key ? 'Scanning...' : label}</span>
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => void handleOcrUpload(key, e.target.files?.[0] || null)}
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'branch')}*</label>
              <select
                required
                value={form.branchId || branches[0]?.id || ''}
                onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
            <EnglishTextInput
              lang={lang}
              label="Customer / Shared Ac No"
              placeholder="Auto if blank"
              value={form.customerId}
              onChange={(v) => setForm({ ...form, customerId: sanitizeCode(v) })}
            />
            <EnglishTextInput
              lang={lang}
              label="Employee Code"
              required
              placeholder="EMP-403"
              value={form.empCode}
              onChange={(v) => setForm({ ...form, empCode: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Full Name (English)"
              required
              placeholder="Sandeep More"
              value={form.fullName}
              onChange={(v) => setForm({ ...form, fullName: v })}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Date of Birth</label>
              <input
                type="date"
                value={form.dob}
                onChange={(e) => setForm({ ...form, dob: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <EnglishTextInput
              lang={lang}
              label="PAN Number"
              placeholder="ABCDE1234F"
              value={form.panNumber}
              onChange={(v) => setForm({ ...form, panNumber: v.toUpperCase() })}
            />
            <EnglishTextInput
              lang={lang}
              label="Aadhaar Last 4 Digits"
              placeholder="1234"
              value={form.aadhaarLast4}
              onChange={(v) => setForm({ ...form, aadhaarLast4: v.replace(/\D/g, '').slice(0, 4) })}
            />
            <EnglishTextInput
              lang={lang}
              label="Phone"
              type="tel"
              value={form.phone}
              onChange={(v) => setForm({ ...form, phone: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Designation"
              value={form.designation}
              onChange={(v) => setForm({ ...form, designation: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Member Email (App Login)"
              type="email"
              value={form.email}
              onChange={(v) => setForm({ ...form, email: v })}
            />
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Joining Date</label>
              <input
                type="date"
                value={form.joiningDate}
                onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Retirement Date</label>
              <input
                type="date"
                value={form.retirementDate}
                onChange={(e) => setForm({ ...form, retirementDate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Salary (INR)</label>
              <input
                type="number"
                min={0}
                value={form.monthlySalary}
                onChange={(e) => setForm({ ...form, monthlySalary: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Other Deductions (PF/Tax)</label>
              <input
                type="number"
                min={0}
                value={form.otherDeductions}
                onChange={(e) => setForm({ ...form, otherDeductions: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly Subscription (INR)</label>
              <input
                type="number"
                min={0}
                required
                value={form.monthlySubscription}
                onChange={(e) => setForm({ ...form, monthlySubscription: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Opening Share / Savings</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  title="Share Balance"
                  value={form.shareBalance}
                  onChange={(e) => setForm({ ...form, shareBalance: e.target.value })}
                  className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  min={0}
                  title="Savings Balance"
                  value={form.savingsBalance}
                  onChange={(e) => setForm({ ...form, savingsBalance: e.target.value })}
                  className="w-full px-2 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <EnglishTextInput
              lang={lang}
              label="Nominee Name"
              value={form.nomineeName}
              onChange={(v) => setForm({ ...form, nomineeName: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Nominee Relation"
              value={form.nomineeRelation}
              onChange={(v) => setForm({ ...form, nomineeRelation: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Bank Account No"
              value={form.bankAccountNo}
              onChange={(v) => setForm({ ...form, bankAccountNo: v })}
            />
            <EnglishTextInput
              lang={lang}
              label="Bank IFSC"
              value={form.bankIfsc}
              onChange={(v) => setForm({ ...form, bankIfsc: v.toUpperCase() })}
            />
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
          <div className="p-8 text-sm text-slate-500 text-center">No members match your search.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Customer ID</th>
                  <th className="py-2.5 px-4 font-medium">Member Name</th>
                  <th className="py-2.5 px-4 font-medium">Branch</th>
                  <th className="py-2.5 px-4 font-medium">KYC</th>
                  <th className="py-2.5 px-4 font-medium text-right">Share</th>
                  <th className="py-2.5 px-4 font-medium text-right">Savings</th>
                  <th className="py-2.5 px-4 font-medium text-right">Passbook</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#0F2744]">
                      {m.customerId}
                      <div className="text-[11px] text-slate-400 font-normal">{m.empCode}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{m.fullName}</div>
                      <div className="text-xs text-slate-500">
                        {m.designation || 'Member'}
                        {m.retirementDate ? ` · Ret: ${m.retirementDate}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{branchName(m.branchId)}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">
                      {[
                        m.aadhaarVerified ? 'Aadhaar OK' : '',
                        m.panVerified ? 'PAN OK' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Pending'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums text-[#0F2744]">
                      {formatINR(m.shareBalance)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums font-medium text-[#0F766E]">
                      {formatINR(m.savingsBalance)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenPassbook(m.customerId)}
                        className="text-xs font-medium text-[#0F2744] hover:underline whitespace-nowrap"
                      >
                        Ledger
                      </button>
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
