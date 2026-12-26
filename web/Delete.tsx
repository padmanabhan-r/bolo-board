import { useState } from "react";
import { Icon } from "./Icons";

/** A delete button that asks once more in place, so a slip costs nothing. */
export function Delete({ what, onDelete }: { what: string; onDelete: () => Promise<unknown> }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!sure)
    return (
      <button className="round quiet" onClick={() => setSure(true)} aria-label={`Delete ${what}`}>
        <Icon name="trash" size={20} />
      </button>
    );
  return (
    <span className="sure">
      <button
        className="plain small danger"
        autoFocus
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onDelete().finally(() => setBusy(false));
        }}
      >
        Delete
      </button>
      <button className="link" onClick={() => setSure(false)}>
        Keep
      </button>
    </span>
  );
}
