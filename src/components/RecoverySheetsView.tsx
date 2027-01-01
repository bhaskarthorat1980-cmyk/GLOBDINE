import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calculator,
  CheckCircle2,
  Download,
  Plus,
  Printer,
  Send,
} from 'lucide-react';
import {
  fetchRecoveryItems,
  generateRecoverySheet,
  postRecoverySheetByDate,
  saveRecoverySheetAdjustments,
} from '../services/db';
import type {
  Branch,
  Deposit,
  Loan,
  Member,
  PaymentMode,
  RecoveryItem,
  RecoverySheet,
  Society,
  UiLanguage,
} from '../types/models';
import { ensureEnglishText, hasNonEnglishChars, transliterateToEnglish } from '../utils/englishGuard';
import {
  calculateDateExactLoanInterest,
  currentMonthISO,
  exportRecoveryCsv,
  formatINR,
  sumRecoveryItems,
  todayISO,
} from '../utils/finance';
import { t } from '../utils/i18n';

interface RecoverySheetsViewProps {
  lang: UiLanguage;
  society?: Society;
  branches: Branch[];
  members: Member[];
  deposits: Deposit[];
  loans: Loan[];
  sheets: RecoverySheet[];
  isBranchRole: boolean;
  canManageSociety: boolean;
  onRefresh: () => Promise<void>;
}

