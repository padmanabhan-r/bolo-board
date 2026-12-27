/** Scrolling glides, unless the visitor asked for less motion. */
export const glide = (): ScrollBehavior => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
/** A whole drawing is all but inked in this many milliseconds, however many parts it has. app.css spreads the parts over that time. */
export const INKING = 700;
