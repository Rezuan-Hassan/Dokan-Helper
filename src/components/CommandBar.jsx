import React, { useState, useRef, useEffect } from 'react';
import { Mic, MicOff, Sparkles, Send, Upload, Loader2 } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';

export default function CommandBar({
  onCommandSubmit,
  onTriggerReceiptScan,
  onUploadReceiptImage,
  isProcessing,
}) {
  const { t, lang } = useLanguage();
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [speechLang, setSpeechLang] = useState(lang === 'bn' ? 'bn-BD' : 'en-US');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speechError, setSpeechError] = useState('');

  const recognitionRef = useRef(null);
  const fileInputRef = useRef(null);
  const isListeningRef = useRef(false);
  const inputRef = useRef('');
  const interimRef = useRef('');

  useEffect(() => {
    inputRef.current = input;
  }, [input]);

  useEffect(() => {
    interimRef.current = interimTranscript;
  }, [interimTranscript]);

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechSupported(false);
    }
    return () => {
      isListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const startVoice = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setSpeechError('Speech recognition is not supported in this browser.');
      return;
    }

    setSpeechError('');
    isListeningRef.current = true;
    setIsListening(true);

    const recognition = new SpeechRecognition();
    recognition.lang = speechLang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      let finalTxt = '';
      let interimTxt = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalTxt += res[0].transcript;
        } else {
          interimTxt += res[0].transcript;
        }
      }
      if (finalTxt) {
        const nextVal = (inputRef.current + ' ' + finalTxt).trim();
        setInput(nextVal);
        setInterimTranscript('');
      } else {
        setInterimTranscript(interimTxt);
      }
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed') {
        setSpeechError('Microphone permission denied.');
        isListeningRef.current = false;
        setIsListening(false);
      }
    };

    recognition.onend = () => {
      if (isListeningRef.current) {
        try {
          recognition.start();
        } catch {
          isListeningRef.current = false;
          setIsListening(false);
        }
      } else {
        setIsListening(false);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      isListeningRef.current = false;
      setIsListening(false);
    }
  };

  const stopVoice = () => {
    isListeningRef.current = false;
    setIsListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (interimRef.current) {
      setInput((prev) => (prev + ' ' + interimRef.current).trim());
      setInterimTranscript('');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const combined = (input + ' ' + interimTranscript).trim();
    if (!combined || isProcessing) return;
    if (isListening) stopVoice();
    onCommandSubmit(combined);
    setInput('');
    setInterimTranscript('');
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
          {speechSupported && (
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
          )}

          {isListening && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 animate-pulse">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              {t('commandBar.listening')}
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
          {speechSupported && (
            <button
              type="button"
              onClick={isListening ? stopVoice : startVoice}
              title={isListening ? t('commandBar.micStop') : t('commandBar.micStart')}
              className={`p-3 rounded-xl border transition flex items-center justify-center ${
                isListening
                  ? 'bg-rose-500 hover:bg-rose-600 text-white border-rose-500 shadow-sm'
                  : 'bg-slate-50 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border-[#E2EBE7]'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}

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
            disabled={isProcessing || (!input.trim() && !interimTranscript.trim())}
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

      {speechError && <p className="text-xs text-rose-600">{speechError}</p>}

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
