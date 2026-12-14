import React, { useMemo, useState } from 'react';
import { Sparkles, Building2, Clock, Users, CalendarCheck2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import { t } from '../i18n/translations.ts';
import type {
  Community,
  EventRegistration,
  Group,
  IpsfEvent,
  Language,
  OrgUnit,
  PublicCertificate,
  UserPublicProfile,
} from '../types/ipsf.ts';

interface Props {
  lang: Language;
  orgUnits: OrgUnit[];
  communities?: Community[];
  groups?: Group[];
  events: IpsfEvent[];
  registrations: EventRegistration[];
  profiles: UserPublicProfile[];
  certificates: PublicCertificate[];
  canSeed: boolean;
  onSeedOrg: () => Promise<void>;
  seeding: boolean;
}

export const DashboardView: React.FC<Props> = ({
  lang,
  orgUnits,
  communities = [],
  groups = [],
  events,
  registrations,
  profiles,
  certificates,
  canSeed,
  onSeedOrg,
  seeding,
}) => {
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');
  const [selectedDeptId, setSelectedDeptId] = useState<string>('all');
  const [aiBriefing, setAiBriefing] = useState<string>('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const branches = useMemo(() => {
    if (communities.length > 0) {
      return communities.map((c, idx) => ({
        id: c.id,
        nameAr: c.nameAr || c.name,
        nameEn: c.nameEn || c.name,
        code: `BR-${idx + 1}`,
        memberCount: profiles.filter((p) => p.orgBranchId === c.id).length || 1,
      }));
    }
    return orgUnits.filter((u) => u.type === 'branch');
  }, [communities, orgUnits, profiles]);

  const departments = useMemo(() => {
    if (groups.length > 0) {
      return groups
        .filter((g) => selectedBranchId === 'all' || g.community_id === selectedBranchId)
        .map((g) => ({
          id: g.id,
          nameAr: g.nameAr || g.name,
          nameEn: g.nameEn || g.name,
        }));
    }
    return orgUnits.filter(
      (u) =>
        u.type === 'department' &&
        (selectedBranchId === 'all' || u.parentId === selectedBranchId),
    );
  }, [groups, orgUnits, selectedBranchId]);

  const filteredEvents = useMemo(
    () =>
      events.filter((e) => {
        if (selectedBranchId !== 'all' && e.orgBranchId !== selectedBranchId) return false;
        if (selectedDeptId !== 'all' && e.orgDepartmentId !== selectedDeptId) return false;
        return true;
      }),
    [events, selectedBranchId, selectedDeptId],
  );

  const filteredRegistrations = useMemo(
    () =>
      registrations.filter((r) => {
        if (selectedBranchId !== 'all' && r.orgBranchId !== selectedBranchId) return false;
        if (selectedDeptId !== 'all' && r.orgDepartmentId !== selectedDeptId) return false;
        return true;
      }),
    [registrations, selectedBranchId, selectedDeptId],
  );

  const totalApprovedHours = useMemo(() => {
    const regHours = filteredRegistrations
      .filter((r) => r.hoursStatus === 'approved')
      .reduce((acc, r) => acc + (r.hoursLogged || 0), 0);
    const certHours = certificates.reduce((acc, c) => acc + (c.hours || 0), 0);
    return Math.max(regHours, certHours);
  }, [filteredRegistrations, certificates]);

  const activeVolunteerCount = useMemo(() => {
    if (profiles.length > 0) {
      return profiles.filter(
        (p) => selectedBranchId === 'all' || p.orgBranchId === selectedBranchId,
      ).length;
    }
    return branches
      .filter((u) => selectedBranchId === 'all' || u.id === selectedBranchId)
      .reduce((acc, u) => acc + (u.memberCount || 0), 0);
  }, [profiles, branches, selectedBranchId]);

  const activeEventsCount = filteredEvents.filter(
    (e) => e.status === 'upcoming' || e.status === 'ongoing',
  ).length;

  const completionRate = useMemo(() => {
    if (filteredRegistrations.length === 0) return 0;
    const done = filteredRegistrations.filter((r) => r.hoursStatus === 'approved').length;
    return Math.round((done / filteredRegistrations.length) * 100);
  }, [filteredRegistrations]);

  const branchBreakdown = useMemo(() => {
    return branches.map((b) => {
      const branchEvents = events.filter((e) => e.orgBranchId === b.id);
      const branchRegs = registrations.filter((r) => r.orgBranchId === b.id);
      const approvedHours = branchRegs
        .filter((r) => r.hoursStatus === 'approved')
        .reduce((acc, r) => acc + r.hoursLogged, 0);
      return {
        id: b.id,
        name: lang === 'ar' ? b.nameAr : b.nameEn,
        code: b.code,
        members: b.memberCount,
        eventsCount: branchEvents.length,
        approvedHours,
      };
    });
  }, [branches, events, registrations, lang]);

  const handleGenerateBriefing = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await authFetch('/api/gemini/analyze', {
        method: 'POST',
        body: JSON.stringify({
          task: 'executive_briefing',
          language: lang,
          payload: {
            scope: selectedBranchId,
            totalApprovedHours,
            activeVolunteerCount,
            activeEventsCount,
            completionRate,
            branches: branchBreakdown,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate AI briefing.');
      }
      setAiBriefing(data.result || '');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const maxHoursBar = Math.max(
    1,
    ...branchBreakdown.map((b) => b.approvedHours || b.members / 10),
  );

  return (
    <div className="space-y-6">
      {/* Scope Filter Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label={t(lang, 'filterByBranch')}
            value={selectedBranchId}
            onChange={(e) => {
              setSelectedBranchId(e.target.value);
              setSelectedDeptId('all');
            }}
            className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="all">{t(lang, 'allGlobal')}</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {lang === 'ar' ? b.nameAr : b.nameEn}
              </option>
            ))}
          </select>

          <select
            aria-label={t(lang, 'filterByDepartment')}
            value={selectedDeptId}
            onChange={(e) => setSelectedDeptId(e.target.value)}
            className="h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
          >
            <option value="all">
              {lang === 'ar' ? 'جميع الدوائر' : 'All Departments'}
            </option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {lang === 'ar' ? d.nameAr : d.nameEn}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          {orgUnits.length === 0 && canSeed && (
            <button
              type="button"
              onClick={() => void onSeedOrg()}
              disabled={seeding}
              className="h-10 px-4 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {seeding ? t(lang, 'seeding') : t(lang, 'seedOrgBtn')}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleGenerateBriefing()}
            disabled={aiLoading}
            className="inline-flex items-center gap-2 h-10 px-4 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>{aiLoading ? t(lang, 'analyzing') : t(lang, 'generateAiBriefing')}</span>
          </button>
        </div>
      </div>

      {/* 4 Tabular KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: t(lang, 'totalVerifiedHours'),
            value: `${totalApprovedHours.toLocaleString()} h`,
            icon: Clock,
          },
          {
            label: t(lang, 'activeVolunteers'),
            value: activeVolunteerCount.toLocaleString(),
            icon: Users,
          },
          {
            label: t(lang, 'ongoingEvents'),
            value: activeEventsCount.toLocaleString(),
            icon: CalendarCheck2,
          },
          {
            label: t(lang, 'completionRate'),
            value: `${completionRate}%`,
            icon: Building2,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
              <span>{kpi.label}</span>
              <kpi.icon className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            </div>
            <div className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Gemini Executive Briefing Output */}
      {(aiBriefing || aiError) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <div className="flex items-center gap-2 text-sm font-bold text-teal-800 dark:text-teal-400 mb-3">
            <Sparkles className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? 'التقرير التحليلي التنفيذي (Gemini Intelligence)'
                : 'Gemini Executive Operations Briefing'}
            </span>
          </div>
          {aiError ? (
            <p className="text-sm text-red-600 dark:text-red-400">{aiError}</p>
          ) : (
            <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
              {aiBriefing}
            </div>
          )}
        </div>
      )}

      {/* Regional Branch Performance Table + Visual Bar Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-4">
            {lang === 'ar' ? 'أداء الفروع الإقليمية' : 'Regional Branch Performance'}
          </h3>
          {branchBreakdown.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t(lang, 'noData')}
              </p>
              {canSeed && (
                <button
                  type="button"
                  onClick={() => void onSeedOrg()}
                  disabled={seeding}
                  className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
                >
                  {seeding ? t(lang, 'seeding') : t(lang, 'seedOrgBtn')}
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 text-start font-semibold">
                      {lang === 'ar' ? 'الفرع' : 'Branch'}
                    </th>
                    <th className="py-2.5 text-end font-semibold">
                      {lang === 'ar' ? 'الكود' : 'Code'}
                    </th>
                    <th className="py-2.5 text-end font-semibold">
                      {lang === 'ar' ? 'الأعضاء' : 'Members'}
                    </th>
                    <th className="py-2.5 text-end font-semibold">
                      {lang === 'ar' ? 'الفعاليات' : 'Events'}
                    </th>
                    <th className="py-2.5 text-end font-semibold">
                      {lang === 'ar' ? 'ساعات معتمدة' : 'Approved Hrs'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {branchBreakdown.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 font-medium text-slate-900 dark:text-slate-100">
                        {b.name}
                      </td>
                      <td className="py-3 text-end font-mono-tabular text-xs text-slate-500">
                        {b.code}
                      </td>
                      <td className="py-3 text-end font-mono-tabular text-slate-700 dark:text-slate-300">
                        {b.members.toLocaleString()}
                      </td>
                      <td className="py-3 text-end font-mono-tabular text-slate-700 dark:text-slate-300">
                        {b.eventsCount}
                      </td>
                      <td className="py-3 text-end font-mono-tabular font-semibold text-teal-700 dark:text-teal-400">
                        {b.approvedHours}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-1">
              {lang === 'ar' ? 'توزيع الجهد التطوعي الإقليمي' : 'Regional Capacity Distribution'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
              {lang === 'ar'
                ? 'مقارنة الساعات المعتمدة وقدرة الفروع النشطة'
                : 'Approved service output & member capacity across branches'}
            </p>
          </div>

          {branchBreakdown.length === 0 ? (
            <div className="h-44 flex items-center justify-center text-xs text-slate-400">
              {t(lang, 'noData')}
            </div>
          ) : (
            <div className="space-y-4">
              {branchBreakdown.map((b) => {
                const metricVal = b.approvedHours > 0 ? b.approvedHours : Math.round(b.members / 10);
                const pct = Math.min(100, Math.round((metricVal / maxHoursBar) * 100));
                return (
                  <div key={b.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[65%]">
                        {b.name}
                      </span>
                      <span className="font-mono-tabular text-slate-500">
                        {b.approvedHours > 0 ? `${b.approvedHours} h` : `${b.members} members`}
                      </span>
                    </div>
                    <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600 dark:bg-teal-500 rounded-full transition-all duration-300"
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
