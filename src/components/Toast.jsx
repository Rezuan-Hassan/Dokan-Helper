import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export default function Toast({ toast, onClose }) {
  if (!toast) return null;

  const styles = {
    success: 'bg-[#054437] text-white border-emerald-400/40',
    error: 'bg-rose-600 text-white border-rose-400/50',
    info: 'bg-[#065F46] text-white border-emerald-300/40',
  };

  const icons = {
    success: <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />,
    error: <AlertCircle className="w-4 h-4 text-rose-100 shrink-0" />,
    info: <Info className="w-4 h-4 text-emerald-200 shrink-0" />,
  };

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 animate-toast-slide-down max-w-[92vw] sm:max-w-md print:hidden">
      <div
        className={`flex items-center gap-2.5 px-4 py-2.5 rounded-full border shadow-xl backdrop-blur-md text-xs sm:text-sm font-semibold ${
          styles[toast.type] || styles.success
        }`}
      >
        {icons[toast.type] || icons.success}
        <span className="truncate">{toast.message}</span>
        {toast.actionLabel && toast.onAction && (
          <button
            type="button"
            onClick={() => {
              toast.onAction();
              onClose();
            }}
            className="ml-1 px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold whitespace-nowrap transition"
          >
            {toast.actionLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          aria-label="Dismiss notification"
          className="p-0.5 rounded-full hover:bg-white/15 transition text-white/80 hover:text-white shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
