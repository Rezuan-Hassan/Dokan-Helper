import React, { useState, useRef, useEffect } from 'react';
import { Mic, MicOff, Sparkles, Send, Upload, Loader2 } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { useVoiceInput } from '../hooks/useVoiceInput';

const COMMAND_DRAFT_KEY = 'dokan_draft_command';

export default function CommandBar({
  onCommandSubmit,
  onTriggerReceiptScan,
  onUploadReceiptImage,
  isProcessing,
}) {
  const { t, lang } = useLanguage();
  const [input, setInput] = useState(() => {
    try {
      return sessionStorage.getItem(COMMAND_DRAFT_KEY) || '';
    } catch {
      return '';
    }
  });
  const [speechLang, setSpeechLang] = useState(lang === 'bn' ? 'bn-BD' : 'en-US');
  const fileInputRef = useRef(null);

  useEffect(() => {
    try {
      if (input) {
        sessionStorage.setItem(COMMAND_DRAFT_KEY, input);
      } else {
        sessionStorage.removeItem(COMMAND_DRAFT_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [input]);

  const {
    isListening,
    isRequestingPermission,
    isTranscribing,
    audioLevel,
    interimTranscript,
    voiceError,
    startListening,
    stopListening,
  } = useVoiceInput({
    speechLang,
    onTranscript: (transcript) => {
      if (!transcript) return;
      setInput('');
      try {
        sessionStorage.removeItem(COMMAND_DRAFT_KEY);
      } catch {}
      onCommandSubmit(transcript);
    },
  });

  const handleSubmit = (e) => {
    e.preventDefault();
    const combined = (input + ' ' + interimTranscript).trim();
    if (!combined || isProcessing || isTranscribing) return;
    if (isListening) stopCapture();
    onCommandSubmit(combined);
    setInput('');
    try {
      sessionStorage.removeItem(COMMAND_DRAFT_KEY);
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

  const barMultipliers = [0.45, 0.85, 1.0, 0.7, 0.5];

  return (
    <div className="bg-white rounded-2xl border border-[#E8EFEC] p-4 sm:p-5 shadow-glass space-y-3">
      {/* Top Label & Voice Language Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
            <span>{t('commandBar.badge')}</span>
          </div>
          <span className="text-xs text-slate-400 hidden sm:inline">
            {t('commandBar.subtitle')}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center bg-slate-100 rounded-lg p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setSpeechLang('bn-BD')}
              className={`px-2 py-0.5 rounded-md transition ${
                speechLang === 'bn-BD' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              onClick={() => setSpeechLang('en-US')}
              className={`px-2 py-0.5 rounded-md transition ${
                speechLang === 'en-US' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-500'
              }`}
            >
              EN
            </button>
          </div>

          {isRequestingPermission && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{t('voice.requestingPermission')}</span>
            </span>
          )}

          {isListening && (
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-600">
              <div className="flex items-end gap-0.5 h-3">
                {barMultipliers.map((mult, idx) => (
                  <span
                    key={idx}
                    className="w-1 bg-rose-500 rounded-full transition-all duration-75"
                    style={{
                      height: `${Math.max(25, Math.min(100, Math.round((0.25 + audioLevel * mult) * 100)))}%`,
                    }}
                  />
                ))}
              </div>
              <span>{t('voice.listening')}</span>
            </div>
          )}

          {isTranscribing && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{t('voice.transcribing')}</span>
            </span>
          )}
        </div>
      </div>

      {/* Input Form */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <input
            type="text"
            value={isListening && interimTranscript ? `${input} ${interimTranscript}`.trim() : input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              isListening
                ? t('commandBar.placeholderListening')
                : t('commandBar.placeholder')
            }
            className="w-full px-4 py-3 rounded-xl border border-[#E2EBE7] bg-[#F8FAF9] focus:bg-white focus:border-[#10B981] focus:ring-2 focus:ring-emerald-500/15 focus:outline-none text-sm text-slate-800 placeholder:text-slate-400 transition"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isRequestingPermission || isTranscribing}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (isListening) {
                stopListening(e);
              } else {
                startListening(e);
              }
            }}
            title={isListening ? t('voice.tapToStop') : t('commandBar.micStart')}
            className={`px-3 py-3 rounded-xl border transition flex items-center justify-center gap-1.5 text-xs font-bold ${
              isListening
                ? 'bg-rose-500 hover:bg-rose-600 text-white border-rose-500 shadow-sm'
                : 'bg-slate-50 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border-[#E2EBE7]'
            }`}
          >
            {isRequestingPermission || isTranscribing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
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
            disabled={isProcessing || isTranscribing || (!input.trim() && !interimTranscript.trim())}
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

      {voiceError && (
        <div className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
          {voiceError}
        </div>
      )}

      {/* Quick Action Presets */}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {presets.map((p, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => setInput(p.text)}
            className="text-xs font-medium bg-[#F4F7F6] hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-[#E2EBE7] hover:border-emerald-200 px-3 py-1 rounded-full transition"
          >
            + {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}
