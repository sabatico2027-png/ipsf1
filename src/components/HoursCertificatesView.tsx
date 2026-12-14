import React, { useMemo, useState } from 'react';
import { doc, increment, serverTimestamp, writeBatch } from 'firebase/firestore';
import { Award, Check, Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import {
  exportHoursReportPdf,
  exportRegistrationsToCsv,
  exportRegistrationsToExcel,
  generateCertificatePdf,
} from '../lib/exports.ts';
import { t } from '../i18n/translations.ts';
import {
  isStaffOrAdminUser,
  type Community,
  type EventRegistration,
  type IpsfEvent,
  type Language,
  type NotifyFn,
  type OrgUnit,
  type PublicCertificate,
  type UserProfile,
} from '../types/ipsf.ts';

interface Props {
  lang: Language;
  mode: 'hours' | 'certificates';
  registrations: EventRegistration[];
  events: IpsfEvent[];
  orgUnits: OrgUnit[];
  communities?: Community[];
  certificates: PublicCertificate[];
  userProfile: UserProfile;
  onOpenVerify: (certId: string) => void;
  onNotify: NotifyFn;
}

export const HoursCertificatesView: React.FC<Props> = ({
  lang,
  mode,
  registrations,
  events,
  orgUnits,
  communities = [],
  certificates,
  userProfile,
  onOpenVerify,
  onNotify,
}) => {
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isSupervisor = isStaffOrAdminUser(userProfile);

  const visibleRegistrations = useMemo(() => {
    if (isSupervisor) return registrations;
    return registrations.filter((r) => r.userId === userProfile.uid);
  }, [registrations, isSupervisor, userProfile.uid]);

  const visibleCertificates = useMemo(() => {
    if (isSupervisor) return certificates;
    return certificates.filter((c) => c.userId === userProfile.uid);
  }, [certificates, isSupervisor, userProfile.uid]);

  const handleReviewHours = async (
    reg: EventRegistration,
    decision: 'approved' | 'rejected',
  ) => {
    setProcessingId(reg.id);
    setErrorMsg(null);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'registrations', reg.id), {
        hoursStatus: decision,
        status: decision === 'approved' ? 'completed' : reg.status,
        approvedBy: userProfile.uid,
        updatedAt: serverTimestamp(),
      });

      if (decision === 'approved') {
        batch.update(doc(db, 'userPublicProfiles', reg.userId), {
          verifiedHours: increment(reg.hoursLogged),
          badgesCount: increment(1),
          updatedAt: serverTimestamp(),
        });

        const ev = events.find((e) => e.id === reg.eventId);
        const branchId = reg.orgBranchId || ev?.orgBranchId;
        const comm = communities.find((c) => c.id === branchId);
        const branch = orgUnits.find((u) => u.id === branchId);
        const verificationId = `IPSF-CERT-2026-${Math.random()
          .toString(36)
          .slice(2, 8)
          .toUpperCase()}`;

        batch.set(doc(db, 'publicCertificates', verificationId), {
          verificationId,
          userId: reg.userId,
          recipientName: reg.userName,
          eventId: reg.eventId,
          eventTitleAr: ev?.titleAr || reg.eventTitle,
          eventTitleEn: ev?.titleEn || reg.eventTitle,
          branchNameAr: comm?.nameAr || comm?.name || branch?.nameAr || 'الإدارة العالمية',
          branchNameEn: comm?.nameEn || comm?.name || branch?.nameEn || 'IPSF Global HQ',
          hours: reg.hoursLogged,
          status: 'valid',
          issuedBy: userProfile.displayName,
          issuedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      onNotify(
        'success',
        decision === 'approved'
          ? lang === 'ar'
            ? `تم اعتماد ساعات ${reg.userName} وإصدار الشهادة الرقمية.`
            : `Approved hours and issued certificate for ${reg.userName}.`
          : lang === 'ar'
            ? `تم رفض سجل الساعات.`
            : 'Hours log rejected.',
      );
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.UPDATE, `registrations/${reg.id}`);
      } catch (wrapped) {
        setErrorMsg(wrapped instanceof Error ? wrapped.message : 'Failed to update hours.');
      }
    } finally {
      setProcessingId(null);
    }
  };

  if (mode === 'certificates') {
    return (
      <div className="space-y-6">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {t(lang, 'certificatesNav')}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {lang === 'ar'
                ? 'تصدر الشهادات الرقمية تلقائياً فور اعتماد ساعات التطوع مع رمز QR للتحقق العام.'
                : 'Digital certificates are automatically issued upon hours approval with embedded QR verification.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenVerify('')}
            className="px-4 py-2 text-xs font-semibold text-teal-800 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-100 transition-colors cursor-pointer"
          >
            {t(lang, 'verifyPortalNav')}
          </button>
        </div>

        {visibleCertificates.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
            <Award className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-500 dark:text-slate-400">{t(lang, 'noData')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {visibleCertificates.map((cert) => (
              <div
                key={cert.verificationId}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-mono-tabular font-semibold text-teal-700 dark:text-teal-400">
                    {cert.verificationId}
                  </span>
                  <span className="text-xs text-slate-500 font-mono-tabular">
                    {cert.hours} h · {cert.status.toUpperCase()}
                  </span>
                </div>

                <div>
                  <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                    {lang === 'ar' ? cert.eventTitleAr : cert.eventTitleEn}
                  </div>
                  <div className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    {cert.recipientName} ·{' '}
                    {lang === 'ar'
                      ? cert.branchNameAr || 'الإدارة العالمية'
                      : cert.branchNameEn || 'Global HQ'}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => void generateCertificatePdf(cert)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t(lang, 'downloadPdf')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenVerify(cert.verificationId)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer"
                  >
                    {t(lang, 'verifyBtn')}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {t(lang, 'hoursNav')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'ar'
              ? 'مراجعة واعتماد ساعات التطوع وتصدير التقارير الرسمية'
              : 'Review, approve volunteer service logs, and export audit reports'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => exportRegistrationsToExcel(visibleRegistrations)}
            disabled={visibleRegistrations.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{t(lang, 'exportExcel')}</span>
          </button>
          <button
            type="button"
            onClick={() => exportRegistrationsToCsv(visibleRegistrations)}
            disabled={visibleRegistrations.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t(lang, 'exportCsv')}</span>
          </button>
          <button
            type="button"
            onClick={() => exportHoursReportPdf(visibleRegistrations)}
            disabled={visibleRegistrations.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{t(lang, 'exportPdfReport')}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {visibleRegistrations.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">{t(lang, 'noData')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                  <th className="py-3 px-4 text-start font-semibold">
                    {lang === 'ar' ? 'المتطوع' : 'Volunteer'}
                  </th>
                  <th className="py-3 px-4 text-start font-semibold">
                    {lang === 'ar' ? 'الفعالية' : 'Event'}
                  </th>
                  <th className="py-3 px-4 text-center font-semibold">QR</th>
                  <th className="py-3 px-4 text-end font-semibold">
                    {lang === 'ar' ? 'الساعات' : 'Hours'}
                  </th>
                  <th className="py-3 px-4 text-start font-semibold">
                    {lang === 'ar' ? 'الحالة' : 'Approval'}
                  </th>
                  {isSupervisor && (
                    <th className="py-3 px-4 text-end font-semibold">
                      {lang === 'ar' ? 'إجراء' : 'Action'}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleRegistrations.map((reg) => (
                  <tr key={reg.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-medium text-slate-900 dark:text-slate-100">
                      {reg.userName}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                      {reg.eventTitle}
                    </td>
                    <td className="py-3 px-4 text-center font-mono-tabular text-xs">
                      {reg.qrVerified ? (
                        <span className="text-teal-700 dark:text-teal-400 font-semibold">
                          Verified
                        </span>
                      ) : (
                        <span className="text-slate-400">Pending</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-end font-mono-tabular font-semibold text-slate-900 dark:text-slate-100">
                      {reg.hoursLogged} h
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          reg.hoursStatus === 'approved'
                            ? 'text-teal-700 dark:text-teal-400 font-semibold'
                            : reg.hoursStatus === 'rejected'
                              ? 'text-red-600 font-semibold'
                              : 'text-amber-600 font-semibold'
                        }
                      >
                        {reg.hoursStatus === 'approved'
                          ? lang === 'ar'
                            ? 'معتمد'
                            : 'Approved'
                          : reg.hoursStatus === 'rejected'
                            ? lang === 'ar'
                              ? 'مرفوض'
                              : 'Rejected'
                            : lang === 'ar'
                              ? 'قيد المراجعة'
                              : 'Pending'}
                      </span>
                    </td>
                    {isSupervisor && (
                      <td className="py-3 px-4 text-end">
                        {reg.hoursStatus === 'pending' && (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={processingId === reg.id}
                              onClick={() => void handleReviewHours(reg, 'approved')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{t(lang, 'approveHours')}</span>
                            </button>
                            <button
                              type="button"
                              disabled={processingId === reg.id}
                              onClick={() => void handleReviewHours(reg, 'rejected')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>{t(lang, 'rejectHours')}</span>
                            </button>
                          </div>
                        )}
                      </td>
                    )}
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
