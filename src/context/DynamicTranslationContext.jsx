import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
} from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  toLocalizedDigits,
  formatNumber,
  formatCurrency,
  formatQuantity,
  formatPhoneDisplay,
  formatDateDisplay,
  localizeUnit,
  localizeCategory,
  localizePaymentMethod,
  localizeStatus,
  resolveWithDictionary,
  localizeDynamicText,
} from '../utils/localize';

const CACHE_STORAGE_KEY = 'dokan_dynamic_i18n_v1';

function loadCache() {
  try {
    const raw = localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCache(cacheObj) {
  try {
    localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cacheObj));
  } catch {
    // ignore quota errors
  }
}

const DynamicTranslationContext = createContext(null);

export function DynamicTranslationProvider({ children }) {
  const { lang } = useLanguage();
  const [cache, setCache] = useState(() => loadCache());
  const cacheRef = useRef(cache);
  const pendingSetRef = useRef(new Set());
  const inFlightSetRef = useRef(new Set());
  const timerRef = useRef(null);

  useEffect(() => {
    cacheRef.current = cache;
  }, [cache]);

  const flushBatch = useCallback(async (targetLang) => {
    const batch = Array.from(pendingSetRef.current).slice(0, 40);
    if (batch.length === 0) return;

    for (const item of batch) {
      pendingSetRef.current.delete(item);
      inFlightSetRef.current.add(`${targetLang}:${item}`);
    }

    try {
      const res = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'translate_batch',
          payload: { texts: batch, targetLang },
        }),
      });

      if (!res.ok) return;
      const data = await res.json();
      const map = data?.translations;
      if (data?.success && map && typeof map === 'object') {
        setCache((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const orig of batch) {
            const translated = map[orig];
            if (translated && typeof translated === 'string' && translated.trim()) {
              const key = `${targetLang}:${orig}`;
              if (next[key] !== translated.trim()) {
                next[key] = translated.trim();
                changed = true;
              }
            }
          }
          if (changed) {
            saveCache(next);
            return next;
          }
          return prev;
        });
      }
    } catch {
      // Silent fail: Layer 3 fallback stays active
    } finally {
      for (const item of batch) {
        inFlightSetRef.current.delete(`${targetLang}:${item}`);
      }
      if (pendingSetRef.current.size > 0) {
        timerRef.current = setTimeout(() => flushBatch(targetLang), 250);
      }
    }
  }, []);

  const registerTexts = useCallback(
    (texts = []) => {
      if (!Array.isArray(texts) || texts.length === 0) return;
      let added = false;
      for (const rawItem of texts) {
        const clean = String(rawItem || '').trim();
        if (!clean) continue;
        const key = `${lang}:${clean}`;
        if (cacheRef.current[key]) continue;
        if (inFlightSetRef.current.has(key)) continue;
        if (pendingSetRef.current.has(clean)) continue;
        const dict = resolveWithDictionary(clean, lang);
        if (dict.exact) continue;
        pendingSetRef.current.add(clean);
        added = true;
      }

      if (added) {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => flushBatch(lang), 180);
      }
    },
    [lang, flushBatch]
  );

  useEffect(() => {
    pendingSetRef.current.clear();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [lang]);

  const td = useCallback(
    (text) => {
      const clean = String(text || '').trim();
      if (!clean) return '';
      const key = `${lang}:${clean}`;
      if (!cacheRef.current[key] && !inFlightSetRef.current.has(key)) {
        const dict = resolveWithDictionary(clean, lang);
        if (!dict.exact && !pendingSetRef.current.has(clean)) {
          pendingSetRef.current.add(clean);
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => flushBatch(lang), 180);
        }
      }
      return localizeDynamicText(clean, lang, cache);
    },
    [lang, cache, flushBatch]
  );

  const value = useMemo(
    () => ({
      lang,
      td,
      registerTexts,
      fn: (val) => toLocalizedDigits(val, lang),
      fnum: (val, decimals) => formatNumber(val, lang, decimals),
      fc: (amount) => formatCurrency(amount, lang),
      fq: (qty, unit) => formatQuantity(qty, unit, lang),
      fp: (phone) => formatPhoneDisplay(phone, lang),
      fd: (dateInput, opts) => formatDateDisplay(dateInput, lang, opts),
      lu: (unit) => localizeUnit(unit, lang),
      lc: (cat) => localizeCategory(cat, lang),
      lpm: (method) => localizePaymentMethod(method, lang),
      ls: (status) => localizeStatus(status, lang),
    }),
    [lang, td, registerTexts]
  );

  return (
    <DynamicTranslationContext.Provider value={value}>
      {children}
    </DynamicTranslationContext.Provider>
  );
}

export function useLocalize() {
  const ctx = useContext(DynamicTranslationContext);
  const { lang } = useLanguage();
  if (ctx) return ctx;
  return {
    lang,
    td: (text) => localizeDynamicText(text, lang, {}),
    registerTexts: () => {},
    fn: (val) => toLocalizedDigits(val, lang),
    fnum: (val, decimals) => formatNumber(val, lang, decimals),
    fc: (amount) => formatCurrency(amount, lang),
    fq: (qty, unit) => formatQuantity(qty, unit, lang),
    fp: (phone) => formatPhoneDisplay(phone, lang),
    fd: (dateInput, opts) => formatDateDisplay(dateInput, lang, opts),
    lu: (unit) => localizeUnit(unit, lang),
    lc: (cat) => localizeCategory(cat, lang),
    lpm: (method) => localizePaymentMethod(method, lang),
    ls: (status) => localizeStatus(status, lang),
  };
}
