import { context, type Accessor, type JSX } from "nsh";
import {
  translate,
  type AppLanguage,
  type TranslationKey,
} from "@/shared/i18n/lib/i18n";

export const I18nContext = context<Accessor<AppLanguage>>(() => "en");

export function I18nProvider(props: {
  language: Accessor<AppLanguage>;
  children?: JSX.Element;
}) {
  return (
    <I18nContext.Provider value={props.language}>
      {props.children}
    </I18nContext.Provider>
  );
}

export function useLanguage(): Accessor<AppLanguage> {
  return I18nContext();
}

export function useI18n() {
  const language = I18nContext();
  return {
    language,
    t: (key: TranslationKey, params?: Record<string, string | number>) =>
      translate(language(), key, params),
  };
}
