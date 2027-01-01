import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { createRoleAssignment, deleteRoleAssignment } from '../services/db';
import type { Branch, Member, RoleAssignment, Society, UiLanguage } from '../types/models';
import { t } from '../utils/i18n';
import { EnglishTextInput } from './EnglishTextInput';

interface RolesViewProps {
  lang: UiLanguage;
  societies: Society[];
  branches: Branch[];
  members: Member[];
  assignments: RoleAssignment[];
  onRefresh: () => Promise<void>;
}

export const RolesView: React.FC<RolesViewProps> = ({
  lang,
  societies,
  branches,
  members,
  assignments,
  onRefresh,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    email: '',
    displayName: '',
    role: 'branch_manager' as Exclude<RoleAssignment['role'], 'super_admin'>,
    societyId: societies[0]?.id || '',
    branchId: '',
    memberId: '',
  });

  const targetSocietyId = form.societyId || societies[0]?.id || '';
  const socBranches = branches.filter((b) => b.societyId === targetSocietyId);
  const socMembers = members.filter((m) => m.societyId === targetSocietyId);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSocietyId) {
      setError('Create a society first.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const mem = socMembers.find((m) => m.id === form.memberId);
      await createRoleAssignment({
        email: form.email,
        displayName: form.displayName || mem?.fullName || 'Authorized User',
        role: form.role,
        societyId: targetSocietyId,
        branchId: form.role === 'branch_manager' ? form.branchId || socBranches[0]?.id : mem?.branchId,
        memberId: form.role === 'member' ? mem?.id : undefined,
        customerId: form.role === 'member' ? mem?.customerId : undefined,
      });
      await onRefresh();
      setForm({ ...form, email: '', displayName: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    setBusy(true);
    try {
      await deleteRoleAssignment(id);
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
        <h2 className="text-lg font-semibold text-[#0F2744]">{t(lang, 'navRoles')}</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Authorize Google emails for Society Admin, Branch Payroll Manager, or individual Member Mobile App logins.
        </p>
      </div>

      {error ? (
        <div className="px-4 py-2.5 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">{error}</div>
      ) : null}

      <form onSubmit={handleAssign} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-[#0F2744]">{t(lang, 'assignLogin')}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <EnglishTextInput
            lang={lang}
            label="Google Email"
            type="email"
            required
            placeholder="branch.manager@gmail.com"
            value={form.email}
            onChange={(v) => setForm({ ...form, email: v })}
          />
          <EnglishTextInput
            lang={lang}
            label="Full Name (English)"
            required
            placeholder="Rajesh Kulkarni"
            value={form.displayName}
            onChange={(v) => setForm({ ...form, displayName: v })}
          />
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as typeof form.role })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="society_admin">Society Admin (Head Office)</option>
              <option value="branch_manager">Branch Manager Portal</option>
              <option value="director">Director (Loan Review)</option>
              <option value="secretary">Secretary (Meeting / Resolution)</option>
              <option value="chairman">Chairman (Final Sanction)</option>
              <option value="member">Member / Customer App</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Society</label>
            <select
              value={targetSocietyId}
              onChange={(e) => setForm({ ...form, societyId: e.target.value, branchId: '', memberId: '' })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {societies.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          {form.role === 'branch_manager' ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Assigned Branch</label>
              <select
                value={form.branchId || socBranches[0]?.id || ''}
                onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {socBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {form.role === 'member' ? (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Linked Member</label>
              <select
                value={form.memberId || socMembers[0]?.id || ''}
                onChange={(e) => setForm({ ...form, memberId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {socMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.customerId} — {m.fullName}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy || societies.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#0F766E] text-white rounded-lg hover:bg-teal-800 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {busy ? 'Assigning...' : t(lang, 'assignLogin')}
          </button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {assignments.length === 0 ? (
          <div className="p-8 text-sm text-slate-500 text-center">No external logins assigned yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 text-left">
                  <th className="py-2.5 px-4 font-medium">Email</th>
                  <th className="py-2.5 px-4 font-medium">Name</th>
                  <th className="py-2.5 px-4 font-medium">Role</th>
                  <th className="py-2.5 px-4 font-medium">Scope</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-800">{a.email}</td>
                    <td className="py-2.5 px-4 text-xs font-medium text-slate-900">{a.displayName}</td>
                    <td className="py-2.5 px-4 text-xs text-[#0F766E] font-medium">
                      {a.role.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-500">
                      {a.customerId || branches.find((b) => b.id === a.branchId)?.name || societies.find((s) => s.id === a.societyId)?.code}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemove(a.id)}
                        className="text-slate-400 hover:text-red-600 p-1"
                        title="Remove role"
                      >
                        <Trash2 className="w-4 h-4" />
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
