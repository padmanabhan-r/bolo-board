// Whether the board is narrow: on a phone, and on a tablet on its side, where the conversation stands beside it.
// app.css has the same widths.
import { useSyncExternalStore } from "react";

const narrow = matchMedia("(max-width: 760px), (min-width: 961px) and (max-width: 1180px)");
const watch = (changed: () => void) => {
  narrow.addEventListener("change", changed);
  return () => narrow.removeEventListener("change", changed);
};
export const useNarrow = () => useSyncExternalStore(watch, () => narrow.matches);
