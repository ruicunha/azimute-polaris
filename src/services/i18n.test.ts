import { describe, expect, it } from "vitest";
import { getMissingTranslationKeys, LANGUAGE_STORAGE_KEY, normalizeLanguage, readLanguagePreference, translate, writeLanguagePreference } from "./i18n";

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, values };
}
describe("language preferences", () => {
  it("defaults to English and normalizes unsupported values", () => { expect(normalizeLanguage("fr")).toBe("en"); expect(readLanguagePreference(memoryStorage())).toBe("en"); });
  it("reads and persists the selected language", () => { const storage = memoryStorage(); writeLanguagePreference("pt", storage); expect(storage.values.get(LANGUAGE_STORAGE_KEY)).toBe("pt"); expect(readLanguagePreference(storage)).toBe("pt"); });
  it("falls back to English for missing keys", () => { expect(translate("Unknown label", "es")).toBe("Unknown label"); });
  it("returns Portuguese and Spanish translations", () => { expect(translate("SETTINGS", "pt")).toBe("DEFINIÇÕES"); expect(translate("SETTINGS", "es")).toBe("AJUSTES"); });
  it("detects missing entries in either translation catalog", () => { expect(getMissingTranslationKeys("pt")).toEqual([]); expect(getMissingTranslationKeys("es")).toEqual([]); });
});
