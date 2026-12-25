import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { LANGUAGES, type LanguageCode } from "../shared/languages";

function App() {
  const [language, setLanguage] = useState<LanguageCode>("en-IN");
  return (
    <main>
      <h1>Bolo Board</h1>
      <label>
        Learn in{" "}
        <select value={language} onChange={(e) => setLanguage(e.target.value as LanguageCode)}>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code} lang={l.code}>
              {l.nativeName}
            </option>
          ))}
        </select>
      </label>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
