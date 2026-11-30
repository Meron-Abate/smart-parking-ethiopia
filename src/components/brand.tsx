import { cn } from "@/lib/utils";

/** The "P" parking mark: amber tile, dark letter, a small green dot for "space available". */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("relative grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-lg font-black text-brand-950 shadow-lg shadow-black/20", className)}>
      P
      <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-emerald-400 ring-2 ring-brand-900" />
    </span>
  );
}
