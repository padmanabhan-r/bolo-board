import { createRoot } from "react-dom/client";
import "@fontsource-variable/baloo-2/index.css";
import "@fontsource-variable/anek-latin/index.css";
import "@fontsource-variable/anek-devanagari/index.css";
import "@fontsource-variable/anek-bangla/index.css";
import "@fontsource-variable/anek-gujarati/index.css";
import "@fontsource-variable/anek-gurmukhi/index.css";
import "@fontsource-variable/anek-kannada/index.css";
import "@fontsource-variable/anek-malayalam/index.css";
import "@fontsource-variable/anek-odia/index.css";
import "@fontsource-variable/anek-tamil/index.css";
import "@fontsource-variable/anek-telugu/index.css";
import "../../web/app.css";
import "./cover.css";
import { LANGUAGES } from "../../shared/languages";
import { Moment } from "../../web/Moment";

const small = location.search === "?small";
const moving = location.search === "?play";

createRoot(document.getElementById("root")!).render(
  <main className={`front cover ${small ? "small" : "wide"}`}>
    <b className="brand">
      <span lang="hi">बोलो</span> Board
    </b>
    <div className="scene">
      <div className="say">
        <h1>
          Say it out loud.
          <br />
          See what you left out.
        </h1>
        {!small && <p>Ask about anything. Bolo Board explains it in your language and draws it as it talks. Then you say it back in English.</p>}
      </div>
      <Moment still={!moving} detail={!small} />
    </div>
    <div className="tongues">
      {LANGUAGES.map((l) => (
        <span key={l.code} lang={l.code}>
          {l.nativeName}
        </span>
      ))}
    </div>
  </main>,
);
