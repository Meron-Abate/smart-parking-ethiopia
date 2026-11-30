import * as React from "react";
import { cn } from "@/lib/utils";

export const Card = ({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) => (
  <div className={cn("rounded-2xl border border-border/80 bg-card p-5 shadow-[var(--shadow-card)]", className)} {...p} />
);
