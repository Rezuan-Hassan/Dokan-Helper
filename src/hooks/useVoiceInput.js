import { useState, useRef, useEffect, useCallback } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function useVoiceInput({
  currentText = '',
  onTextChange,
  speechLang,
  onStopFocus,
} = {}) {
  const { t, lang } = useLanguage();
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');

  const recognitionRef = useRef(null);
  const baseTextRef = useRef('');
  const latestTextRef = useRef(currentText);
  const onTextChangeRef = useRef(onTextChange);
  const onStopFocusRef = useRef(onStopFocus);
  const mountedRef = useRef(true);

  const effectiveLang = speechLang || (lang === 'bn' ? 'bn-BD' : 'en-US');
  const isSupported = Boolean(getSpeechRecognitionCtor());

  useEffect(() => {
    latestTextRef.current = currentText;
  }, [currentText]);

  useEffect(() => {
    onTextChangeRef.current = onTextChange;
  }, [onTextChange]);

  useEffect(() => {
    onStopFocusRef.current = onStopFocus;
  }, [onStopFocus]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onresult = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // ignore cleanup errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  const stopListening = useCallback((e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();

    const rec = recognitionRef.current;
    if (rec) {
      try {
        rec.stop();
      } catch {
        // ignore stop errors
      }
    }
    if (mountedRef.current) {
      setIsListening(false);
    }
    setTimeout(() => {
      onStopFocusRef.current?.();
    }, 30);
  }, []);

  const startListening = useCallback(
    (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();

      if (isListening) {
        stopListening(e);
        return;
      }

      setVoiceError('');

      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setVoiceError(t('voice.insecureContext'));
        return;
      }

      const SpeechRec = getSpeechRecognitionCtor();
      if (!SpeechRec) {
        setVoiceError(t('voice.unsupportedLive'));
        return;
      }

      // Snapshot existing input text so second dictation appends cleanly
      baseTextRef.current = String(latestTextRef.current || '').trim();

      try {
        const rec = new SpeechRec();
        recognitionRef.current = rec;
        rec.lang = effectiveLang;
        rec.interimResults = true;
        rec.continuous = true;
        rec.maxAlternatives = 1;

        rec.onstart = () => {
          if (mountedRef.current) {
            setIsListening(true);
            setVoiceError('');
          }
        };

        rec.onresult = (event) => {
          const finalChunks = [];
          let lastFinalChunk = '';
          let interimChunk = '';

          for (let i = 0; i < event.results.length; i += 1) {
            const res = event.results[i];
            const transcript = String(res?.[0]?.transcript || '').trim();
            if (!transcript) continue;

            if (res.isFinal) {
              // Deduplicate consecutive identical final chunks (Android Chrome quirk)
              if (transcript !== lastFinalChunk) {
                finalChunks.push(transcript);
                lastFinalChunk = transcript;
              }
            } else {
              interimChunk = interimChunk ? `${interimChunk} ${transcript}` : transcript;
            }
          }

          const sessionText = [...finalChunks, interimChunk].filter(Boolean).join(' ').trim();
          const combined = [baseTextRef.current, sessionText].filter(Boolean).join(' ').trim();
          if (mountedRef.current && onTextChangeRef.current) {
            onTextChangeRef.current(combined);
          }
        };

        rec.onerror = (event) => {
          const errCode = event?.error || '';
          let msg = '';
          if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
            msg = t('voice.permissionDenied');
          } else if (errCode === 'no-speech') {
            msg = t('voice.emptyOrQuiet');
          } else if (errCode === 'audio-capture') {
            msg = t('voice.notReadable');
          } else if (errCode === 'aborted') {
            msg = '';
          } else {
            msg = t('voice.genericError');
          }
          if (mountedRef.current) {
            if (msg) setVoiceError(msg);
            setIsListening(false);
          }
          recognitionRef.current = null;
        };

        rec.onend = () => {
          recognitionRef.current = null;
          if (mountedRef.current) {
            setIsListening(false);
          }
          // Strictly focus the input box for editing — NEVER auto-send!
          setTimeout(() => {
            onStopFocusRef.current?.();
          }, 30);
        };

        // Call directly inside the click handler (no getUserMedia lock!)
        rec.start();
      } catch {
        recognitionRef.current = null;
        if (mountedRef.current) {
          setIsListening(false);
          setVoiceError(t('voice.genericError'));
        }
      }
    },
    [isListening, stopListening, effectiveLang, t]
  );

  const toggleListening = useCallback(
    (e) => {
      if (isListening) {
        stopListening(e);
      } else {
        startListening(e);
      }
    },
    [isListening, startListening, stopListening]
  );

  const clearError = useCallback(() => setVoiceError(''), []);

  return {
    isListening,
    isSupported,
    voiceError,
    error: voiceError,
    startListening,
    stopListening,
    toggleListening,
    clearError,
  };
}

export default useVoiceInput;
