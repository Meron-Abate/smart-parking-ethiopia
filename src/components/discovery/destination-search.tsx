"use client";

import { MapPin, SquareParking } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

export interface PlaceOption {
  kind: "landmark" | "facility";
  id: string;
  name: string;
  subtitle: string;
  latitude: number;
  longitude: number;
}

/**
 * Destination autocomplete (WAI-ARIA combobox). Queries /api/destinations/search with the TYPED text only;
 * it never reads the device location.
 */
export function DestinationSearch({
  initialValue = "",
  onSelect,
  autoFocus,
  id = "destination",
}: {
  initialValue?: string;
  onSelect: (p: PlaceOption) => void;
  autoFocus?: boolean;
  id?: string;
}) {
  const listId = useId();
  const [text, setText] = useState(initialValue);
  const [items, setItems] = useState<PlaceOption[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const reqId = useRef(0);
  const touched = useRef(false);

  useEffect(() => {
    if (!touched.current) return;
    const q = text.trim();
    if (q.length < 2) {
      setItems([]);
      setState("idle");
      return;
    }
    setState("loading");
    const mine = ++reqId.current;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/destinations/search?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (mine !== reqId.current) return; // a newer request superseded this one
        if (!res.ok) throw new Error(json.error?.message);
        setItems(json.data);
        setActive(-1);
        setState("done");
      } catch {
        if (mine === reqId.current) setState("error");
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [text]);

  function choose(p: PlaceOption) {
    touched.current = false;
    setText(p.name);
    setOpen(false);
    setItems([]);
    onSelect(p);
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(items.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter" && open && items.length) {
      e.preventDefault();
      choose(items[active >= 0 ? active : 0]!);
    } else if (e.key === "Escape") setOpen(false);
  }

  const showPanel = open && text.trim().length >= 2 && state !== "idle";
  return (
    <div className="relative">
      <MapPin aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-primary" />
      <input
        id={id}
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        value={text}
        placeholder="Building, mall, hotel, landmark or neighbourhood"
        onChange={(e) => {
          touched.current = true;
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
        className="w-full min-h-14 rounded-xl border border-border bg-card pl-12 pr-4 text-base shadow-[var(--shadow-card)] transition placeholder:text-muted-foreground/80 focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15"
      />
      {showPanel && (
        <ul id={listId} role="listbox" className="absolute z-[1000] mt-2 max-h-80 w-full overflow-auto rounded-xl border border-border bg-card p-1.5 shadow-[var(--shadow-raised)]">
          {state === "loading" && items.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">Searching…</li>}
          {state === "error" && <li className="px-3 py-3 text-sm text-danger">Search is unavailable right now. Please try again.</li>}
          {state === "done" && items.length === 0 && (
            <li className="px-3 py-3 text-sm text-muted-foreground">No match. Try a well-known nearby landmark, hotel or neighbourhood.</li>
          )}
          {items.map((p, i) => (
            <li
              key={`${p.kind}-${p.id}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p)}
              className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 ${i === active ? "bg-primary-soft" : "hover:bg-muted"}`}
            >
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">{p.kind === "facility" ? <SquareParking className="size-4" /> : <MapPin className="size-4" />}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold">{p.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{p.subtitle}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
