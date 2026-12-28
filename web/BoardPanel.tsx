// The board: the picture, its caption and formulas, and the way back to earlier ones.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Shape } from "../shared/drawing";
import { shapesOf } from "../shared/drawing";
import { titleOf, type Marks } from "../shared/lesson";
import { tall } from "../shared/tall";
import { Drawing } from "./Drawing";
import { Icon } from "./Icons";
import { Formula, Picture, Sketching } from "./Picture";
import { fromMemory, type Page, type Room } from "./room";
import { glide } from "./motion";
import { useNarrow } from "./narrow";

interface Props {
  room: Room;
  onShow: (page: number) => void;
  onPick?: (shape: Shape) => void;
  /** A diagram or chart is on the page. */
  onDrawn: (page: number) => void;
  onBroken: (page: Page) => void;
  /** Brings the words back while answering. */
  onPeek: () => void;
}

export function BoardPanel({ room, onShow, onPick, onDrawn, onBroken, onPeek }: Props) {
  const { pages, shown, live } = room;
  const page = pages[shown]!;
  const { board, marks, since, topic, state } = page;
  const [large, setLarge] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const shell = useRef<HTMLDialogElement>(null);
  const isLast = shown === pages.length - 1;
  const following = page.following && isLast;
  const blank = fromMemory(room) && !!board;

  // A new question takes the drawing away, and the large view with it, so the next one opens in its usual place.
  useEffect(() => {
    if (!large) return;
    if (board) shell.current?.showModal();
    else setLarge(false);
  }, [large, !board]);

  // A phone gets the drawing laid out again for its shape, and the tutor points at the same parts there.
  const narrow = useNarrow();
  const sketch = board?.kind === "sketch" ? board.drawing : null;
  const drawing = useMemo(() => sketch && ((narrow && tall(sketch)) || sketch), [sketch, narrow]);
  const pointed = useMemo(() => live.map((name) => drawing?.moved?.[name] ?? name), [live, drawing]);

  const picture = !board ? null : board.kind === "sketch" ? (
    <Drawing key={page.key} drawing={drawing!} live={isLast ? pointed : undefined} covered={marks?.covered ?? null} fresh={page.inking ? page.fresh : undefined} inking={page.inking && !marks} onPick={blank ? undefined : onPick} />
  ) : (
    <Picture key={page.key} board={board} live={isLast ? live : undefined} onDrawn={() => onDrawn(page.key)} onBroken={() => onBroken(page)} />
  );
  const words = board && (board.kind === "sketch" ? board.drawing.caption : board.caption);
  const caption = blank ? (
    <p className="caption memory">
      <span>
        Say it from memory.<span className="more"> The words come back with your marks.</span>
      </span>
      <button className="plain small" onClick={onPeek}>
        Show the words
      </button>
    </p>
  ) : marks?.covered && board?.kind === "sketch" ? <Covered shapes={shapesOf(board.drawing)} covered={marks.covered} added={since?.added ?? []} /> : words && <p className="caption">{words}</p>;

  return (
    <section className={`panel board${following ? " following" : ""}${marks ? " marked" : ""}`} aria-label="Board">
      <header>
        <h1>{state === "hidden" ? (room.free ? "Can you explain this?" : "Your interviewer asks") : board ? titleOf(board) : topic.question}</h1>
        <div className="tools">
          {pages.length > 1 && (
            <>
              <button className="round" onClick={() => onShow(shown - 1)} disabled={shown === 0} aria-label="Earlier drawing">
                <Icon name="back" />
              </button>
              <span className="count">
                {shown + 1} of {pages.length}
              </span>
              <button className="round" onClick={() => onShow(shown + 1)} disabled={isLast} aria-label="Later drawing">
                <Icon name="next" />
              </button>
            </>
          )}
          {board && (
            <button className="round" onClick={() => (setZoomed(false), setLarge(true))} aria-label="Open the drawing large">
              <Icon name="expand" />
            </button>
          )}
        </div>
      </header>

      {state === "hidden" && (
        <blockquote className="asked">
          <p>{topic.question}</p>
          <footer>Answer out loud in English, up to {room.free ? "half a minute" : "90 seconds"}. The board draws what a full answer covers once you finish.</footer>
        </blockquote>
      )}
      {state === "waiting" && <Sketching />}
      {state === "none" && (
        <div className="blank">
          <p>There is no drawing for this one. The explanation is beside it. Ask for a picture, and the tutor will try again.</p>
        </div>
      )}
      {state === "ready" && !large && <Canvas live={isLast ? live : undefined} marks={marks} blank={blank}>{picture}</Canvas>}

      {state === "ready" && (
        <footer>
          {caption}
          {!blank && topic.formulas?.map((tex) => <Formula key={tex} tex={tex} />)}
        </footer>
      )}

      {large && board && (
        <dialog className="large" ref={shell} onClose={() => setLarge(false)} aria-label={titleOf(board)}>
          <header>
            <h2>{titleOf(board)}</h2>
            <div className="tools">
              {board.kind !== "chart" && (
                <button className="round" onClick={() => setZoomed(!zoomed)} aria-pressed={zoomed} aria-label="Zoom in">
                  <Icon name={zoomed ? "out" : "zoom"} />
                </button>
              )}
              <button className="round" onClick={() => shell.current?.close()} aria-label="Close" autoFocus>
                <Icon name="close" />
              </button>
            </div>
          </header>
          <Canvas live={live} marks={marks} zoomed={zoomed} blank={blank}>{picture}</Canvas>
          {caption}
        </dialog>
      )}
    </section>
  );
}

