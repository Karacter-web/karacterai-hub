export const SUPPORTED_LANGUAGES = [
  { code: "en", label: "English", name: "English" },
  { code: "pcm", label: "Pidgin", name: "Nigerian Pidgin" },
  { code: "ig", label: "Igbo", name: "Igbo" },
  { code: "yo", label: "Yoruba", name: "Yoruba" },
  { code: "ha", label: "Hausa", name: "Hausa" },
] as const;

export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number]["code"];

export const DEFAULT_LANGUAGE: LanguageCode = "en";

export function isLanguageCode(value: string): value is LanguageCode {
  return SUPPORTED_LANGUAGES.some((language) => language.code === value);
}

export function getLanguageName(code: LanguageCode): string {
  return SUPPORTED_LANGUAGES.find((language) => language.code === code)?.name ?? "English";
}