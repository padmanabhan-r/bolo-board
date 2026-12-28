// What the page says when something goes wrong: what happened, and what to do about it.
import type { Problem } from "./room";

export const PROBLEMS: Record<Problem, string> = {
  not_signed_in: "You have been signed out. Sign in again to carry on.",
  minutes_used_up: "Your free minutes are used up. Your sessions and drawings stay here for you to read.",
  busy: "Too many people are learning right now. Try again in a minute.",
  no_speech: "I didn't catch that. Tap the button, wait for the red ring, then speak.",
  too_long: "That was too long. Keep it under the time shown and try again.",
  bad_request: "That didn't work. Refresh the page and try again.",
  no_trials: "Today's free tries are all taken. Hear the sample lesson, or come back tomorrow.",
  wrong_code: "That code isn't right. Check it and try again.",
  files_today: "That is all the files the tutor can read for you today. Add more tomorrow.",
  too_many_files: "You have reached the limit of 5 files or 40 pages. Remove one to make room.",
  unreadable: "That file type can't be read. Use a PDF, Word file, photo, .txt or .md.",
  not_found: "That session is no longer here.",
  clip_limit: "That is more dubbing than is left today. Try a shorter clip, or come back tomorrow.",
  calls_used_up: "The live interviews are all taken for now. Try again tomorrow.",
  failed: "Something broke on our side. Nothing you said is lost. Try again.",
  offline: "The connection dropped. Check your internet and try again.",
  blocked: "Your browser is blocking the microphone. Allow it from the icon beside the address, or type your question.",
  missing: "No microphone was found. Plug one in, or type your question.",
};
/** Where only speaking will do, typing is not offered. */
export const SPEAK_ONLY = {
  blocked: "Your browser is blocking the microphone. Allow it from the icon beside the address, then try again.",
  missing: "No microphone was found. Plug one in and try again.",
};
export const problemOf = (error: unknown) => PROBLEMS[(error as { code?: Problem }).code ?? "failed"] ?? PROBLEMS.failed;

/** Short enough for a phone's top bar. The page adds "left" where there is room. */
export const minutesLeft = (seconds: number) => (seconds <= 0 ? "0 min" : seconds < 60 ? "Under 1 min" : `${Math.floor(seconds / 60)} min`);

/** How many midnights lie between two moments. */
export const daysBetween = (from: number, to: number) => Math.round((new Date(to).setHours(0, 0, 0, 0) - new Date(from).setHours(0, 0, 0, 0)) / 86_400_000);

/** SQLite times are UTC without saying so. */
export function whenWas(sqlTime: string, now = new Date()): string {
  const date = new Date(`${sqlTime.replace(" ", "T")}Z`);
  const days = daysBetween(date.getTime(), now.getTime());
  if (days <= 0) return `Today, ${date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`;
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}
