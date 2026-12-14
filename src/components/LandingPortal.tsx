import React, { useState } from 'react';
import { Globe2, QrCode, ShieldCheck, Video, Moon, Sun, Languages, Mail, Lock, User as UserIcon } from 'lucide-react';
import { PublicVerifyPortal } from './PublicVerifyPortal.tsx';
import { t } from '../i18n/translations.ts';
import type { Language } from '../types/ipsf.ts';

export interface OnboardingDraft {
  fullName?: string;
  country?: string;
}

interface Props {
  lang: Language;
  dark: boolean;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onSignInGoogle: (draft?: OnboardingDraft) => Promise<void>;
  onSignInApple: (draft?: OnboardingDraft) => Promise<void>;
  onSignInEmail: (email: string, password: string) => Promise<void>;
  onRegisterEmail: (
    email: string,
    password: string,
    fullName: string,
    country: string,
  ) => Promise<void>;
  signingIn: boolean;
  authError: string | null;
  initialVerifyId: string;
}

const GoogleSignInButton: React.FC<{
  label: string;
  onClick: () => void;
  disabled: boolean;
}> = ({ label, onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="gsi-material-button w-full"
  >
    <div className="gsi-material-button-content-wrapper">
      <div className="gsi-material-button-icon">
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          style={{ display: 'block' }}
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      </div>
      <span className="gsi-material-button-contents">{label}</span>
    </div>
  </button>
);

const AppleSignInButton: React.FC<{
  label: string;
  onClick: () => void;
  disabled: boolean;
}> = ({ label, onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="w-full h-[42px] px-4 rounded-lg bg-slate-950 hover:bg-slate-800 text-white dark:bg-white dark:hover:bg-slate-100 dark:text-slate-950 border border-slate-950 dark:border-white text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
  >
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      className="w-[18px] h-[18px] fill-current shrink-0"
      aria-hidden="true"
    >
      <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z" />
    </svg>
    <span>{label}</span>
  </button>
);

export const LandingPortal: React.FC<Props> = ({
  lang,
  dark,
  onToggleLang,
  onToggleTheme,
  onSignInGoogle,
  onSignInApple,
  onSignInEmail,
  onRegisterEmail,
  signingIn,
  authError,
  initialVerifyId,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [country, setCountry] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (authMode === 'login') {
      void onSignInEmail(email, password);
    } else {
      void onRegisterEmail(email, password, fullName, country);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-xl font-bold tracking-tight text-teal-800 dark:text-teal-400 whitespace-nowrap shrink-0"
          >
            {t(lang, 'brandName')}
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a
              href="#auth-portal"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
            </a>
            <a
              href="#capabilities"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'ar' ? 'الهيكل العالمي' : 'Hierarchy'}
            </a>
            <a
              href="#public-verify"
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {t(lang, 'verifyPortalNav')}
            </a>
            <button
              type="button"
              onClick={onToggleLang}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Languages className="w-4 h-4" />
              <span>{t(lang, 'switchLang')}</span>
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
              className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {authMode === 'login'
                ? lang === 'ar'
                  ? 'إنشاء حساب'
                  : 'Create Account'
                : lang === 'ar'
                  ? 'تسجيل الدخول'
                  : 'Sign In'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-7xl mx-auto px-6 py-10 md:py-12 space-y-12">
        {/* Main Screen: Sign In / Create Account Gateway + Editorial Showcase */}
        <section
          id="auth-portal"
          className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch"
        >
          {/* Left/Start: Sign In or Create Account Card */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 md:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  <span>{t(lang, 'brandFull')}</span>
                </div>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  aria-label="Toggle color mode"
                  className="p-2 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg border border-slate-200 dark:border-slate-800 transition-colors cursor-pointer"
                >
                  {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>

              <div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  {authMode === 'login'
                    ? lang === 'ar'
                      ? 'تسجيل الدخول إلى منصة IPSF'
                      : 'Sign in to IPSF Platform'
                    : lang === 'ar'
                      ? 'إنشاء حساب متطوع جديد'
                      : 'Create an IPSF Account'}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {authMode === 'login'
                    ? lang === 'ar'
                      ? 'سجّل الدخول للوصول إلى الفعاليات، ساعات التطوع، والشهادات الرقمية.'
                      : 'Access your regional branch, volunteer events, hours, and digital credentials.'
                    : lang === 'ar'
                      ? 'أنشئ حسابك التطوعي للانضمام إلى أحد فروع وأقسام المنصة العالمية.'
                      : 'Register as a global volunteer and join your regional branch and department.'}
                </p>
              </div>

              {/* Segmented Tab Switcher: Sign In vs Create Account */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAuthMode('login')}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lang === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('register')}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {lang === 'ar' ? 'إنشاء حساب جديد' : 'Create Account'}
                </button>
              </div>

              {authError && (
                <div className="p-3 text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-lg leading-relaxed">
                  {authError}
                </div>
              )}

              {/* Primary Instant Google & Apple Sign In / Create Account */}
              <div className="space-y-2.5">
                <GoogleSignInButton
                  label={
                    authMode === 'login'
                      ? t(lang, 'signInGoogle')
                      : lang === 'ar'
                        ? 'إنشاء حساب سريع عبر Google'
                        : 'Create Account with Google'
                  }
                  onClick={() =>
                    void onSignInGoogle(
                      authMode === 'register' ? { fullName, country } : undefined,
                    )
                  }
                  disabled={signingIn}
                />
                <AppleSignInButton
                  label={
                    authMode === 'login'
                      ? t(lang, 'signInApple')
                      : lang === 'ar'
                        ? 'إنشاء حساب سريع عبر Apple'
                        : 'Create Account with Apple'
                  }
                  onClick={() =>
                    void onSignInApple(
                      authMode === 'register' ? { fullName, country } : undefined,
                    )
                  }
                  disabled={signingIn}
                />
              </div>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="shrink-0 px-3 text-[11px] text-slate-400">
                  {lang === 'ar' ? 'أو بالبريد الإلكتروني' : 'Or with Email & Password'}
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              <form onSubmit={handleSubmit} className="space-y-3">
                {authMode === 'register' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                        className="w-full h-10 ps-9 pe-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                      />
                    </div>
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder={lang === 'ar' ? 'الدولة / الفرع' : 'Country / Region'}
                      className="w-full h-10 px-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                )}

                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={lang === 'ar' ? 'البريد الإلكتروني' : 'Email Address'}
                    className="w-full h-10 ps-9 pe-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={lang === 'ar' ? 'كلمة المرور (6 أحرف فأكثر)' : 'Password (min 6 chars)'}
                    className="w-full h-10 ps-9 pe-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full h-10 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {signingIn
                    ? t(lang, 'loading')
                    : authMode === 'login'
                      ? lang === 'ar'
                        ? 'تسجيل الدخول بالبريد'
                        : 'Sign In with Email'
                      : lang === 'ar'
                        ? 'إنشاء الحساب الآن'
                        : 'Create Account'}
                </button>
              </form>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>
                {authMode === 'login'
                  ? lang === 'ar'
                    ? 'ليس لديك حساب؟'
                    : 'New to IPSF?'
                  : lang === 'ar'
                    ? 'لديك حساب بالفعل؟'
                    : 'Already registered?'}
              </span>
              <button
                type="button"
                onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
                className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                {authMode === 'login'
                  ? lang === 'ar'
                    ? 'أنشئ حساباً جديداً'
                    : 'Create an account'
                  : lang === 'ar'
                    ? 'سجّل الدخول'
                    : 'Sign in here'}
              </button>
            </div>
          </div>

          {/* Right/End: Editorial Hero Showcase */}
          <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 min-h-[360px]">
            <img
              src="/src/assets/images/ipsf_global_hero_1797196982294.jpg"
              alt={t(lang, 'brandFull')}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent flex items-end p-8">
              <div className="text-white space-y-2 max-w-xl">
                <div className="text-xs text-slate-300">
                  {lang === 'ar'
                    ? 'غرفة العمليات العالمية · جنيف والشرق الأوسط وأوروبا'
                    : 'Global Coordination Command · Geneva, MENA & Europe'}
                </div>
                <h2
                  className="text-2xl md:text-3xl font-bold leading-snug"
                  style={{ textWrap: 'balance' }}
                >
                  {lang === 'ar'
                    ? 'إدارة ذكية للعمل التطوعي العابر للحدود بهيكلية مؤسسية متكاملة'
                    : 'Enterprise Governance for Global Smart Volunteering'}
                </h2>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {t(lang, 'tagline')}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Full-Width 4-Column Structural Strip Below Hero */}
        <section
          id="capabilities"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {[
            {
              icon: Globe2,
              title: lang === 'ar' ? 'هيكل تنظيمي رباعي' : '4-Tier Org Hierarchy',
              desc:
                lang === 'ar'
                  ? 'الإدارة المركزية، الفروع الإقليمية، الدوائر، والأقسام التنفيذية.'
                  : 'Global HQ, regional branches, departments, and operational sections.',
            },
            {
              icon: QrCode,
              title: lang === 'ar' ? 'حضور QR وشهادات PDF' : 'QR Attendance & PDFs',
              desc:
                lang === 'ar'
                  ? 'تسجيل حضور ميداني فوري وإصدار شهادات رقمية برمز تحقق عام.'
                  : 'Instant field check-in badges and verifiable digital credentials.',
            },
            {
              icon: Video,
              title: lang === 'ar' ? 'قاعات Google Meet' : 'Google Meet Spaces',
              desc:
                lang === 'ar'
                  ? 'إنشاء قاعات اجتماعات آمنة بغرف انتظار وصلاحيات دخول مخصصة.'
                  : 'Direct Workspace Meet spaces with waiting rooms and host controls.',
            },
            {
              icon: ShieldCheck,
              title: lang === 'ar' ? 'صلاحيات RBAC وأمان' : 'RBAC & Audit Governance',
              desc:
                lang === 'ar'
                  ? '5 مستويات صلاحيات، مصادقة ثنائية، وسجل تدقيق أمني غير قابل للتعديل.'
                  : '5-tier role enforcement, 2FA controls, and immutable audit logs.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
            >
              <item.icon className="w-5 h-5 text-teal-700 dark:text-teal-400 mb-3" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1.5">
                {item.title}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </section>

        {/* Public Certificate Verification Portal */}
        <PublicVerifyPortal lang={lang} initialVerificationId={initialVerifyId} />
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
        IPSF · International Platform for Smart Volunteering · {new Date().getFullYear()}
      </footer>
    </div>
  );
};