/** What an English answer talked about, and what to add next time, by name. */
function Covered({ shapes, covered, added }: { shapes: Shape[]; covered: string[]; added: string[] }) {
  const names = (some: Shape[]) => some.map((s) => s.label.replaceAll("\n", " ").replace(/\?$/, ""));
  const missed = names(shapes.filter((s) => !covered.includes(s.id)));
  const gained = names(shapes.filter((s) => added.includes(s.id)));
  const isNew = gained.length > 0 && (
    <span className="gained">
      <strong>New this time:</strong> {gained.slice(0, 3).join(", ")}
      {gained.length > 3 && ` and ${gained.length - 3} more`}.{" "}
    </span>
  );
  const some = missed.slice(0, 3);
  const more = missed.length - some.length;
  return (
    <p className="caption covered">
      {missed.length === 0 ? (
        <>You talked about every part of the drawing. {isNew}</>
      ) : (
        <>
          You covered {shapes.length - missed.length} of {shapes.length} parts. {isNew}
          <strong>{shapes.length === missed.length ? "Start with" : "Add"}:</strong> {some.join(", ")}
          {more > 0 && ` and ${more} more`}.
        </>
      )}
    </p>
  );
}

/** On a small screen the drawing keeps a readable size, and slides so that the part being explained, or the first one missed, stays in view. */
function Canvas({ live, marks, zoomed, blank, children }: { live?: string[]; marks: Marks | null; zoomed?: boolean; blank: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = box.current;
    // An area is found by its caption: its middle may be empty.
    const lit = view?.querySelector(live?.length ? ".live" : ".part.missed");
    const part = lit?.querySelector(".cap") ?? lit;
    if (!view || !part || (view.scrollWidth <= view.clientWidth + 4 && view.scrollHeight <= view.clientHeight + 4)) return;
    const to = part.getBoundingClientRect();
    const from = view.getBoundingClientRect();
    view.scrollBy({ left: to.left + to.width / 2 - (from.left + from.width / 2), top: to.top + to.height / 2 - (from.top + from.height / 2), behavior: glide() });
  }, [live, marks, zoomed]);
  // Fades the lower edge while there is more to scroll to.
  const [more, setMore] = useState(false);
  useEffect(() => {
    const view = box.current!;
    const look = () => setMore(view.scrollTop + view.clientHeight < view.scrollHeight - 48);
    const size = new ResizeObserver(look);
    const inside = new MutationObserver(look);
    size.observe(view);
    inside.observe(view, { childList: true, subtree: true });
    view.addEventListener("scroll", look, { passive: true });
    look();
    return () => {
      size.disconnect();
      inside.disconnect();
      view.removeEventListener("scroll", look);
    };
  }, []);
  return (
    <div className={`canvas${more ? " more" : ""}${zoomed ? " zoomed" : ""}${blank ? " blank" : ""}`} ref={box} tabIndex={-1} aria-hidden={blank || undefined}>
      {children}
    </div>
  );
}
