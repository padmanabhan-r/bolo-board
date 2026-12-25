// The board: the picture, its caption and formulas, and the way back to earlier ones.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Shape } from "../shared/drawing";
import { shapesOf } from "../shared/drawing";
import { titleOf } from "../shared/lesson";
import { Drawing } from "./Drawing";
import { Icon } from "./Icons";
import { Formula, Picture, Sketching } from "./Picture";
import type { Page } from "./room";

interface Props {
  pages: Page[];
  shown: number;
  live: string | null;
  onShow: (page: number) => void;
  onPick?: (shape: Shape) => void;
  onBroken: (page: Page) => void;
}

export function BoardPanel({ pages, shown, live, onShow, onPick, onBroken }: Props) {
  const page = pages[shown]!;
  const { board, marks, topic, state } = page;
  const [large, setLarge] = useState(false);
  const shell = useRef<HTMLDialogElement>(null);
  const isLast = shown === pages.length - 1;
  const parts = board?.kind === "sketch" ? shapesOf(board.drawing).length : 0;

  useEffect(() => {
    if (large) shell.current?.showModal();
  }, [large]);

  const picture = !board ? null : board.kind === "sketch" ? (
    <Drawing key={page.key} drawing={board.drawing} live={isLast ? live : null} covered={marks?.covered ?? null} inking={page.inking && !marks} onPick={onPick} />
  ) : (
    <Picture key={page.key} board={board} onBroken={() => onBroken(page)} />
  );
  const caption = board && (board.kind === "sketch" ? board.drawing.caption : board.caption);

  return (
    <section className="panel board" aria-label="Board">
      <header>
        <h1>{state === "hidden" ? "Your interviewer asks" : board ? titleOf(board) : topic.question}</h1>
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
            <button className="round" onClick={() => setLarge(true)} aria-label="Open the drawing large">
              <Icon name="expand" />
            </button>
          )}
        </div>
      </header>

      {state === "hidden" && (
        <blockquote className="asked">
          <p>{topic.question}</p>
          <footer>Answer out loud in English, up to 90 seconds. The board draws what a full answer covers once you finish.</footer>
        </blockquote>
      )}
      {state === "waiting" && <Sketching />}
      {state === "none" && (
        <div className="blank">
          <p>There is no drawing for this one. The explanation is beside it. Ask for a picture, and the tutor will try again.</p>
        </div>
      )}
      {state === "ready" && !large && <Canvas live={isLast ? live : null}>{picture}</Canvas>}

      {state === "ready" && (
        <footer>
          {marks && parts > 0 ? (
            <p className="caption covered">
              Your answer covered {marks.covered.length} of {parts} parts. The faded ones are what to add.
            </p>
          ) : (
            caption && <p className="caption">{caption}</p>
          )}
          {topic.formulas?.map((tex) => <Formula key={tex} tex={tex} />)}
        </footer>
      )}

      {large && board && (
        <dialog className="large" ref={shell} onClose={() => setLarge(false)} aria-label={titleOf(board)}>
          <header>
            <h2>{titleOf(board)}</h2>
            <button className="round" onClick={() => shell.current?.close()} aria-label="Close" autoFocus>
              <Icon name="close" />
            </button>
          </header>
          <Canvas live={live}>{picture}</Canvas>
          {caption && <p className="caption">{caption}</p>}
        </dialog>
      )}
    </section>
  );
}

/** On a small screen the drawing keeps a readable size, and slides so that the part being explained stays in view. */
function Canvas({ live, children }: { live: string | null; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = box.current;
    const part = view?.querySelector(".part.live");
    if (!view || !part || view.scrollWidth <= view.clientWidth + 4) return;
    const to = part.getBoundingClientRect();
    const from = view.getBoundingClientRect();
    view.scrollBy({ left: to.left + to.width / 2 - (from.left + from.width / 2), top: to.top + to.height / 2 - (from.top + from.height / 2), behavior: "smooth" });
  }, [live]);
  return (
    <div className="canvas" ref={box} tabIndex={-1}>
      {children}
    </div>
  );
}
