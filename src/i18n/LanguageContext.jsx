import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { TRANSLATIONS } from './translations';

const STORAGE_KEY = 'dokan_helper_lang';

const LanguageContext = createContext({
  lang: 'en',
  isBn: false,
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
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved === 'bn' ? 'bn' : 'en';
    } catch {
      return 'en';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
      document.documentElement.lang = lang === 'bn' ? 'bn' : 'en';
    } catch {
      // ignore storage errors
    }
  }, [lang]);

  const setLang = useCallback((next) => {
    setLangState(next === 'bn' ? 'bn' : 'en');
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
