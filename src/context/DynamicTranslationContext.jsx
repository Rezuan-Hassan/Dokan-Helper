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
  getProductDisplayName,
} from '../utils/localize';

const CACHE_STORAGE_KEY = 'dokan_dynamic_i18n_v2';
const LEGACY_CACHE_KEY = 'dokan_dynamic_i18n_v1';

function loadCache() {
  try {
    localStorage.removeItem(LEGACY_CACHE_KEY);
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
  const pendingPersonRef = useRef(new Set());
  const pendingProductRef = useRef(new Set());
  const inFlightSetRef = useRef(new Set());
  const timerRef = useRef(null);

  useEffect(() => {
    cacheRef.current = cache;
  }, [cache]);

  const flushBatchForType = useCallback(async (targetLang, type) => {
    const queueRef = type === 'product' ? pendingProductRef : pendingPersonRef;
    const batch = Array.from(queueRef.current).slice(0, 40);
    if (batch.length === 0) return;

    for (const item of batch) {
      queueRef.current.delete(item);
      inFlightSetRef.current.add(`${type}:${targetLang}:${item}`);
    }

    try {
      const res = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'translate_batch',
          payload: { texts: batch, targetLang, type },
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
              const key = `${type}:${targetLang}:${orig}`;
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
      // Silent fail
    } finally {
      for (const item of batch) {
        inFlightSetRef.current.delete(`${type}:${targetLang}:${item}`);
      }
      if (pendingProductRef.current.size > 0 || pendingPersonRef.current.size > 0) {
        timerRef.current = setTimeout(() => {
          flushBatchForType(targetLang, 'product');
          flushBatchForType(targetLang, 'person_or_shop');
        }, 250);
      }
    }
  }, []);

  const queueTexts = useCallback(
    (texts = [], type = 'person_or_shop') => {
      if (!Array.isArray(texts) || texts.length === 0) return;
      const queueRef = type === 'product' ? pendingProductRef : pendingPersonRef;
      let added = false;

      for (const rawItem of texts) {
        const clean = String(rawItem || '').trim();
        if (!clean) continue;
        const key = `${type}:${lang}:${clean}`;
        if (cacheRef.current[key]) continue;
        if (inFlightSetRef.current.has(key)) continue;
        if (queueRef.current.has(clean)) continue;
        const dict = resolveWithDictionary(clean, lang);
        if (dict.exact) continue;
        queueRef.current.add(clean);
        added = true;
      }

      if (added) {
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => {
          flushBatchForType(lang, 'product');
          flushBatchForType(lang, 'person_or_shop');
        }, 180);
      }
    },
    [lang, flushBatchForType]
  );

  const registerTexts = useCallback(
    (texts = []) => queueTexts(texts, 'person_or_shop'),
    [queueTexts]
  );

  const registerProducts = useCallback(
    (texts = []) => queueTexts(texts, 'product'),
    [queueTexts]
  );

  useEffect(() => {
    pendingPersonRef.current.clear();
    pendingProductRef.current.clear();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [lang]);

  const td = useCallback(
    (text) => {
      const clean = String(text || '').trim();
      if (!clean) return '';
      const key = `person_or_shop:${lang}:${clean}`;
      if (!cacheRef.current[key] && !inFlightSetRef.current.has(key)) {
        const dict = resolveWithDictionary(clean, lang);
        if (!dict.exact && !pendingPersonRef.current.has(clean)) {
          pendingPersonRef.current.add(clean);
          if (timerRef.current) clearTimeout(timerRef.current);
          timerRef.current = setTimeout(() => {
            flushBatchForType(lang, 'product');
            flushBatchForType(lang, 'person_or_shop');
          }, 180);
        }
      }
      return localizeDynamicText(clean, lang, cache, 'person_or_shop');
    },
    [lang, cache, flushBatchForType]
  );

  const tp = useCallback(
    (itemOrName) => {
      if (!itemOrName) return '';
      const resolved = getProductDisplayName(itemOrName, lang, cache);
      const sourceText =
        typeof itemOrName === 'string'
          ? itemOrName.trim()
          : String(
              lang === 'bn'
                ? itemOrName.name_en || itemOrName.nameEn || itemOrName.name || itemOrName.item_name || ''
                : itemOrName.name_bn || itemOrName.nameBn || itemOrName.name || itemOrName.item_name || ''
            ).trim();

      if (sourceText) {
        const hasTarget =
          typeof itemOrName === 'object' &&
          ((lang === 'bn' && itemOrName.name_bn) || (lang === 'en' && itemOrName.name_en));
        if (!hasTarget) {
          const key = `product:${lang}:${sourceText}`;
          if (!cacheRef.current[key] && !inFlightSetRef.current.has(key)) {
            const dict = resolveWithDictionary(sourceText, lang);
            if (!dict.exact && !pendingProductRef.current.has(sourceText)) {
              pendingProductRef.current.add(sourceText);
              if (timerRef.current) clearTimeout(timerRef.current);
              timerRef.current = setTimeout(() => {
                flushBatchForType(lang, 'product');
                flushBatchForType(lang, 'person_or_shop');
              }, 180);
            }
          }
        }
      }
      return resolved;
    },
    [lang, cache, flushBatchForType]
  );

  const value = useMemo(
    () => ({
      lang,
      td,
      tp,
      registerTexts,
      registerProducts,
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
    [lang, td, tp, registerTexts, registerProducts]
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
    td: (text) => localizeDynamicText(text, lang, {}, 'person_or_shop'),
    tp: (item) => getProductDisplayName(item, lang, {}),
    registerTexts: () => {},
    registerProducts: () => {},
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
