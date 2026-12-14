import React, { useState } from 'react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Database, KeyRound, ShieldCheck, Layers } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { ROLE_LABELS, t } from '../i18n/translations.ts';
import {
  isAdminUser,
  type AuditLog,
  type CanonicalRole,
  type Community,
  type Language,
  type NotifyFn,
  type OrgUnit,
  type UserProfile,
  type UserPublicProfile,
  type UserRole,
} from '../types/ipsf.ts';

interface Props {
  lang: Language;
  userProfile: UserProfile;
  profiles: UserPublicProfile[];
  orgUnits: OrgUnit[];
  communities: Community[];
  auditLogs: AuditLog[];
  onNotify: NotifyFn;
}

export const GovernanceAdminView: React.FC<Props> = ({
  lang,
  userProfile,
  profiles,
  orgUnits,
  communities,
  auditLogs,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'security' | 'rbac' | 'audit' | 'architecture'>(
    'security',
  );
  const [saving, setSaving] = useState(false);

  const isAdmin = isAdminUser(userProfile);

  const branchOptions =
    communities.length > 0
      ? communities.map((c) => ({ id: c.id, label: c.name }))
      : orgUnits
          .filter((u) => u.type === 'branch')
          .map((b) => ({ id: b.id, label: lang === 'ar' ? b.nameAr : b.nameEn }));

  const handleToggle2FA = async () => {
    setSaving(true);
    try {
      const nextState = !userProfile.twoFactorEnabled;
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', userProfile.uid), {
        twoFactorEnabled: nextState,
        updatedAt: serverTimestamp(),
      });
      const logId = `log-${Date.now()}`;
      batch.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: userProfile.uid,
        actorName: userProfile.displayName,
        action: nextState ? 'ENABLE_2FA' : 'DISABLE_2FA',
        targetPath: `users/${userProfile.uid}`,
        summary: `2FA security setting updated to ${nextState}`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      onNotify(
        'success',
        lang === 'ar'
          ? 'تم تحديث إعدادات المصادقة الثنائية وتسجيلها في سجل التدقيق.'
          : '2FA status updated and recorded in the audit trail.',
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${userProfile.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUserRole = async (
    targetProfile: UserPublicProfile,
    newRole: UserRole,
    newBranchId?: string,
  ) => {
    if (!isAdmin) return;
    setSaving(true);
    try {
      const batch = writeBatch(db);
      const branchVal = newBranchId !== undefined ? newBranchId : targetProfile.orgBranchId || '';
      const bypass = newRole === 'admin' || newRole === 'super_admin';
      batch.update(doc(db, 'userPublicProfiles', targetProfile.uid), {
        role: newRole,
        is_approved_bypass: bypass,
        orgBranchId: branchVal,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', targetProfile.uid), {
        role: newRole,
        is_approved_bypass: bypass,
        orgBranchId: branchVal,
        updatedAt: serverTimestamp(),
      });
      const logId = `log-${Date.now()}`;
      batch.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: userProfile.uid,
        actorName: userProfile.displayName,
        action: 'UPDATE_RBAC_ROLE',
        targetPath: `users/${targetProfile.uid}`,
        summary: `Assigned role=${newRole}, is_approved_bypass=${bypass}, branch=${branchVal || 'global'} to ${targetProfile.displayName}`,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      onNotify(
        'success',
        lang === 'ar' ? 'تم تحديث صلاحيات العضو بنجاح.' : 'Member role updated successfully.',
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetProfile.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const canonicalRoles: CanonicalRole[] = ['admin', 'staff', 'volunteer'];

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-2">
        {[
          {
            id: 'security' as const,
            label: lang === 'ar' ? 'أمان الحساب و 2FA' : 'Account & 2FA',
          },
          ...(isAdmin
            ? [
                {
                  id: 'rbac' as const,
                  label: lang === 'ar' ? 'إدارة الصلاحيات (RBAC)' : 'RBAC Directory',
                },
                {
                  id: 'audit' as const,
                  label: lang === 'ar' ? 'سجلات التدقيق الأمني' : 'Audit Logs',
                },
              ]
            : []),
          {
            id: 'architecture' as const,
            label: lang === 'ar' ? 'مخطط البيانات والـ API' : 'Data Schema & API',
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === tab.id
                ? 'bg-teal-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === 'security' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
                <KeyRound className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <span>{t(lang, 'twoFactorLabel')}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lang === 'ar'
                  ? 'تعزيز حماية الحساب الإداري والتطوعي وتوثيق التغييرات في السجل الأمني.'
                  : 'Enforce second-factor account protection with audit trail verification.'}
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleToggle2FA()}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              {userProfile.twoFactorEnabled
                ? lang === 'ar'
                  ? 'تعطيل 2FA'
                  : 'Disable 2FA'
                : lang === 'ar'
                  ? 'تفعيل 2FA'
                  : 'Enable 2FA'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">{lang === 'ar' ? 'الاسم' : 'Name'}</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {userProfile.displayName}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">{lang === 'ar' ? 'الصلاحية' : 'Role'}</div>
              <div className="font-semibold text-teal-700 dark:text-teal-400">
                {ROLE_LABELS[userProfile.role]?.[lang] || userProfile.role}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">{t(lang, 'twoFactorLabel')}</div>
              <div className="font-semibold">
                {userProfile.twoFactorEnabled ? t(lang, 'enabled') : t(lang, 'disabled')}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'rbac' && isAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar'
                ? 'مصفوفة صلاحيات المستخدمين (admin / staff / volunteer)'
                : 'User RBAC & Bypass Matrix'}
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 bg-slate-50 dark:bg-slate-950/60">
                  <th className="py-3 px-4 text-start font-semibold">
                    {lang === 'ar' ? 'العضو' : 'Member'}
                  </th>
                  <th className="py-3 px-4 text-start font-semibold">
                    {lang === 'ar' ? 'الدور' : 'Role'}
                  </th>
                  <th className="py-3 px-4 text-start font-semibold">
                    {lang === 'ar' ? 'استثناء الموافقة' : 'Admin Bypass'}
                  </th>
                  <th className="py-3 px-4 text-start font-semibold">
                    {lang === 'ar' ? 'الفرع / المجتمع' : 'Assigned Branch'}
                  </th>
                  <th className="py-3 px-4 text-end font-semibold">
                    {lang === 'ar' ? 'الساعات' : 'Verified Hrs'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {profiles.map((p) => {
                  const normalizedRole: CanonicalRole =
                    p.role === 'admin' || p.role === 'super_admin'
                      ? 'admin'
                      : p.role === 'volunteer'
                        ? 'volunteer'
                        : 'staff';
                  return (
                    <tr key={p.uid}>
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                        {p.displayName}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          disabled={saving || p.uid === userProfile.uid}
                          value={normalizedRole}
                          onChange={(e) =>
                            void handleUpdateUserRole(p, e.target.value as UserRole)
                          }
                          className="h-9 px-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                        >
                          {canonicalRoles.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r][lang]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono-tabular">
                        {normalizedRole === 'admin' || p.is_approved_bypass ? (
                          <span className="text-teal-700 dark:text-teal-400 font-semibold">
                            true
                          </span>
                        ) : (
                          <span className="text-slate-400">false</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          disabled={saving}
                          value={p.orgBranchId || ''}
                          onChange={(e) =>
                            void handleUpdateUserRole(p, p.role, e.target.value)
                          }
                          className="h-9 px-2.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                        >
                          <option value="">{t(lang, 'allGlobal')}</option>
                          {branchOptions.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-end font-mono-tabular font-semibold">
                        {p.verifiedHours}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'audit' && isAdmin && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {lang === 'ar' ? 'سجل التدقيق الأمني غير القابل للتعديل' : 'Immutable Security Audit Logs'}
            </h3>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">{t(lang, 'noData')}</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {auditLogs.map((log) => (
                <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5">
                    <div className="font-mono-tabular font-semibold text-teal-700 dark:text-teal-400">
                      {log.action} · {log.targetPath}
                    </div>
                    <div className="text-slate-700 dark:text-slate-300">{log.summary}</div>
                  </div>
                  <div className="text-slate-500 shrink-0">{log.actorName}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === 'architecture' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <Database className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <span>
                {lang === 'ar'
                  ? '1. قاعدة البيانات للمجتمعات والمجموعات والعضوية'
                  : '1. Communities, Groups & Membership Schema'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {[
                {
                  name: 'users',
                  cols: 'uid, name/displayName, email, role (admin|staff|volunteer), is_approved_bypass (true for admin)',
                },
                {
                  name: 'communities & groups',
                  cols: 'communities (id, name, description, location, google_classroom_id, google_classroom_link, created_by) -> groups (community_id FK ON DELETE CASCADE, type: department|section)',
                },
                {
                  name: 'membership_requests',
                  cols: 'id, user_id, target_type (community|group), target_id, status (pending|approved|rejected), reviewed_by, created_at, updated_at',
                },
                {
                  name: 'posts & events & certificates',
                  cols: 'posts (author_id, community_id, group_id, is_global, content) | events & publicCertificates & meetingRooms',
                },
              ].map((table) => (
                <div
                  key={table.name}
                  className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
                >
                  <div className="font-mono-tabular font-bold text-slate-900 dark:text-slate-100">
                    {table.name}
                  </div>
                  <div className="font-mono-tabular text-slate-600 dark:text-slate-400 leading-relaxed">
                    {table.cols}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <Layers className="w-5 h-5 text-teal-700 dark:text-teal-400" />
              <span>
                {lang === 'ar'
                  ? '2. واجهات Google Classroom & Meet و Gemini API'
                  : '2. Google Classroom, Meet & Gemini REST APIs'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  Google Classroom & Meet Proxies
                </div>
                <ul className="space-y-1 font-mono-tabular text-slate-600 dark:text-slate-400">
                  <li>GET /api/classroom/courses — List active courses</li>
                  <li>POST /api/classroom/courses — Create new Classroom</li>
                  <li>GET /api/classroom/courses/:id/details — Coursework & stream</li>
                  <li>POST /api/classroom/courses/:id/announcements — Post stream update</li>
                  <li>POST /api/meet/spaces — Create Google Meet room</li>
                </ul>
              </div>
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="font-bold text-slate-900 dark:text-slate-100">
                  Local Storage & Direct Firestore Persistence
                </div>
                <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                  <li>Direct Firestore persistence with zero Google Cloud Storage dependencies.</li>
                  <li>Client-side XLSX, CSV, and PDF report exports via SheetJS and jsPDF.</li>
                  <li>Admin Bypass enforced in Firestore rules & client membership workflow.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
