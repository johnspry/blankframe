"use client";
// Small frame-only primitives. The frame's chrome is deliberately plain: it
// is the part of the screen apps can't draw on.

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Btn({
  variant = "default",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "primary" | "ghost" | "danger";
}) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--bf-accent)] disabled:cursor-not-allowed disabled:opacity-50",
        variant === "primary" &&
          "bg-[var(--bf-accent)] text-white hover:opacity-90",
        variant === "default" &&
          "border-border bg-background hover:bg-muted border",
        variant === "ghost" && "hover:bg-muted",
        variant === "danger" && "bg-red-600 text-white hover:bg-red-700",
        className,
      )}
    />
  );
}

/** A modal dialog drawn by the frame. The X, a click outside and Escape all close it; focus moves inside. */
export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose?: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const focusable = "input, button, textarea, select";
    (
      body.current?.querySelector<HTMLElement>(focusable) ??
      ref.current?.querySelector<HTMLElement>(focusable)
    )?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
      data-frame="modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className={cn(
          "border-border bg-background relative max-h-[90vh] w-full overflow-auto rounded-2xl border p-6 shadow-xl",
          wide ? "max-w-2xl" : "max-w-md",
        )}
      >
        <h2 id={id} className="mb-3 pr-8 text-xl leading-snug font-semibold">
          {title}
        </h2>
        {onClose && (
          <button
            type="button"
            aria-label="Close"
            className="text-muted-foreground hover:bg-muted absolute top-3 right-3 grid size-9 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-[var(--bf-accent)]"
            onClick={onClose}
          >
            <X aria-hidden className="size-5" />
          </button>
        )}
        <div ref={body}>{children}</div>
      </div>
    </div>
  );
}
