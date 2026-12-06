import { useState, useRef, useEffect, useCallback } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

const MAX_RECORDING_MS = 25000;

function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read audio recording'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

export function useMobileVoiceCapture({ speechLang = 'bn-BD', onTranscript }) {
  const { t } = useLanguage();
  const [voiceStatus, setVoiceStatus] = useState('idle'); // 'idle' | 'requesting_permission' | 'listening' | 'transcribing' | 'error'
  const [voiceError, setVoiceError] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState('');

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);
  const maxTimerRef = useRef(null);
  const recognitionRef = useRef(null);
  const onTranscriptRef = useRef(onTranscript);

  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  }, [onTranscript]);

  const cleanupAudioGraph = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => {
        try {
          tr.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      cleanupAudioGraph();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [cleanupAudioGraph]);

  const startSpeechRecognitionFallback = useCallback(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceStatus('error');
      setVoiceError(t('voice.unsupported'));
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = speechLang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    let finalBuffer = '';

    recognition.onstart = () => {
      setVoiceStatus('listening');
      setVoiceError('');
    };

    recognition.onresult = (event) => {
      let interimTxt = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalBuffer += ' ' + res[0].transcript;
        } else {
          interimTxt += res[0].transcript;
        }
      }
      setInterimTranscript(interimTxt.trim());
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setVoiceError(t('voice.permissionDenied'));
      } else {
        setVoiceError(t('voice.emptyOrQuiet'));
      }
      setVoiceStatus('error');
      setInterimTranscript('');
    };

    recognition.onend = () => {
      setInterimTranscript('');
      const cleaned = finalBuffer.trim();
      if (cleaned) {
        setVoiceStatus('idle');
        onTranscriptRef.current?.(cleaned);
      } else {
        setVoiceStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setVoiceStatus('error');
      setVoiceError(t('voice.unsupported'));
    }
  }, [speechLang, t]);

  const startCapture = useCallback(async () => {
    setVoiceError('');
    setInterimTranscript('');

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setVoiceStatus('error');
      setVoiceError(t('voice.insecureContext'));
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      startSpeechRecognitionFallback();
      return;
    }

    setVoiceStatus('requesting_permission');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      setVoiceStatus('error');
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setVoiceError(t('voice.permissionDenied'));
      } else if (err?.name === 'NotFoundError') {
        setVoiceError(t('voice.noMicrophone'));
      } else {
        setVoiceError(t('voice.permissionDenied'));
      }
      return;
    }

    // If MediaRecorder is unsupported (older iOS/WebView), release stream then use SpeechRecognition
    if (typeof MediaRecorder === 'undefined') {
      stream.getTracks().forEach((tr) => tr.stop());
      startSpeechRecognitionFallback();
      return;
    }

    streamRef.current = stream;
    chunksRef.current = [];

    // Live AudioContext RMS level meter
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        audioCtxRef.current = ctx;

        const dataArr = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteTimeDomainData(dataArr);
          let sumSq = 0;
          for (let i = 0; i < dataArr.length; i++) {
            const norm = (dataArr[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / dataArr.length);
          setAudioLevel(Math.min(1, rms * 3.5));
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }
    } catch {
      // non-fatal if AudioContext is restricted
    }

    const mimeType = pickSupportedAudioMime();
    const recorder = mimeType
      ? new MediaRecorder(stream, { mimeType })
      : new MediaRecorder(stream);

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunksRef.current.push(e.data);
      }
    };

    recorder.onstop = async () => {
      const recordedMime = recorder.mimeType || mimeType || 'audio/webm';
      const chunks = [...chunksRef.current];
      chunksRef.current = [];
      cleanupAudioGraph();

      const blob = new Blob(chunks, { type: recordedMime });
      if (blob.size < 600) {
        setVoiceStatus('error');
        setVoiceError(t('voice.emptyOrQuiet'));
        return;
      }

      setVoiceStatus('transcribing');
      try {
        const dataUrl = await blobToBase64(blob);
        const res = await fetch('/api/gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'transcribe_audio',
            payload: {
              audio: dataUrl,
              mimeType: recordedMime.split(';')[0] || 'audio/webm',
              lang: speechLang.startsWith('bn') ? 'bn' : 'en',
            },
          }),
        });

        if (res.ok) {
          const json = await res.json();
          const transcript = String(json?.data?.transcript || '').trim();
          if (json?.success && transcript) {
            setVoiceStatus('idle');
            onTranscriptRef.current?.(transcript);
            return;
          }
          if (json?.success && !transcript) {
            setVoiceStatus('error');
            setVoiceError(t('voice.emptyOrQuiet'));
            return;
          }
        }
        setVoiceStatus('error');
        setVoiceError(t('voice.emptyOrQuiet'));
      } catch {
        setVoiceStatus('error');
        setVoiceError(t('voice.emptyOrQuiet'));
      }
    };

    mediaRecorderRef.current = recorder;
    try {
      recorder.start(250);
      setVoiceStatus('listening');
      maxTimerRef.current = setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          mediaRecorderRef.current.stop();
        }
      }, MAX_RECORDING_MS);
    } catch {
      cleanupAudioGraph();
      startSpeechRecognitionFallback();
    }
  }, [cleanupAudioGraph, speechLang, startSpeechRecognitionFallback, t]);

  const stopCapture = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        cleanupAudioGraph();
        setVoiceStatus('idle');
      }
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        setVoiceStatus('idle');
      }
    }
  }, [cleanupAudioGraph]);

  return {
    voiceStatus,
    isListening: voiceStatus === 'listening',
    isRequestingPermission: voiceStatus === 'requesting_permission',
    isTranscribing: voiceStatus === 'transcribing',
    audioLevel,
    interimTranscript,
    voiceError,
    startCapture,
    stopCapture,
  };
}
