import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import en from "./locales/en.json";
import de from "./locales/de.json";

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      de: { translation: de },
    },
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
    detection: {
      order: ["localStorage", "navigator"],
      caches: ["localStorage"],
      lookupLocalStorage: "factorymind-language",
    },
  });

export default i18n;

export function getCurrentLocale(): string {
  const lang = i18n.language || "en";
  return lang.startsWith("de") ? "de-DE" : "en-US";
}

export function useLocale(): string {
  useTranslation();
  return getCurrentLocale();
}
