// The languages a learner can pick before the lesson starts. `nativeName` is what the learner sees, `voice` is the
// Sarvam voice that teaches in that language.
export const LANGUAGES = [
  { code: "en-IN", name: "English", nativeName: "English", script: "Latin", voice: "payal_en_edtech" },
  { code: "hi-IN", name: "Hindi", nativeName: "हिन्दी", script: "Devanagari", voice: "ishita_hi_edtech" },
  { code: "bn-IN", name: "Bengali", nativeName: "বাংলা", script: "Bengali", voice: "roopa_bn_conversational" },
  { code: "gu-IN", name: "Gujarati", nativeName: "ગુજરાતી", script: "Gujarati", voice: "pooja_gu_conversational" },
  { code: "kn-IN", name: "Kannada", nativeName: "ಕನ್ನಡ", script: "Kannada", voice: "chaitra_kn_conversation" },
  { code: "ml-IN", name: "Malayalam", nativeName: "മലയാളം", script: "Malayalam", voice: "nimisha_ml_companion" },
  { code: "mr-IN", name: "Marathi", nativeName: "मराठी", script: "Devanagari", voice: "ishita_mr_conversational" },
  { code: "od-IN", name: "Odia", nativeName: "ଓଡ଼ିଆ", script: "Odia", voice: "jyotirmayee_or_edtech" },
  { code: "pa-IN", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", script: "Gurmukhi", voice: "anand_pa_conversation" },
  { code: "ta-IN", name: "Tamil", nativeName: "தமிழ்", script: "Tamil", voice: "meenakshi_ta_narration" },
  { code: "te-IN", name: "Telugu", nativeName: "తెలుగు", script: "Telugu", voice: "pooja_te_conversation" },
] as const;

export type Language = (typeof LANGUAGES)[number];
export type LanguageCode = Language["code"];

/** The language something is written in, by its letters. Hindi and Marathi share theirs, so the learner's own language is tried first. */
export function writtenIn(text: string, own: Language): Language {
  const fits = ({ script }: Language) => script !== "Latin" && new RegExp(`\\p{Script=${script === "Odia" ? "Oriya" : script}}`, "u").test(text);
  return fits(own) ? own : (LANGUAGES.find(fits) ?? LANGUAGES[0]);
}

export const languageFor = (code: unknown): Language | undefined => LANGUAGES.find((l) => l.code === code);
