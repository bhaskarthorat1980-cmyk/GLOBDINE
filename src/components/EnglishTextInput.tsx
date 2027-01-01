import React from 'react';
import { Languages } from 'lucide-react';
import type { UiLanguage } from '../types/models';
import { hasNonEnglishChars, transliterateToEnglish } from '../utils/englishGuard';
import { t } from '../utils/i18n';

interface EnglishTextInputProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  lang: UiLanguage;
  placeholder?: string;
  required?: boolean;
  type?: 'text' | 'email' | 'tel';
  className?: string;
}

export const EnglishTextInput: React.FC<EnglishTextInputProps> = ({
  label,
  value,
  onChange,
  lang,
  placeholder,
  required,
  type = 'text',
  className = '',
}) => {
  const invalid = hasNonEnglishChars(value);

  return (
    <div className={className}>
      <label className="block text-xs font-medium text-slate-700 mb-1">
        {label}
        {required ? <span className="text-red-600 ml-0.5">*</span> : null}
      </label>
      <input
        type={type}
        required={required}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full px-3 py-2 text-sm rounded-lg border bg-white text-slate-900 focus:outline-none focus:ring-2 transition-colors ${
          invalid
            ? 'border-amber-500 focus:ring-amber-200'
            : 'border-slate-300 focus:border-[#0F766E] focus:ring-teal-100'
        }`}
      />
      {invalid ? (
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
          <span>{t(lang, 'nonEnglishWarning')}</span>
          <button
            type="button"
            onClick={() => onChange(transliterateToEnglish(value))}
            className="inline-flex items-center gap-1 font-medium text-[#0F2744] hover:underline whitespace-nowrap shrink-0"
          >
            <Languages className="w-3.5 h-3.5" />
            {t(lang, 'convertToEnglish')}
          </button>
        </div>
      ) : null}
    </div>
  );
};
