import { useState, useRef, useEffect, useCallback } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

const MAX_RECORD_MS = 25000;

function pickSupportedMimeType() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  for (const type of PREFERRED_MIME_TYPES) {
    try {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    } catch {
      // ignore unsupported type check errors
    }
  }
  return '';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const clean = result.replace(/^data:[^;]+(?:;[^;]+)*;base64,/, '');
      resolve(clean);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio'));
    reader.readAsDataURL(blob);
  });
}

function getSpeechRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function useVoiceInput({ speechLang = 'bn-BD', onTranscript } = {}) {
  const { t } = useLanguage();
  const [status, setStatus] = useState('idle'); // 'idle' | 'requesting' | 'recording' | 'transcribing'
  const [audioLevel, setAudioLevel] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');

  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);
  const maxTimerRef = useRef(null);
  const recognitionRef = useRef(null);
  const onTranscriptRef = useRef(onTranscript);
  const mountedRef = useRef(true);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const stopMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        if (audioCtxRef.current.state !== 'closed') {
          audioCtxRef.current.close().catch(() => {});
        }
      } catch {
        // ignore close errors
      }
      audioCtxRef.current = null;
    }
    if (mountedRef.current) {
      setAudioLevel(0);
    }
  }, []);

  const stopStream = useCallback(() => {
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore track stop errors
          }
        });
      } catch {
        // ignore stream stop errors
      }
      streamRef.current = null;
    }
    stopMeter();
  }, [stopMeter]);

  const stopSpeechFallback = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.onstop = null;
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopStream();
      stopSpeechFallback();
    };
  }, [stopStream, stopSpeechFallback]);

  const startLevelMeter = useCallback((stream) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!mountedRef.current || !audioCtxRef.current) return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const norm = (data[i] - 128) / 128;
          sum += norm * norm;
        }
        const rms = Math.sqrt(sum / data.length);
        const level = Math.min(100, Math.round(rms * 280));
        setAudioLevel(level);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // Non-fatal: meter is visual only
    }
  }, []);

  const runSpeechRecognitionFallback = useCallback(() => {
    // Ensure MediaStream is completely released before starting Web Speech API
    stopStream();
    const SpeechRec = getSpeechRecognitionCtor();
    if (!SpeechRec) {
      return Promise.resolve(false);
    }

    return new Promise((resolve) => {
      try {
        const rec = new SpeechRec();
        recognitionRef.current = rec;
        rec.lang = speechLang || 'bn-BD';
        rec.interimResults = true;
        rec.maxAlternatives = 1;
        let finalText = '';

        rec.onresult = (event) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const text = event.results[i][0]?.transcript || '';
            if (event.results[i].isFinal) {
              finalText += (finalText ? ' ' : '') + text;
            } else {
              interim += text;
            }
          }
          if (mountedRef.current) {
            setInterimTranscript(interim.trim());
          }
        };

        rec.onerror = () => {
          recognitionRef.current = null;
          if (mountedRef.current) setInterimTranscript('');
          resolve(false);
        };

        rec.onend = () => {
          recognitionRef.current = null;
          if (mountedRef.current) setInterimTranscript('');
          const clean = finalText.trim();
          if (clean) {
            onTranscriptRef.current?.(clean);
            resolve(true);
          } else {
            resolve(false);
          }
        };

        rec.start();
      } catch {
        recognitionRef.current = null;
        resolve(false);
      }
    });
  }, [speechLang, stopStream]);

  const transcribeRecordedBlob = useCallback(
    async (blob, rawMimeType) => {
      const cleanMime = String(rawMimeType || blob.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
      const cleanBase64 = await blobToBase64(blob);
      const langHint = String(speechLang || 'bn').toLowerCase().startsWith('en') ? 'en' : 'bn';

      const response = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'transcribe_audio',
          payload: {
            audioBase64: cleanBase64,
            audio: cleanBase64,
            mimeType: cleanMime,
            lang: langHint,
          },
        }),
      });

      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok || !data?.success) {
        const err = new Error(data?.error || `HTTP ${response.status}`);
        err.canFallback = true;
        throw err;
      }

      const transcript = String(data.transcript ?? data.data?.transcript ?? '').trim();
      return transcript;
    },
    [speechLang]
  );

  const stopListening = useCallback(
    (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();

      if (recognitionRef.current) {
        stopSpeechFallback();
        if (mountedRef.current) setStatus('idle');
        return;
      }

      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          stopStream();
          if (mountedRef.current) setStatus('idle');
        }
      } else {
        stopStream();
        if (mountedRef.current) setStatus('idle');
      }
    },
    [stopSpeechFallback, stopStream]
  );

  const startListening = useCallback(
    async (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();

      if (status === 'requesting' || status === 'transcribing') return;
      if (status === 'recording') {
        stopListening();
        return;
      }

      setVoiceError('');
      setInterimTranscript('');

      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setVoiceError(t('voice.insecureContext'));
        return;
      }

      if (!navigator?.mediaDevices?.getUserMedia) {
        const SpeechRec = getSpeechRecognitionCtor();
        if (SpeechRec) {
          setStatus('recording');
          const ok = await runSpeechRecognitionFallback();
          if (mountedRef.current) {
            setStatus('idle');
            if (!ok) setVoiceError(t('voice.emptyOrQuiet'));
          }
          return;
        }
        setVoiceError(t('voice.unsupported'));
        return;
      }

      setStatus('requesting');

      let stream;
      try {
        // Must be the first async call directly inside the user click/tap gesture
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (err) {
        const name = err?.name || '';
        let msg = t('voice.genericError');
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          msg = t('voice.permissionDenied');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          msg = t('voice.noMicrophone');
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          msg = t('voice.notReadable');
        }
        stopStream();
        if (mountedRef.current) {
          setStatus('idle');
          setVoiceError(msg);
        }
        return;
      }

      streamRef.current = stream;

      if (typeof MediaRecorder === 'undefined') {
        setStatus('recording');
        const ok = await runSpeechRecognitionFallback();
        if (mountedRef.current) {
          setStatus('idle');
          if (!ok) setVoiceError(t('voice.unsupported'));
        }
        return;
      }

      try {
        const preferredMime = pickSupportedMimeType();
        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);

        recorderRef.current = recorder;
        chunksRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          const recordedMime = recorder.mimeType || preferredMime || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: recordedMime });
          chunksRef.current = [];
          recorderRef.current = null;
          stopStream();

          if (!blob || blob.size === 0) {
            if (mountedRef.current) {
              setStatus('idle');
              setVoiceError(t('voice.emptyOrQuiet'));
            }
            return;
          }

          if (mountedRef.current) {
            setStatus('transcribing');
          }

          try {
            const transcript = await transcribeRecordedBlob(blob, recordedMime);
            if (!mountedRef.current) return;
            if (transcript) {
              setVoiceError('');
              onTranscriptRef.current?.(transcript);
            } else {
              setVoiceError(t('voice.emptyOrQuiet'));
            }
          } catch (err) {
            if (!mountedRef.current) return;
            if (err?.canFallback) {
              const ok = await runSpeechRecognitionFallback();
              if (!mountedRef.current) return;
              if (!ok) {
                setVoiceError(err?.message || t('voice.emptyOrQuiet'));
              }
            } else {
              setVoiceError(err?.message || t('voice.genericError'));
            }
          } finally {
            if (mountedRef.current) {
              setStatus('idle');
            }
          }
        };

        recorder.start(250);
        if (mountedRef.current) {
          setStatus('recording');
        }
        startLevelMeter(stream);

        maxTimerRef.current = setTimeout(() => {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            try {
              recorderRef.current.stop();
            } catch {
              stopStream();
              if (mountedRef.current) setStatus('idle');
            }
          }
        }, MAX_RECORD_MS);
      } catch {
        stopStream();
        if (mountedRef.current) {
          setStatus('idle');
          setVoiceError(t('voice.genericError'));
        }
      }
    },
    [
      status,
      stopListening,
      stopStream,
      t,
      runSpeechRecognitionFallback,
      startLevelMeter,
      transcribeRecordedBlob,
    ]
  );

  const clearError = useCallback(() => setVoiceError(''), []);

  return {
    status,
    isListening: status === 'recording',
    isRequestingPermission: status === 'requesting',
    isTranscribing: status === 'transcribing',
    audioLevel,
    interimTranscript,
    voiceError,
    startListening,
    stopListening,
    startCapture: startListening,
    stopCapture: stopListening,
    clearError,
  };
}

export default useVoiceInput;
