import { useState, useRef, useEffect, useCallback } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

const VOICE_MODE_KEY = 'dokan_voice_mode';
const MAX_RECORD_MS = 15000; // Auto-stop at 15s to keep audio payload tiny

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function isMobileDevice() {
  if (typeof navigator === 'undefined') return false;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  if (uaMobile) return true;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(pointer: coarse)').matches && window.innerWidth < 768;
  }
  return false;
}

function pickBestAudioMimeType() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg',
  ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      // ignore unsupported check errors
    }
  }
  return '';
}

function formatRecordingTimer(sec = 0, isBn = false) {
  const s = Math.max(0, Math.floor(sec));
  const mm = Math.floor(s / 60);
  const ss = String(s % 60).padStart(2, '0');
  const raw = `${mm}:${ss}`;
  return isBn ? raw.replace(/[0-9]/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)] || d) : raw;
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording'));
    reader.readAsDataURL(blob);
  });
}

function getSavedVoiceMode() {
  try {
    return sessionStorage.getItem(VOICE_MODE_KEY) === 'recorder' ? 'recorder' : 'speech';
  } catch {
    return 'speech';
  }
}

/**
 * Unified, mobile-safe voice input hook for Dokan Helper.
 * 1. Primary path: Web Speech API (with continuous=false on mobile + safe resultIndex accumulation).
 * 2. Universal fallback: MediaRecorder -> POST /api/gemini { mode: 'transcribe' } (Gemini 3.5 Flash-Lite audio).
 * Automatically switches session to recorder mode if SpeechRecognition is missing, fails, or returns empty on mobile.
 */
