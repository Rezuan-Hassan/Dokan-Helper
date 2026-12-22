import React from 'react';
import { MessageCircle } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export default function FloatingAiHelper({ currentTab, isModalOpen = false, onOpenAssistant }) {
  const { t, lang } = useLanguage();

  // Always hide on Shop Helper page itself or while any modal is open (zero overlap)
  if (currentTab === 'ai-assistant' || isModalOpen) return null;

  const shortLabel = lang === 'bn' ? 'সাহায্য?' : 'Ask Helper';

  return (
    <div className="fixed bottom-5 right-4 sm:bottom-5 sm:right-5 z-40 print:hidden">
      <button
        type="button"
        onClick={onOpenAssistant}
        aria-label={t('floatingHelper.ariaLabel')}
        title={shortLabel}
        className="group h-12 min-w-12 px-0 sm:px-4 rounded-full bg-[#054437] hover:bg-[#10B981] text-white border border-emerald-400/40 shadow-[0_8px_22px_rgba(5,68,55,0.28)] hover:shadow-md flex items-center justify-center gap-2 transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.97]"
      >
        <MessageCircle className="w-5 h-5 text-emerald-300 group-hover:text-white transition-colors shrink-0" />
        <span className="hidden sm:inline text-xs font-bold tracking-tight whitespace-nowrap">
          {shortLabel}
        </span>
      </button>
    </div>
  );
}
