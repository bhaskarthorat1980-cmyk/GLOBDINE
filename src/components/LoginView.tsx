import React from 'react';
import { Building2, FileSpreadsheet, ShieldCheck, Smartphone } from 'lucide-react';
import type { UiLanguage } from '../types/models';
import { LANGUAGE_LABELS, t } from '../utils/i18n';

interface LoginViewProps {
  lang: UiLanguage;
  onChangeLang: (lang: UiLanguage) => void;
  onSignIn: () => void;
  loading: boolean;
  error: string;
}

export const LoginView: React.FC<LoginViewProps> = ({
  lang,
  onChangeLang,
  onSignIn,
  loading,
  error,
}) => {
  return (
    <div className="min-h-screen bg-[#F6F8FA] flex flex-col">
      <header className="w-full px-6 lg:px-10 py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-8">
        <div className="text-lg font-bold tracking-tight text-[#0F2744] whitespace-nowrap shrink-0">
          {t(lang, 'appName')}
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          {(['en', 'mr', 'hi'] as UiLanguage[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => onChangeLang(code)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                lang === code
                  ? 'bg-white text-[#0F2744] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {LANGUAGE_LABELS[code]}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-12 bg-white">
          <div className="max-w-lg w-full mx-auto lg:mx-0">
            <p className="text-xs font-semibold text-[#0F766E] mb-3 tracking-wide">
              {t(lang, 'appSubtitle')}
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold text-[#0F2744] leading-tight tracking-tight [text-wrap:balance] mb-4">
              {t(lang, 'welcomeHeadline')}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-8">
              {t(lang, 'welcomeBody')}
            </p>

            {error ? (
              <div className="mb-4 px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg">
                {error}
              </div>
            ) : null}

            <button
              type="button"
              onClick={onSignIn}
              disabled={loading}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-semibold bg-[#0F2744] text-white rounded-lg hover:bg-[#183A63] disabled:opacity-60 transition-colors"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#ffffff"
                  d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.27-.96 2.34-2.04 3.06v2.54h3.3c1.93-1.78 3.05-4.4 3.05-7.53 0-.27-.02-.54-.04-.8z"
                />
                <path
                  fill="#ffffff"
                  fillOpacity="0.85"
                  d="M12.17 22c2.76 0 5.08-.92 6.77-2.47l-3.3-2.54c-.92.62-2.09.98-3.47.98-2.67 0-4.93-1.8-5.74-4.22H3.02v2.62C4.7 19.72 8.16 22 12.17 22z"
                />
                <path
                  fill="#ffffff"
                  fillOpacity="0.7"
                  d="M6.43 13.75a5.9 5.9 0 0 1 0-3.5V7.63H3.02a9.99 9.99 0 0 0 0 8.74l3.41-2.62z"
                />
                <path
                  fill="#ffffff"
                  fillOpacity="0.9"
                  d="M12.17 6.03c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.24 2.98 14.92 2 12.17 2 8.16 2 4.7 4.28 3.02 7.63l3.41 2.62c.81-2.42 3.07-4.22 5.74-4.22z"
                />
              </svg>
              {loading ? 'Signing in...' : t(lang, 'signInGoogle')}
            </button>

            <p className="mt-4 text-xs text-slate-500">
              {t(lang, 'englishOnlyNotice')}
            </p>

            <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="flex items-start gap-3">
                <Building2 className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">Multi-Society & Branches</div>
                  <div className="text-xs text-slate-500 mt-0.5">Central admin with dedicated branch payroll portals.</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <FileSpreadsheet className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">Editable Recovery Sheets</div>
                  <div className="text-xs text-slate-500 mt-0.5">Generate, adjust deductions, print, and settle by posting date.</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">Posting-Date Interest Engine</div>
                  <div className="text-xs text-slate-500 mt-0.5">Date-exact interest accrual calculated up to remittance date.</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Smartphone className="w-4 h-4 text-[#0F766E] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">Member App Portal</div>
                  <div className="text-xs text-slate-500 mt-0.5">Instant passbook, deposits, loans, and Customer ID access.</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 relative min-h-[280px] lg:min-h-full bg-[#0F2744] overflow-hidden">
          <img
            src="/src/assets/images/society_login_banner_1798736613772.jpg"
            alt="Modern cooperative credit society headquarters atrium"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A192F]/85 via-[#0A192F]/30 to-transparent" />
          <div className="absolute bottom-8 left-8 right-8 text-white">
            <p className="text-xs font-medium text-teal-200 mb-1">
              Employee Cooperative Platform
            </p>
            <p className="text-lg font-semibold leading-snug max-w-md">
              Built for salaried employee credit societies with branch-wise payroll deductions and transparent passbook ledgers.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