export function useSmartVoice({
  currentText = '',
  onTextChange,
  speechLang,
  onStopFocus,
} = {}) {
  const { lang } = useLanguage();
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [voiceError, setVoiceError] = useState('');
  const [voiceNotice, setVoiceNotice] = useState('');

  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const secIntervalRef = useRef(null);
  const speechStartTimeRef = useRef(0);
  const speechFinalRef = useRef('');
  const speechHadTranscriptRef = useRef(false);
  const speechErroredRef = useRef(false);

  const baseTextRef = useRef('');
  const latestTextRef = useRef(currentText);
  const onTextChangeRef = useRef(onTextChange);
  const onStopFocusRef = useRef(onStopFocus);
  const mountedRef = useRef(true);

  const effectiveLang = speechLang || (lang === 'bn' ? 'bn-BD' : 'en-US');
  const isBn = lang === 'bn';
  const hasSpeechCtor = Boolean(getSpeechRecognitionCtor());
  const hasMediaRecorder =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';
  const isSupported = hasSpeechCtor || hasMediaRecorder;

  useEffect(() => {
    latestTextRef.current = currentText;
  }, [currentText]);

  useEffect(() => {
    onTextChangeRef.current = onTextChange;
  }, [onTextChange]);

  useEffect(() => {
    onStopFocusRef.current = onStopFocus;
  }, [onStopFocus]);

  const releaseMediaStream = useCallback(() => {
    if (recordTimerRef.current) {
      clearTimeout(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (secIntervalRef.current) {
      clearInterval(secIntervalRef.current);
      secIntervalRef.current = null;
    }
    if (mountedRef.current) {
      setRecordingSeconds(0);
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      } catch {
        // ignore track stop errors
      }
      mediaStreamRef.current = null;
    }
  }, []);

  const switchToRecorderMode = useCallback((showHint = true) => {
    try {
      sessionStorage.setItem(VOICE_MODE_KEY, 'recorder');
    } catch {
      // ignore storage errors
    }
    if (showHint && mountedRef.current) {
      setVoiceError('');
      setVoiceNotice(
        isBn
          ? 'স্মার্ট ভয়েস মোড চালু হয়েছে — আবার ট্যাপ করে বলুন'
          : 'Switched to Smart Voice — tap mic again to speak'
      );
      setTimeout(() => {
        if (mountedRef.current) setVoiceNotice('');
      }, 4500);
    }
  }, [isBn]);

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
          // ignore
        }
        recognitionRef.current = null;
      }
      if (mediaRecorderRef.current) {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.ondataavailable = null;
          if (mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        } catch {
          // ignore
        }
        mediaRecorderRef.current = null;
      }
      releaseMediaStream();
    };
  }, [releaseMediaStream]);

  const stopListening = useCallback((e) => {
    e?.preventDefault?.();
    e?.stopPropagation?.();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        releaseMediaStream();
      }
    } else {
      releaseMediaStream();
    }

    if (mountedRef.current) {
      setIsListening(false);
    }
    setTimeout(() => {
      onStopFocusRef.current?.();
    }, 30);
  }, [releaseMediaStream]);

  const startRecorderFallback = useCallback(async () => {
    if (!hasMediaRecorder) {
      setVoiceError(
        isBn
          ? 'এই ব্রাউজারে ভয়েস রেকর্ডিং সাপোর্ট করে না'
          : 'Voice recording is not supported in this browser.'
      );
      return;
    }

    setVoiceError('');
    setVoiceNotice('');
    baseTextRef.current = String(latestTextRef.current || '').trim();
    audioChunksRef.current = [];

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      mediaStreamRef.current = stream;

      const chosenMime = pickBestAudioMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev?.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onerror = () => {
        releaseMediaStream();
        mediaRecorderRef.current = null;
        if (mountedRef.current) {
          setIsListening(false);
          setIsTranscribing(false);
          setVoiceError(
            isBn
              ? 'ভয়েস রেকর্ড করতে সমস্যা হয়েছে, আবার চেষ্টা করুন'
              : 'Could not record audio. Please try again.'
          );
        }
      };

      recorder.onstop = async () => {
        const mime = recorder.mimeType || chosenMime || 'audio/webm';
        const chunks = [...audioChunksRef.current];
        audioChunksRef.current = [];
        mediaRecorderRef.current = null;
        releaseMediaStream();

        if (!mountedRef.current) return;
        setIsListening(false);

        if (chunks.length === 0) {
          return;
        }

        const blob = new Blob(chunks, { type: mime });
        if (blob.size < 200) {
          setVoiceError(
            isBn
              ? 'কিছু শোনা যায়নি — আবার একটু জোরে বলুন'
              : 'Audio was too short or silent. Please speak again.'
          );
          return;
        }

        setIsTranscribing(true);
        try {
          const audioBase64 = await blobToBase64(blob);
          const response = await fetch('/api/gemini', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'transcribe',
              audioBase64,
              mimeType: mime,
              lang: isBn ? 'bn' : 'en',
            }),
          });
          const data = await response.json().catch(() => ({}));
          const transcript = String(data?.transcript || '').trim();

          if (!mountedRef.current) return;
          if (transcript) {
            const combined = [baseTextRef.current, transcript].filter(Boolean).join(' ').trim();
            onTextChangeRef.current?.(combined);
            setVoiceError('');
          } else if (data?.error) {
            setVoiceError(
              isBn
                ? 'কথা বুঝতে পারিনি — আবার চেষ্টা করুন'
                : 'Could not transcribe audio. Please try again.'
            );
          } else {
            setVoiceError(
              isBn
                ? 'কিছু শোনা যায়নি — আবার চেষ্টা করুন'
                : 'No speech detected. Please try again.'
            );
          }
        } catch {
          if (mountedRef.current) {
            setVoiceError(
              isBn
                ? 'ভয়েস বুঝতে ইন্টারনেট সংযোগ প্রয়োজন'
                : 'Internet connection is required to transcribe voice.'
            );
          }
        } finally {
          if (mountedRef.current) {
            setIsTranscribing(false);
            setTimeout(() => {
              onStopFocusRef.current?.();
            }, 30);
          }
        }
      };

      // Collect chunks every 250ms so short 1-2s commands never produce an empty 0-byte blob
      recorder.start(250);
      if (mountedRef.current) {
        setIsListening(true);
        setRecordingSeconds(0);
      }
      secIntervalRef.current = setInterval(() => {
        if (mountedRef.current) {
          setRecordingSeconds((prev) => prev + 1);
        }
      }, 1000);

      // Auto-stop cleanly after 15 seconds max
      recordTimerRef.current = setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          try {
            mediaRecorderRef.current.stop();
          } catch {
            releaseMediaStream();
          }
        }
      }, MAX_RECORD_MS);
    } catch (err) {
      releaseMediaStream();
      mediaRecorderRef.current = null;
      if (!mountedRef.current) return;
      setIsListening(false);
      const errName = err?.name || '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setVoiceError(
          isBn
            ? 'মাইক্রোফোন পারমিশন চালু করুন'
            : 'Please allow microphone permission in browser settings.'
        );
      } else {
        setVoiceError(
          isBn
            ? 'মাইক্রোফোন চালু করা যায়নি — আবার চেষ্টা করুন'
            : 'Could not access microphone. Please try again.'
        );
      }
    }
  }, [hasMediaRecorder, isBn, releaseMediaStream]);

  const startListening = useCallback(
    (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();

      if (isListening || isTranscribing) {
        stopListening(e);
        return;
      }

      setVoiceError('');
      setVoiceNotice('');

      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setVoiceError(
          isBn
            ? 'ভয়েস ব্যবহার করতে নিরাপদ সংযোগ (HTTPS) প্রয়োজন'
            : 'Voice input requires a secure HTTPS connection.'
        );
        return;
      }

      const SpeechRec = getSpeechRecognitionCtor();
      const mobile = isMobileDevice();
      // On mobile, MediaRecorder -> Gemini 3.5 Flash-Lite is PRIMARY (bypasses stalled webkitSpeechRecognition)
      const useRecorder = mobile || !SpeechRec || getSavedVoiceMode() === 'recorder';

      if (useRecorder) {
        startRecorderFallback();
        return;
      }

      // Primary streaming Web Speech API path (Desktop)
      baseTextRef.current = String(latestTextRef.current || '').trim();
      speechFinalRef.current = '';
      speechHadTranscriptRef.current = false;
      speechErroredRef.current = false;
      speechStartTimeRef.current = Date.now();

      try {
        const rec = new SpeechRec();
        recognitionRef.current = rec;
        rec.lang = effectiveLang;
        rec.interimResults = true;
        // Critical mobile fix: continuous=true silently stalls on Android Chrome & iOS Safari
        rec.continuous = !mobile;
        rec.maxAlternatives = 1;

        rec.onstart = () => {
          if (mountedRef.current) {
            setIsListening(true);
            setVoiceError('');
            speechStartTimeRef.current = Date.now();
          }
        };

        rec.onresult = (event) => {
          let interimChunk = '';
          let newFinal = '';

          const startIdx = typeof event.resultIndex === 'number' ? event.resultIndex : 0;
          for (let i = startIdx; i < event.results.length; i += 1) {
            const res = event.results[i];
            const piece = String(res?.[0]?.transcript || '').trim();
            if (!piece) continue;

            if (res.isFinal) {
              // Avoid consecutive duplicate final chunks (Android Chrome quirk)
              if (!speechFinalRef.current.endsWith(piece)) {
                newFinal = newFinal ? `${newFinal} ${piece}` : piece;
              }
            } else {
              interimChunk = interimChunk ? `${interimChunk} ${piece}` : piece;
            }
          }

          if (newFinal) {
            speechFinalRef.current = [speechFinalRef.current, newFinal]
              .filter(Boolean)
              .join(' ')
              .trim();
          }

          const sessionText = [speechFinalRef.current, interimChunk]
            .filter(Boolean)
            .join(' ')
            .trim();
          if (sessionText) {
            speechHadTranscriptRef.current = true;
          }

          const combined = [baseTextRef.current, sessionText].filter(Boolean).join(' ').trim();
          if (mountedRef.current && onTextChangeRef.current) {
            onTextChangeRef.current(combined);
          }
        };

        rec.onerror = (event) => {
          const errCode = event?.error || '';
          speechErroredRef.current = true;

          if (errCode === 'not-allowed') {
            if (mountedRef.current) {
              setVoiceError(
                isBn
                  ? 'মাইক্রোফোন পারমিশন চালু করুন'
                  : 'Please allow microphone permission in browser settings.'
              );
              setIsListening(false);
            }
          } else if (
            errCode === 'service-not-allowed' ||
            errCode === 'language-not-supported' ||
            errCode === 'network' ||
            errCode === 'audio-capture'
          ) {
            // Auto-switch this browser session to universal MediaRecorder -> Gemini audio fallback
            if (hasMediaRecorder) {
              switchToRecorderMode(true);
            } else if (mountedRef.current) {
              setVoiceError(
                isBn
                  ? 'মাইক্রোফোন বা স্পিচ সার্ভিসে সমস্যা হয়েছে'
                  : 'Speech service unavailable on this device.'
              );
            }
            if (mountedRef.current) setIsListening(false);
          } else if (errCode === 'no-speech') {
            if (mountedRef.current) {
              setVoiceError(
                isBn
                  ? 'কিছু শোনা যায়নি — আবার চেষ্টা করুন'
                  : 'No speech detected. Please speak clearly.'
              );
              setIsListening(false);
            }
          } else if (errCode !== 'aborted' && mountedRef.current) {
            setVoiceError(
              isBn
                ? 'ভয়েস ইনপুটে সমস্যা হয়েছে, আবার চেষ্টা করুন'
                : 'Voice input failed. Please try again.'
            );
            setIsListening(false);
          }

          recognitionRef.current = null;
        };

        rec.onend = () => {
          const elapsed = Date.now() - speechStartTimeRef.current;
          const hadAnyText = speechHadTranscriptRef.current;
          const hadError = speechErroredRef.current;
          recognitionRef.current = null;

          if (mountedRef.current) {
            setIsListening(false);
          }

          // Commit final text cleanly without losing anything
          if (speechFinalRef.current && mountedRef.current && onTextChangeRef.current) {
            const committed = [baseTextRef.current, speechFinalRef.current]
              .filter(Boolean)
              .join(' ')
              .trim();
            onTextChangeRef.current(committed);
          }

          // Auto-switch to MediaRecorder fallback if mobile Web Speech ended silently with empty transcript after >1.5s
          if (mobile && !hadAnyText && !hadError && elapsed > 1500 && hasMediaRecorder) {
            switchToRecorderMode(true);
          }

          setTimeout(() => {
            onStopFocusRef.current?.();
          }, 30);
        };

        // Call synchronously inside user click gesture
        rec.start();
      } catch {
        recognitionRef.current = null;
        if (hasMediaRecorder) {
          switchToRecorderMode(true);
        } else if (mountedRef.current) {
          setIsListening(false);
          setVoiceError(
            isBn
              ? 'ভয়েস চালু করা যায়নি'
              : 'Could not start voice input.'
          );
        }
      }
    },
    [isListening, isTranscribing, stopListening, startRecorderFallback, effectiveLang, hasMediaRecorder, isBn, switchToRecorderMode]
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

  const clearError = useCallback(() => {
    setVoiceError('');
    setVoiceNotice('');
  }, []);

  const recordingLabel = isListening
    ? `${formatRecordingTimer(recordingSeconds, isBn)} — ${isBn ? 'থামাতে ট্যাপ করুন' : 'Tap to stop'}`
    : '';

  return {
    isListening,
    isTranscribing,
    recordingSeconds,
    recordingLabel,
    isSupported,
    voiceError,
    voiceNotice,
    error: voiceError,
    startListening,
    stopListening,
    toggleListening,
    clearError,
  };
}

export default useSmartVoice;
