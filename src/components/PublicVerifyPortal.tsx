import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { CheckCircle2, Search, ShieldAlert, Download, QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { db, handleFirestoreError, OperationType } from '../lib/firebase.ts';
import { generateCertificatePdf } from '../lib/exports.ts';
import { t } from '../i18n/translations.ts';
import type { Language, PublicCertificate } from '../types/ipsf.ts';

interface Props {
  lang: Language;
  initialVerificationId?: string;
}

export const PublicVerifyPortal: React.FC<Props> = ({
  lang,
  initialVerificationId = '',
}) => {
  const [certId, setCertId] = useState(initialVerificationId);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [certificate, setCertificate] = useState<PublicCertificate | null>(null);
  const [qrPreview, setQrPreview] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runVerification = async (idToLookup: string) => {
    const trimmed = idToLookup.trim();
    if (!trimmed) return;
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(trimmed)) {
      setErrorMsg(
        lang === 'ar'
          ? 'صيغة الرقم التسلسلي غير صالحة.'
          : 'Invalid Verification ID format.',
      );
      setCertificate(null);
      setSearched(true);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setSearched(true);
    try {
      const snap = await getDoc(doc(db, 'publicCertificates', trimmed));
      if (!snap.exists()) {
        setCertificate(null);
        setQrPreview('');
      } else {
        const data = snap.data() as PublicCertificate;
        setCertificate(data);
        const url = `${window.location.origin}/?verify=${encodeURIComponent(data.verificationId)}`;
        const qr = await QRCode.toDataURL(url, { width: 160, margin: 1 });
        setQrPreview(qr);
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.GET, `publicCertificates/${trimmed}`);
      } catch (wrapped) {
        setErrorMsg(
          wrapped instanceof Error ? wrapped.message : 'Verification check failed.',
        );
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialVerificationId) {
      setCertId(initialVerificationId);
      void runVerification(initialVerificationId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialVerificationId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runVerification(certId);
  };

  return (
    <section
      id="public-verify"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 md:p-8"
    >
      <div className="max-w-3xl">
        <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100 mb-2">
          {t(lang, 'verifyCertTitle')}
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
          {t(lang, 'verifyCertDesc')}
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
            <input
              type="text"
              value={certId}
              onChange={(e) => setCertId(e.target.value)}
              placeholder="IPSF-CERT-2026-..."
              className="w-full h-11 ps-10 pe-4 text-sm font-mono-tabular bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !certId.trim()}
            className="h-11 px-6 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? t(lang, 'loading') : t(lang, 'verifyBtn')}
          </button>
        </form>

        {errorMsg && (
          <div className="p-4 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {searched && !loading && !errorMsg && !certificate && (
          <div className="flex items-center gap-3 p-4 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-800 dark:text-amber-200">
            <ShieldAlert className="w-5 h-5 shrink-0" />
            <span>{t(lang, 'certInvalid')}</span>
          </div>
        )}

        {certificate && (
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-6 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
              <div className="space-y-3 flex-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-teal-700 dark:text-teal-400">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>
                    {certificate.status === 'valid'
                      ? t(lang, 'certValid')
                      : lang === 'ar'
                        ? 'شهادة ملغاة'
                        : 'Revoked Certificate'}
                  </span>
                </div>

                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mb-0.5">
                    {lang === 'ar' ? 'المتطوع الممنوح' : 'Recipient'}
                  </div>
                  <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    {certificate.recipientName}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'ar' ? 'الفعالية / البرنامج' : 'Event / Program'}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {lang === 'ar' ? certificate.eventTitleAr : certificate.eventTitleEn}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'ar' ? 'الساعات المعتمدة' : 'Verified Hours'}
                    </div>
                    <div className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
                      {certificate.hours} h
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'ar' ? 'الفرع التنظيمي' : 'Organizational Branch'}
                    </div>
                    <div className="text-sm text-slate-800 dark:text-slate-200">
                      {lang === 'ar'
                        ? certificate.branchNameAr || 'الإدارة العالمية'
                        : certificate.branchNameEn || 'IPSF Global HQ'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {lang === 'ar' ? 'الرقم التسلسلي' : 'Verification ID'}
                    </div>
                    <div className="text-sm font-mono-tabular text-slate-800 dark:text-slate-200">
                      {certificate.verificationId}
                    </div>
                  </div>
                </div>

                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => void generateCertificatePdf(certificate)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>{t(lang, 'downloadPdf')}</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shrink-0">
                {qrPreview ? (
                  <img
                    src={qrPreview}
                    alt={`QR ${certificate.verificationId}`}
                    referrerPolicy="no-referrer"
                    className="w-28 h-28 object-contain"
                  />
                ) : (
                  <QrCode className="w-24 h-24 text-slate-400" />
                )}
                <span className="text-[11px] font-mono-tabular text-slate-500 mt-1">
                  {certificate.verificationId}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
