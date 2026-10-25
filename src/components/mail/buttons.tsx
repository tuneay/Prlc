"use client";

import type { ComponentProps } from "react";
import { useFormStatus } from "react-dom";

type Props = ComponentProps<"button"> & { pendingLabel?: string };

/** A submit button that shows it's working while its form's action runs. */
export function SubmitButton({ pendingLabel, children, ...props }: Props) {
  const { pending } = useFormStatus();
  return (
    <button {...props} disabled={pending || props.disabled}>
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}

/** A submit button that asks first. */
export function ConfirmButton({ message, ...props }: Props & { message: string }) {
  return (
    <SubmitButton
      {...props}
      onClick={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    />
  );
}
