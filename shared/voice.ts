// How an answer sounded: its pace, its longest pause and its "um"s, counted from the time of each word. It is never part of
// the marks, because speaking slowly or with an accent is not a mistake.
export interface Word {
  text: string;
  start: number;
  end: number;
}
export interface Voice {
  /** Words a minute, without the "um"s. */
  pace: number;
  /** The longest silence between two words, in seconds. */
  pause: number;
  fillers: number;
}

const FILLER = /^(?:u+m+|u+h+m*|a+h+|e+r+m*|h+m+|m{2,})$/;
const isFiller = (word: Word) => FILLER.test(word.text.toLowerCase().replace(/[^a-z]/g, ""));
/** Fewer words than this say nothing about someone's pace. */
const ENOUGH = 8;

/** Long answers arrive as several clips, each with its own clock. */
export function voiceOf(clips: Word[][]): Voice | undefined {
  const words = clips.flat();
  const fillers = words.filter(isFiller).length;
  const minutes = clips.reduce((sum, clip) => sum + (clip.length ? clip.at(-1)!.end - clip[0]!.start : 0), 0) / 60;
  if (words.length - fillers < ENOUGH || minutes <= 0) return;
  const pauses = clips.flatMap((clip) => clip.slice(1).map((word, i) => word.start - clip[i]!.end));
  return { pace: Math.round((words.length - fillers) / minutes), pause: Math.round(Math.max(0, ...pauses) * 10) / 10, fillers };
}

/** Pauses shorter than this are just breathing. The microphone ends an answer after 2.8 seconds of quiet, so none is much longer. */
export const LONG = 1.5;
const STUCK = 2;

/** The one thing worth trying next time, or nothing when nothing stands out. */
export function tipFor({ pace, pause, fillers }: Voice): string {
  if (pause >= STUCK) return "Next time you get stuck, say “the next step is…” and carry on.";
  if (fillers >= 3) return "Next time, take a quiet breath where the “um” wants to go.";
  if (pace > 175) return "Next time, slow down a little. The technical words need room.";
  if (pace < 85) return "Say it once more from the top. The second time always comes faster.";
  return "";
}
