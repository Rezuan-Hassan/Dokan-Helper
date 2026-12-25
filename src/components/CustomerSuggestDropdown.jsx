import React from 'react';
import { User, Phone } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useLocalize } from '../context/DynamicTranslationContext';

export default function CustomerSuggestDropdown({
  isOpen,
  matches = [],
  activeIndex = -1,
  onSelect,
}) {
  const { t } = useLanguage();
  const { td, fp, fc } = useLocalize();

  if (!isOpen || !Array.isArray(matches) || matches.length === 0) {
    return null;
  }

  return (
    <div
      role="listbox"
      className="absolute left-0 right-0 top-full mt-1 bg-white border border-emerald-100 rounded-xl shadow-lg z-30 overflow-hidden divide-y divide-slate-100"
    >
      {matches.map((cust, idx) => {
        const isActive = idx === activeIndex;
        return (
          <button
            key={cust.id || `${cust.name}-${idx}`}
            type="button"
            role="option"
            aria-selected={isActive}
            onMouseDown={(e) => {
              // Prevent input onBlur from firing before selection completes
              e.preventDefault();
              onSelect?.(cust);
            }}
            className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition ${
              isActive ? 'bg-emerald-50' : 'hover:bg-[#F4F7F6]'
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-800 truncate flex items-center gap-1.5">
                <User className="w-3 h-3 text-[#10B981] shrink-0" />
                <span className="truncate">{td(cust.name)}</span>
              </div>
              {cust.address && (
                <div className="text-[10px] text-slate-500 truncate mt-0.5 pl-4">
                  {td(cust.address)}
                </div>
              )}
              {cust.phone && (
                <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                  <Phone className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                  <span>{fp(cust.phone)}</span>
                </div>
              )}
            </div>

            {cust.previousDue > 0 && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                {t('sell.previousDue')}: {fc(cust.previousDue)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
