"use client";

import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

type Op = { op: string; label: string; confirm?: string };

const buttonClass =
  "rounded-md border border-zinc-300 px-2.5 py-1 text-sm font-medium hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-800";

function OpButton({ op, label, confirm, disabled }: Op & { disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      name="op"
      value={op}
      disabled={disabled || pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
      className={buttonClass}
    >
      {label}
    </button>
  );
}

/**
 * A form around the list whose rows carry `<input type="checkbox" name="ids">`. A checkbox with
 * `data-select-all` checks the whole page. The bar on top runs `action` on the checked rows; the
 * `filtered` ops run on everything the current filters match.
 */
export function SelectionForm({
  action,
  ops,
  filtered,
  hidden,
  children,
}: {
  action: (formData: FormData) => Promise<void>;
  ops: Op[];
  filtered?: { ops: Op[]; note: ReactNode };
  hidden?: Record<string, string>;
  children: ReactNode;
}) {
  const [count, setCount] = useState(0);

  const sync = (form: HTMLFormElement) => {
    const boxes = [...form.querySelectorAll<HTMLInputElement>('input[name="ids"]')];
    const checked = boxes.filter((b) => b.checked).length;
    setCount(checked);
    const all = form.querySelector<HTMLInputElement>("input[data-select-all]");
    if (all) {
      all.checked = boxes.length > 0 && checked === boxes.length;
      all.indeterminate = checked > 0 && checked < boxes.length;
    }
  };

  return (
    <form
      action={action}
      onChange={(e) => {
        const target: EventTarget = e.target;
        if (target instanceof HTMLInputElement && target.dataset.selectAll != null) {
          for (const box of e.currentTarget.querySelectorAll<HTMLInputElement>('input[name="ids"]')) {
            box.checked = target.checked;
          }
        }
        sync(e.currentTarget);
      }}
      onReset={(e) => {
        const form = e.currentTarget;
        // Runs before the browser clears the boxes.
        setTimeout(() => sync(form));
      }}
    >
      {Object.entries(hidden ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="w-20 text-zinc-500 tabular-nums">{count} seçili</span>
        {ops.map((op) => (
          <OpButton key={op.op} {...op} disabled={count === 0} />
        ))}
        {filtered && (
          <span className="ml-auto flex flex-wrap items-center gap-2 text-zinc-500">
            {filtered.note}
            {filtered.ops.map((op) => (
              <OpButton key={op.op} {...op} />
            ))}
          </span>
        )}
      </div>
      {children}
    </form>
  );
}
