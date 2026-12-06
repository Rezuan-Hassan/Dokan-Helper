import React, { useState, useEffect } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export default function FloatingAiHelper({ currentTab, onOpenAssistant }) {
  const { t } = useLanguage();
  const [showBubble, setShowBubble] = useState(false);
  const [dismissedForSession, setDismissedForSession] = useState(false);

  const isHidden = currentTab === 'ai-assistant';

  useEffect(() => {
    if (isHidden || dismissedForSession) {
      setShowBubble(false);
      return;
    }

    let hideTimer;
    // Initial gentle nudge ~5s after page load
    const initialTimer = setTimeout(() => {
      setShowBubble(true);
      hideTimer = setTimeout(() => setShowBubble(false), 5500);
    }, 5000);

    // Periodic gentle nudge every 30 seconds
    const intervalId = setInterval(() => {
      setShowBubble(true);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setShowBubble(false), 5500);
    }, 30000);

    return () => {
      clearTimeout(initialTimer);
      clearTimeout(hideTimer);
      clearInterval(intervalId);
    };
  }, [isHidden, dismissedForSession]);

  if (isHidden) return null;

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2.5 print:hidden">
      {/* Gentle Speech Bubble Nudge */}
      {showBubble && !dismissedForSession && (
        <div className="flex items-center gap-2 bg-white text-slate-800 border border-[#E8EFEC] shadow-lg rounded-2xl px-3.5 py-2.5 text-xs font-semibold animate-fade-in max-w-[260px]">
          <button
            type="button"
            onClick={onOpenAssistant}
            className="text-left hover:text-[#059669] transition leading-snug"
          >
            {t('floatingHelper.nudge')}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowBubble(false);
              setDismissedForSession(true);
            }}
            aria-label={t('floatingHelper.dismiss')}
            className="p-0.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 shrink-0 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Emerald AI Button */}
      <button
        type="button"
        onClick={onOpenAssistant}
        aria-label={t('floatingHelper.ariaLabel')}
        title={t('floatingHelper.nudge')}
        className="group w-12 h-12 rounded-full bg-[#054437] hover:bg-[#10B981] text-white border-2 border-emerald-400/50 shadow-[0_8px_24px_rgba(5,68,55,0.32)] hover:shadow-[0_0_24px_rgba(16,185,129,0.5)] flex items-center justify-center transition-all duration-200 active:scale-95"
      >
        <Sparkles className="w-5 h-5 text-emerald-300 group-hover:text-white transition" />
      </button>
    </div>
  );
}
