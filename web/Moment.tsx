// What Bolo Board is for, in eight seconds: an answer is said, and the drawing shows what it left out.
import { useEffect, useState, useSyncExternalStore } from "react";
import { Drawing } from "./Drawing";
import { Icon } from "./Icons";
import { COVERED, SAID, TALL, WIDE } from "./gaps";
import { shapesOf } from "../shared/drawing";

/** How long to wait before each group of words, and then before the marks. */
const WAITS = [900, 1500, 1200, 1700, 1300, 2000];
const phone = matchMedia("(max-width: 760px)");
const watch = (change: () => void) => {
  phone.addEventListener("change", change);
  return () => phone.removeEventListener("change", change);
};

export function Moment({ still = matchMedia("(prefers-reduced-motion: reduce)").matches, detail = true }: { still?: boolean; detail?: boolean }) {
  const narrow = useSyncExternalStore(watch, () => phone.matches);
  const [at, setAt] = useState(still ? WAITS.length : 0);
  useEffect(() => {
    if (at >= WAITS.length) return;
    const timer = setTimeout(() => setAt(at + 1), WAITS[at]);
    return () => clearTimeout(timer);
  }, [at]);
  const marked = at >= WAITS.length;
  const live = marked ? null : (SAID[at - 1]?.part ?? null);
  return (
    <figure className={`moment${marked ? " marked" : ""}`}>
      <blockquote className="balloon">
        <span className="mouth">
          <Icon name="mic" size={24} />
        </span>
        {SAID.map(({ words, part }, i) => (
          <span key={words} className={[i < at ? "said" : "unsaid", part && "hit"].filter(Boolean).join(" ")}>
            {words}
          </span>
        ))}
      </blockquote>
      <div className="sheet">
        <Drawing drawing={narrow ? TALL : WIDE} live={live ? [live] : undefined} covered={marked ? COVERED : null} />
      </div>
      <figcaption>
        <strong>
          You said {COVERED.length} of {shapesOf(WIDE).length} parts.
        </strong>
        {detail && <span> The rest is what to say next time.</span>}
      </figcaption>
    </figure>
  );
}
