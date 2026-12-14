import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Building2, GitBranch, Layers, Plus, Users } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { ORG_TYPE_LABELS, t } from '../i18n/translations.ts';
import type { Language, OrgUnit, OrgUnitType, UserProfile } from '../types/ipsf.ts';

interface Props {
  lang: Language;
  orgUnits: OrgUnit[];
  userProfile: UserProfile;
  onSeedOrg: () => Promise<void>;
  seeding: boolean;
}

export const HierarchyView: React.FC<Props> = ({
  lang,
  orgUnits,
  userProfile,
  onSeedOrg,
  seeding,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [type, setType] = useState<OrgUnitType>('branch');
  const [parentId, setParentId] = useState('');
  const [region, setRegion] = useState('');
  const [code, setCode] = useState('');
  const [leadName, setLeadName] = useState('');
  const [memberCount, setMemberCount] = useState(25);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const canManage = ['super_admin', 'branch_director', 'department_manager'].includes(
    userProfile.role,
  );

  const grouped = useMemo(() => {
    const hq = orgUnits.filter((u) => u.type === 'global_hq');
    const branches = orgUnits.filter((u) => u.type === 'branch');
    const depts = orgUnits.filter((u) => u.type === 'department');
    const sections = orgUnits.filter((u) => u.type === 'section');
    return { hq, branches, depts, sections };
  }, [orgUnits]);

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim() || !nameEn.trim() || !code.trim()) return;
    setSaving(true);
    setFormError(null);
    const id = `unit-${type}-${Date.now()}`;
    try {
      await setDoc(doc(db, 'orgUnits', id), {
        id,
        nameAr: nameAr.trim().slice(0, 150),
        nameEn: nameEn.trim().slice(0, 150),
        type,
        parentId: parentId.trim(),
        region: region.trim().slice(0, 100),
        code: code.trim().toUpperCase().slice(0, 24),
        leadName: leadName.trim().slice(0, 120),
        memberCount: Number(memberCount) || 0,
        createdBy: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNameAr('');
      setNameEn('');
      setCode('');
      setRegion('');
      setLeadName('');
      setShowForm(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, `orgUnits/${id}`);
      } catch (wrapped) {
        setFormError(wrapped instanceof Error ? wrapped.message : 'Failed to save unit.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {lang === 'ar'
              ? 'الهيكلية التنظيمية العالمية (4 مستويات)'
              : '4-Tier Global Organizational Hierarchy'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {lang === 'ar'
              ? 'الإدارة المركزية العالمية -> الفروع الإقليمية -> الدوائر -> الأقسام التنفيذية'
              : 'Global HQ -> Regional Branches -> Departments -> Operational Sections'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {orgUnits.length === 0 && canManage && (
            <button
              type="button"
              onClick={() => void onSeedOrg()}
              disabled={seeding}
              className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {seeding ? t(lang, 'seeding') : t(lang, 'seedOrgBtn')}
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => setShowForm((s) => !s)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t(lang, 'createUnit')}</span>
            </button>
          )}
        </div>
      </div>

      {showForm && canManage && (
        <form
          onSubmit={(e) => void handleCreateUnit(e)}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'createUnit')}
          </h3>
          {formError && (
            <div className="p-3 text-xs text-red-600 bg-red-50 dark:bg-red-950/30 rounded-lg">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as OrgUnitType)}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              {(['global_hq', 'branch', 'department', 'section'] as OrgUnitType[]).map((ut) => (
                <option key={ut} value={ut}>
                  {ORG_TYPE_LABELS[ut][lang]}
                </option>
              ))}
            </select>

            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            >
              <option value="">
                {lang === 'ar' ? 'بدون وحدة أعلى (مستوى جذري)' : 'No Parent Unit (Root)'}
              </option>
              {orgUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  {lang === 'ar' ? u.nameAr : u.nameEn} ({u.code})
                </option>
              ))}
            </select>

            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={lang === 'ar' ? 'الرمز المختصر (مثل BR-GULF)' : 'Unit Code (e.g. BR-GULF)'}
              className="h-10 px-3 text-sm font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />

            <input
              type="text"
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder={lang === 'ar' ? 'الاسم بالعربية' : 'Arabic Name'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />

            <input
              type="text"
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder={lang === 'ar' ? 'الاسم بالإنجليزية' : 'English Name'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />

            <input
              type="text"
              value={region}
              onChange={(e) => setRegion(e.target.value)}
              placeholder={lang === 'ar' ? 'المنطقة / الإقليم' : 'Region / Country'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />

            <input
              type="text"
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
              placeholder={lang === 'ar' ? 'اسم المسؤول' : 'Unit Lead Name'}
              className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />

            <input
              type="number"
              min={0}
              value={memberCount}
              onChange={(e) => setMemberCount(Number(e.target.value))}
              placeholder={lang === 'ar' ? 'عدد المتطوعين' : 'Member Count'}
              className="h-10 px-3 text-sm font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
            >
              {saving ? t(lang, 'loading') : t(lang, 'confirm')}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              {t(lang, 'cancel')}
            </button>
          </div>
        </form>
      )}

      {orgUnits.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <Building2 className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">{t(lang, 'noData')}</p>
        </div>
      ) : (
        <div className="space-y-6">
          {[
            { title: ORG_TYPE_LABELS.global_hq[lang], items: grouped.hq, icon: Building2 },
            { title: ORG_TYPE_LABELS.branch[lang], items: grouped.branches, icon: GitBranch },
            { title: ORG_TYPE_LABELS.department[lang], items: grouped.depts, icon: Layers },
            { title: ORG_TYPE_LABELS.section[lang], items: grouped.sections, icon: Users },
          ].map(
            (tier) =>
              tier.items.length > 0 && (
                <div key={tier.title} className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-200">
                    <tier.icon className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                    <span>{tier.title}</span>
                    <span className="text-xs font-mono-tabular text-slate-500">
                      ({tier.items.length})
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {tier.items.map((unit) => {
                      const parent = orgUnits.find((p) => p.id === unit.parentId);
                      return (
                        <div
                          key={unit.id}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono-tabular font-semibold text-teal-700 dark:text-teal-400">
                              {unit.code}
                            </span>
                            <span>{unit.region || 'Global'}</span>
                          </div>
                          <h4 className="text-base font-bold text-slate-900 dark:text-slate-100">
                            {lang === 'ar' ? unit.nameAr : unit.nameEn}
                          </h4>
                          <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 pt-2 border-t border-slate-100 dark:border-slate-800">
                            {parent && (
                              <div>
                                {lang === 'ar' ? 'يتبع:' : 'Reports to:'}{' '}
                                <span className="text-slate-800 dark:text-slate-200 font-medium">
                                  {lang === 'ar' ? parent.nameAr : parent.nameEn}
                                </span>
                              </div>
                            )}
                            {unit.leadName && (
                              <div>
                                {lang === 'ar' ? 'المسؤول:' : 'Lead:'}{' '}
                                <span className="text-slate-800 dark:text-slate-200">
                                  {unit.leadName}
                                </span>
                              </div>
                            )}
                            <div className="font-mono-tabular">
                              {lang === 'ar' ? 'المتطوعون:' : 'Members:'}{' '}
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {unit.memberCount.toLocaleString()}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ),
          )}
        </div>
      )}
    </div>
  );
};
