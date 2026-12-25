import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { TRANSLATIONS } from './translations';

const STORAGE_KEY = 'dokan_lang';
const LEGACY_STORAGE_KEY = 'dokan_helper_lang';

function normalizeLang(val) {
  return String(val || '').trim().toLowerCase() === 'bn' ? 'bn' : 'en';
}

const LanguageContext = createContext({
  lang: 'bn',
  isBn: true,
  setLang: () => {},
  toggleLang: () => {},
  t: (path) => path,
});

function getNestedValue(obj, path) {
  if (!obj || !path) return undefined;
  return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
      if (!saved) return 'bn';
      return normalizeLang(saved);
    } catch {
      return 'bn';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
      localStorage.setItem(LEGACY_STORAGE_KEY, lang);
      document.documentElement.lang = lang;
      const isBnMode = lang === 'bn';
      document.documentElement.classList.toggle('font-bangla', isBnMode);
      if (document.body) {
        document.body.classList.toggle('font-bangla', isBnMode);
      }
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  const setLang = useCallback((next) => {
    setLangState(normalizeLang(next));
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => (prev === 'bn' ? 'en' : 'bn'));
  }, []);

  const t = useCallback(
    (path, vars = {}) => {
      const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
      let str = getNestedValue(dict, path);
      if (str === undefined) {
        str = getNestedValue(TRANSLATIONS.en, path) ?? path;
      }
      if (typeof str !== 'string') return String(str ?? path);
      return str.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : ''));
    },
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, isBn: lang === 'bn', setLang, toggleLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
