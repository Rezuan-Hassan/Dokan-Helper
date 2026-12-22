import React, { useState, useRef, useEffect } from 'react';
import { Mic, MicOff, Sparkles, Send, Upload, Loader2 } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useSmartVoice } from '../hooks/useSmartVoice';

export default function CommandBar({
  onCommandSubmit,
  onTriggerReceiptScan,
  onUploadReceiptImage,
  isProcessing,
  isDemoMode = false,
  userId = null,
}) {
  const { t, lang } = useLanguage();
  const draftKey = userId ? `dokan_draft_command_${userId}` : 'dokan_draft_command_demo';
  const [input, setInput] = useState(() => {
    try {
      return sessionStorage.getItem(draftKey) || '';
    } catch {
      return '';
    }
  });
  const [speechLang, setSpeechLang] = useState(lang === 'bn' ? 'bn-BD' : 'en-US');
  const fileInputRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    try {
      setInput(sessionStorage.getItem(draftKey) || '');
    } catch {
      setInput('');
    }
  }, [draftKey]);

  useEffect(() => {
    setSpeechLang(lang === 'bn' ? 'bn-BD' : 'en-US');
  }, [lang]);

  useEffect(() => {
    try {
      if (input) {
        sessionStorage.setItem(draftKey, input);
      } else {
        sessionStorage.removeItem(draftKey);
      }
    } catch {
      // ignore storage errors
    }
  }, [input, draftKey]);

  // Auto-resize textarea cleanly up to ~4 rows
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [input]);

  const {
    isListening,
    isTranscribing,
    recordingLabel,
    voiceError,
    voiceNotice,
    toggleListening,
    stopListening,
  } = useSmartVoice({
    currentText: input,
    onTextChange: setInput,
    speechLang,
    onStopFocus: () => inputRef.current?.focus(),
  });

  const handleSubmit = (e) => {
    e?.preventDefault?.();
    const clean = input.trim();
    if (!clean || isProcessing) return;
    if (isListening) stopListening();
    onCommandSubmit(clean);
    setInput('');
    try {
      sessionStorage.removeItem(draftKey);
    } catch {}
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (onUploadReceiptImage) onUploadReceiptImage(reader.result, file.type);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const presets = [
    { label: t('commandBar.preset1Label'), text: t('commandBar.preset1Text') },
    { label: t('commandBar.preset2Label'), text: t('commandBar.preset2Text') },
    { label: t('commandBar.preset3Label'), text: t('commandBar.preset3Text') },
    { label: t('commandBar.preset4Label'), text: t('commandBar.preset4Text') },
  ];

  return (
    <div className="bg-white rounded-2xl border border-[#E8EFEC] p-4 sm:p-5 shadow-glass space-y-3 animate-fade-in-up">
      {/* Listening / Transcribing indicator */}
      {(isListening || isTranscribing) && (
        <div className="flex items-center">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-[#054437]">
            {isTranscribing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#10B981]" />
                <span>{lang === 'bn' ? 'লেখা হচ্ছে...' : 'Transcribing...'}</span>
              </>
            ) : (
              <>
                <span className="w-2 h-2 rounded-full bg-[#10B981] animate-pulse" />
                <span>{recordingLabel || (lang === 'bn' ? 'শুনছি... থামাতে ট্যাপ করুন' : 'Listening... tap to stop')}</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* Input Form */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
        <div className="relative flex-1">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder={
              isListening
                ? t('commandBar.placeholderListening')
                : t('commandBar.placeholder')
            }
            className="w-full px-4 py-3 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:ring-2 focus:ring-emerald-500/15 focus:outline-none text-sm text-slate-800 placeholder:text-slate-400 transition resize-none leading-snug"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isTranscribing}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleListening(e);
            }}
            title={isListening ? t('voice.tapToStop') : t('commandBar.micStart')}
            className={`px-3 py-3 rounded-xl border transition flex items-center justify-center gap-1.5 text-xs font-bold disabled:opacity-60 ${
              isListening
                ? 'bg-[#10B981] hover:bg-[#059669] text-white border-[#10B981] shadow-sm animate-pulse'
                : 'bg-slate-50 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border-[#E2EBE7]'
            }`}
          >
            {isTranscribing ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#10B981]" />
            ) : isListening ? (
              <>
                <MicOff className="w-4 h-4" />
                <span className="sm:hidden md:inline">{t('voice.tapToStop')}</span>
              </>
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onTriggerReceiptScan && onTriggerReceiptScan('auto')}
            title={t('commandBar.scanPhoto')}
            className="p-3 rounded-xl bg-slate-50 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-[#E2EBE7] transition flex items-center justify-center"
          >
            <Upload className="w-4 h-4" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="submit"
            disabled={isProcessing || !input.trim()}
            className="px-4 py-3 rounded-xl bg-[#10B981] hover:bg-[#16B381] disabled:opacity-50 text-white font-bold text-xs sm:text-sm shadow-xs transition flex items-center gap-2"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('commandBar.processing')}</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>{t('commandBar.recordBtn')}</span>
              </>
            )}
          </button>
        </div>
      </form>

      {voiceNotice && (
        <div className="text-xs font-semibold text-[#054437] bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-xl">
          {voiceNotice}
        </div>
      )}

      {voiceError && (
        <div className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
          {voiceError}
        </div>
      )}

      {/* Quick Action Presets + 1-Click Demo Test Chips */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {isDemoMode && (
          <>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => onCommandSubmit('২ কেজি মিনিকেট চাল বিক্রি ৩০০ টাকা')}
              className="text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-[#054437] border border-emerald-200 px-3 py-1 rounded-full transition disabled:opacity-50"
            >
              {lang === 'bn'
                ? '✨ চেষ্টা করুন: ২ কেজি মিনিকেট চাল বিক্রি ৩০০ টাকা'
                : '✨ Try: ২ কেজি মিনিকেট চাল বিক্রি ৩০০ টাকা'}
            </button>
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => onCommandSubmit('রহিম মিয়া ৫০০ টাকা বাকি নিলো')}
              className="text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-3 py-1 rounded-full transition disabled:opacity-50"
            >
              {lang === 'bn'
                ? '✨ চেষ্টা করুন: রহিম মিয়া ৫০০ টাকা বাকি নিলো'
                : '✨ Try: রহিম মিয়া ৫০০ টাকা বাকি নিলো'}
            </button>
          </>
        )}
        <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:flex-wrap sm:w-auto">
          {presets.map((p, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setInput(p.text)}
              className="text-xs font-semibold bg-[#F4F7F6] hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 border border-[#E2EBE7] hover:border-emerald-200 px-3.5 py-2 rounded-full min-h-[44px] sm:min-h-[36px] flex items-center justify-center whitespace-nowrap transition-all duration-150 active:scale-[0.97]"
            >
              + {p.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