export const RecoverySheetsView: React.FC<RecoverySheetsViewProps> = ({
  lang,
  society,
  branches,
  members,
  deposits,
  loans,
  sheets,
  isBranchRole,
  canManageSociety,
  onRefresh,
}) => {
  const [selectedSheet, setSelectedSheet] = useState<RecoverySheet | null>(null);
  const [items, setItems] = useState<RecoveryItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Generation form state
  const [showGen, setShowGen] = useState(false);
  const [genBranchId, setGenBranchId] = useState(branches[0]?.id || '');
  const [genMonth, setGenMonth] = useState(currentMonthISO());
  const [genDemandDate, setGenDemandDate] = useState(todayISO());

  // Settlement / Posting Date state
  const [postingDate, setPostingDate] = useState(todayISO());
  const [remittanceRef, setRemittanceRef] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('neft_rtgs');
  const [remarks, setRemarks] = useState('');

  const openSheet = async (sheet: RecoverySheet) => {
    setError('');
    setNotice('');
    setSelectedSheet(sheet);
    setPostingDate(sheet.postingDate || todayISO());
    setRemittanceRef(sheet.remittanceRef || '');
    setPaymentMode(sheet.paymentMode || 'neft_rtgs');
    setRemarks(sheet.remarks || '');
    setLoadingItems(true);
    try {
      const loaded = await fetchRecoveryItems(sheet.id);
      setItems(loaded.sort((a, b) => a.customerId.localeCompare(b.customerId)));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingItems(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!society) return;
    const branch = branches.find((b) => b.id === (genBranchId || branches[0]?.id));
    if (!branch) {
      setError('Select a branch to generate a demand sheet.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { sheet, items: createdItems } = await generateRecoverySheet({
        societyId: society.id,
        branch,
        recoveryMonth: genMonth,
        demandDate: genDemandDate,
        members,
        deposits,
        loans,
      });
      await onRefresh();
      setShowGen(false);
      setSelectedSheet(sheet);
      setItems(createdItems);
      setPostingDate(todayISO());
      setNotice(`Generated demand sheet ${sheet.sheetNo} for ${branch.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const updateItemField = (
    itemId: string,
    field:
      | 'actualSubscription'
      | 'actualRd'
      | 'actualLoanPrincipal'
      | 'actualLoanInterest'
      | 'actualOther'
      | 'remark',
    rawVal: string
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const next: RecoveryItem = {
          ...it,
          [field]: field === 'remark' ? rawVal : Math.max(0, Number(rawVal) || 0),
        };
        next.actualTotal =
          Number(next.actualSubscription) +
          Number(next.actualRd) +
          Number(next.actualLoanPrincipal) +
          Number(next.actualLoanInterest) +
          Number(next.actualOther);
        next.isEdited = next.actualTotal !== next.demandTotal || (next.remark || '').length > 0;
        return next;
      })
    );
  };

  /**
   * Recalculates every loan line item's interest strictly up to the chosen `postingDate`.
   */
  const handleRecalcInterestForPostingDate = () => {
    if (!postingDate) return;
    let updatedCount = 0;
    setItems((prev) =>
      prev.map((it) => {
        if (!it.loanId) return it;
        const loan = loans.find((l) => l.id === it.loanId);
        if (!loan || loan.calculationMethod === 'flat') return it;
        const { days, interest } = calculateDateExactLoanInterest(
          loan.outstandingPrincipal,
          loan.interestRate,
          loan.lastInterestDate,
          postingDate
        );
        updatedCount++;
        const nextInterest = interest;
        const nextTotal =
          Number(it.actualSubscription) +
          Number(it.actualRd) +
          Number(it.actualLoanPrincipal) +
          nextInterest +
          Number(it.actualOther);
        return {
          ...it,
          actualLoanInterest: nextInterest,
          calculatedInterestForPosting: nextInterest,
          daysSinceLastInterest: days,
          actualTotal: nextTotal,
          isEdited: nextTotal !== it.demandTotal || nextInterest !== it.demandLoanInterest,
        };
      })
    );
    setNotice(
      `Recalculated loan interest for ${updatedCount} loan account(s) strictly up to Posting Date ${postingDate}.`
    );
  };

  const handleSaveAdjustments = async (newStatus?: RecoverySheet['status']) => {
    if (!selectedSheet) return;
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const safeRef = ensureEnglishText(remittanceRef, 'Remittance Ref');
      const safeRemarks = ensureEnglishText(remarks, 'Remarks');
      await saveRecoverySheetAdjustments({
        sheet: selectedSheet,
        items,
        newStatus,
        remittanceRef: safeRef,
        paymentMode,
        remarks: safeRemarks,
      });
      await onRefresh();
      const updatedTotal = sumRecoveryItems(items).actualTotal;
      setSelectedSheet({
        ...selectedSheet,
        status: newStatus || selectedSheet.status,
        totalAdjusted: updatedTotal,
        remittanceRef: safeRef,
        paymentMode,
        remarks: safeRemarks,
      });
      setNotice(
        newStatus === 'sent_to_branch'
          ? 'Demand sheet sent to branch payroll portal.'
          : newStatus === 'submitted_by_branch'
            ? 'Adjusted recovery and remittance details submitted to society.'
            : 'Adjustments saved.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePostByDate = async () => {
    if (!selectedSheet) return;
    if (!postingDate) {
      setError('Please select a Posting Date before posting.');
      return;
    }
    setError('');
    setNotice('');
    setBusy(true);
    try {
      await postRecoverySheetByDate({
        sheet: selectedSheet,
        items,
        postingDate,
        remittanceRef: ensureEnglishText(remittanceRef, 'Remittance Ref'),
        paymentMode,
        remarks: ensureEnglishText(remarks, 'Remarks'),
        members,
        deposits,
        loans,
      });
      await onRefresh();
      const refreshedItems = await fetchRecoveryItems(selectedSheet.id);
      setItems(refreshedItems.sort((a, b) => a.customerId.localeCompare(b.customerId)));
      const totals = sumRecoveryItems(refreshedItems);
      setSelectedSheet({
        ...selectedSheet,
        status: 'posted',
        postingDate,
        totalPosted: totals.actualTotal,
        totalAdjusted: totals.actualTotal,
        remittanceRef,
        paymentMode,
        remarks,
      });
      setNotice(
        `Recovery Sheet posted on ${postingDate}. All member shares, RD balances, loan principals, last-interest dates, and passbook ledgers are updated.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const totals = useMemo(() => sumRecoveryItems(items), [items]);
  const isPosted = selectedSheet?.status === 'posted';
  const canEditItems =
    !!selectedSheet &&
    !isPosted &&
    (canManageSociety || (isBranchRole && selectedSheet.status !== 'draft'));
  const variance = totals.actualTotal - totals.demandTotal;

  // --- Detail Workbench ---
  if (selectedSheet) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedSheet(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 bg-white rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            <div>
              <h2 className="text-base font-semibold text-[#0F2744] font-mono">
                {selectedSheet.sheetNo}
              </h2>
              <p className="text-xs text-slate-600">
                {selectedSheet.branchName} · {selectedSheet.recoveryMonth} · Demand: {selectedSheet.demandDate}
                {selectedSheet.postingDate ? ` · Posted: ${selectedSheet.postingDate}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportRecoveryCsv(
                  selectedSheet.sheetNo,
                  selectedSheet.branchName,
                  selectedSheet.recoveryMonth,
                  items
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {t(lang, 'exportCsv')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 bg-white rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              {t(lang, 'printSheet')}
            </button>
          </div>
        </div>

        {/* Print Header (visible when printing A4 demand sheet) */}
        <div className="hidden print-only border-b-2 border-black pb-3 mb-4">
          <h1 className="text-xl font-bold">{society?.name || 'Globedyne Employee Society'}</h1>
          <p className="text-xs">
            Monthly Salary Recovery Demand Sheet (Vasool Patrak) · Sheet No: {selectedSheet.sheetNo}
          </p>
          <p className="text-xs mt-1">
            Branch: {selectedSheet.branchName} · Month: {selectedSheet.recoveryMonth} · Demand Date: {selectedSheet.demandDate}
            {selectedSheet.postingDate ? ` · Posting Date: ${selectedSheet.postingDate}` : ''}
          </p>
        </div>

        {error ? (
          <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg no-print">
            {error}
          </div>
        ) : null}
        {notice ? (
          <div className="px-4 py-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg no-print">
            {notice}
          </div>
        ) : null}

        {/* Posting Date Interest Engine & Settlement Toolbar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 no-print space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-semibold text-[#0F2744] mb-1">
                {t(lang, 'postingDate')}
              </label>
              <input
                type="date"
                disabled={isPosted}
                value={postingDate}
                onChange={(e) => setPostingDate(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Remittance Ref / UTR</label>
              <input
                type="text"
                disabled={isPosted}
                placeholder="NEFT123456"
                value={remittanceRef}
                onChange={(e) => setRemittanceRef(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
              {hasNonEnglishChars(remittanceRef) ? (
                <button
                  type="button"
                  onClick={() => setRemittanceRef(transliterateToEnglish(remittanceRef))}
                  className="text-[11px] text-amber-700 underline mt-1"
                >
                  {t(lang, 'convertToEnglish')}
                </button>
              ) : null}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Payment Mode</label>
              <select
                disabled={isPosted}
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
              >
                <option value="neft_rtgs">NEFT / RTGS</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Remarks (English)</label>
              <input
                type="text"
                disabled={isPosted}
                placeholder="Salary batch deduction"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
              {hasNonEnglishChars(remarks) ? (
                <button
                  type="button"
                  onClick={() => setRemarks(transliterateToEnglish(remarks))}
                  className="text-[11px] text-amber-700 underline mt-1"
                >
                  {t(lang, 'convertToEnglish')}
                </button>
              ) : null}
            </div>
            <div>
              {canManageSociety && !isPosted ? (
                <button
                  type="button"
                  onClick={handleRecalcInterestForPostingDate}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-slate-100 text-[#0F2744] border border-slate-300 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  {t(lang, 'recalcInterest')}
                </button>
              ) : (
                <div className="text-xs font-semibold text-right py-2 text-emerald-700">
                  {isPosted ? `Posted on ${selectedSheet.postingDate}` : selectedSheet.status.replace(/_/g, ' ').toUpperCase()}
                </div>
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-6 text-xs">
              <span>
                Demand Total: <strong className="font-mono text-slate-900">{formatINR(totals.demandTotal)}</strong>
              </span>
              <span>
                Actual / Adjusted: <strong className="font-mono text-[#0F2744]">{formatINR(totals.actualTotal)}</strong>
              </span>
              <span>
                Variance:{' '}
                <strong className={`font-mono ${variance === 0 ? 'text-slate-600' : variance < 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {variance >= 0 ? '+' : ''}
                  {formatINR(variance)}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canEditItems ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSaveAdjustments()}
                  className="px-3.5 py-2 text-xs font-medium border border-slate-300 bg-white text-slate-800 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  {t(lang, 'saveChanges')}
                </button>
              ) : null}

              {canManageSociety && selectedSheet.status === 'draft' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSaveAdjustments('sent_to_branch')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  {t(lang, 'sendToBranch')}
                </button>
              ) : null}

              {isBranchRole && selectedSheet.status === 'sent_to_branch' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSaveAdjustments('submitted_by_branch')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  {t(lang, 'submitFromBranch')}
                </button>
              ) : null}

              {canManageSociety && !isPosted ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePostByDate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {busy ? 'Posting...' : t(lang, 'postRecovery')}
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Recovery Line Items Grid */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {loadingItems ? (
            <div className="p-8 text-sm text-slate-500 text-center">Loading member demand lines...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 text-left">
                    <th className="py-2.5 px-3 font-medium">Customer ID / Member</th>
                    <th className="py-2.5 px-2 font-medium text-right">{t(lang, 'subscription')}</th>
                    <th className="py-2.5 px-2 font-medium text-right">{t(lang, 'rd')}</th>
                    <th className="py-2.5 px-2 font-medium text-right">{t(lang, 'loanPrincipal')}</th>
                    <th className="py-2.5 px-2 font-medium text-right">{t(lang, 'loanInterest')}</th>
                    <th className="py-2.5 px-2 font-medium text-right">{t(lang, 'other')}</th>
                    <th className="py-2.5 px-2 font-medium text-right">Demand</th>
                    <th className="py-2.5 px-3 font-medium text-right">Actual</th>
                    <th className="py-2.5 px-3 font-medium">Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it) => (
                    <tr
                      key={it.id}
                      className={it.isEdited && !isPosted ? 'bg-amber-50/50' : 'hover:bg-slate-50'}
                    >
                      <td className="py-2 px-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{it.memberName}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {it.customerId} · {it.empCode}
                          {it.daysSinceLastInterest ? ` · ${it.daysSinceLastInterest}d` : ''}
                        </div>
                      </td>

                      {(
                        [
                          ['actualSubscription', it.demandSubscription],
                          ['actualRd', it.demandRd],
                          ['actualLoanPrincipal', it.demandLoanPrincipal],
                          ['actualLoanInterest', it.demandLoanInterest],
                          ['actualOther', it.demandOther],
                        ] as const
                      ).map(([field, demandVal]) => (
                        <td key={field} className="py-2 px-2 text-right align-top">
                          {canEditItems ? (
                            <input
                              type="number"
                              min={0}
                              value={it[field]}
                              onChange={(e) => updateItemField(it.id, field, e.target.value)}
                              className="w-20 px-1.5 py-1 text-right font-mono text-xs border border-slate-300 rounded bg-white no-print"
                            />
                          ) : (
                            <div className="font-mono tabular-nums text-slate-900">{it[field]}</div>
                          )}
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5 hidden print-only">
                            {it[field]}
                          </div>
                          {demandVal !== it[field] ? (
                            <div className="text-[10px] text-amber-700 font-mono">
                              Dem: {demandVal}
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-400 font-mono no-print">
                              Dem: {demandVal}
                            </div>
                          )}
                        </td>
                      ))}

                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatINR(it.demandTotal)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#0F2744] whitespace-nowrap">
                        {formatINR(it.actualTotal)}
                      </td>
                      <td className="py-2 px-3">
                        {canEditItems ? (
                          <div>
                            <input
                              type="text"
                              value={it.remark || ''}
                              placeholder="Optional English note"
                              onChange={(e) => updateItemField(it.id, 'remark', e.target.value)}
                              className="w-36 px-2 py-1 text-xs border border-slate-300 rounded bg-white no-print"
                            />
                            {it.remark && hasNonEnglishChars(it.remark) ? (
                              <button
                                type="button"
                                onClick={() =>
                                  updateItemField(it.id, 'remark', transliterateToEnglish(it.remark || ''))
                                }
                                className="block text-[10px] text-amber-700 underline mt-0.5"
                              >
                                Convert
                              </button>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-slate-600">{it.remark || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 font-semibold border-t border-slate-300 text-xs">
                    <td className="py-2.5 px-3">{t(lang, 'total')} ({items.length})</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatINR(totals.actualSubscription)}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatINR(totals.actualRd)}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatINR(totals.actualLoanPrincipal)}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatINR(totals.actualLoanInterest)}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{formatINR(totals.actualOther)}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">{formatINR(totals.demandTotal)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#0F766E]">{formatINR(totals.actualTotal)}</td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>

        {/* Print Signature Block */}
        <div className="hidden print-only pt-10 grid-cols-3 text-xs">
          <div className="flex justify-between">
            <div>Prepared By (Society Clerk)</div>
            <div>Branch Payroll Officer</div>
            <div>Secretary / Chairman</div>
          </div>
        </div>
      </div>
    );
  }

  // --- List View ---
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2744]">{t(lang, 'navRecovery')}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Generate monthly branch salary demand sheets, adjust individual deductions, print/export, and post recoveries by exact remittance date.
          </p>
        </div>
        {canManageSociety ? (
          <button
            type="button"
            disabled={!society || branches.length === 0}
            onClick={() => setShowGen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            {t(lang, 'generateRecovery')}
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>
      ) : null}
      {notice ? (
        <div className="px-4 py-2.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">{notice}</div>
      ) : null}

      {showGen ? (
        <form onSubmit={handleGenerate} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#0F2744]">{t(lang, 'generateRecovery')}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'branch')}*</label>
              <select
                required
                value={genBranchId || branches[0]?.id || ''}
                onChange={(e) => setGenBranchId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'month')}*</label>
              <input
                type="month"
                required
                value={genMonth}
                onChange={(e) => setGenMonth(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t(lang, 'demandDate')}*</label>
              <input
                type="date"
                required
                value={genDemandDate}
                onChange={(e) => setGenDemandDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowGen(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg"
            >
              {t(lang, 'cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-teal-800"
            >
              {busy ? 'Generating...' : t(lang, 'generateRecovery')}
            </button>
          </div>
        </form>
      ) : null}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {sheets.length === 0 ? (
          <div className="p-10 text-sm text-slate-500 text-center">
            No recovery sheets generated yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Sheet No</th>
                  <th className="py-2.5 px-4 font-medium">Branch</th>
                  <th className="py-2.5 px-4 font-medium">Month</th>
                  <th className="py-2.5 px-4 font-medium text-right">Members</th>
                  <th className="py-2.5 px-4 font-medium text-right">Demand</th>
                  <th className="py-2.5 px-4 font-medium text-right">Adjusted / Posted</th>
                  <th className="py-2.5 px-4 font-medium">Posting Date</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sheets.map((rs) => (
                  <tr
                    key={rs.id}
                    onClick={() => openSheet(rs)}
                    className="cursor-pointer hover:bg-slate-50 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-mono text-xs font-medium text-[#0F2744]">{rs.sheetNo}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-800 font-medium">{rs.branchName}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{rs.recoveryMonth}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums">{rs.memberCount}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums text-slate-600">
                      {formatINR(rs.totalDemand)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-right tabular-nums font-semibold text-[#0F2744]">
                      {formatINR(rs.status === 'posted' ? rs.totalPosted : rs.totalAdjusted)}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">
                      {rs.postingDate || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          rs.status === 'posted'
                            ? 'text-emerald-700'
                            : rs.status === 'submitted_by_branch'
                              ? 'text-teal-700'
                              : rs.status === 'sent_to_branch'
                                ? 'text-[#0F2744]'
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
  );
};
