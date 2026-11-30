export const RESERVATION_STATUS: Record<string, { text: string; cls: string }> = {
  PENDING_PAYMENT: { text: "Awaiting payment", cls: "bg-amber-50 text-amber-800 ring-amber-600/20" },
  CONFIRMED: { text: "Confirmed", cls: "bg-emerald-50 text-emerald-800 ring-emerald-600/20" },
  CHECKED_IN: { text: "Parked", cls: "bg-sky-50 text-sky-800 ring-sky-600/20" },
  ACTIVE: { text: "Parked", cls: "bg-sky-50 text-sky-800 ring-sky-600/20" },
  EXTENSION_PENDING: { text: "Extension pending", cls: "bg-amber-50 text-amber-800 ring-amber-600/20" },
  COMPLETED: { text: "Completed", cls: "bg-stone-100 text-stone-700 ring-stone-500/20" },
  CANCELLED: { text: "Cancelled", cls: "bg-stone-100 text-stone-700 ring-stone-500/20" },
  EXPIRED: { text: "Hold expired", cls: "bg-stone-100 text-stone-700 ring-stone-500/20" },
  NO_SHOW: { text: "No-show", cls: "bg-red-50 text-red-800 ring-red-600/20" },
  REFUND_PENDING: { text: "Refund pending", cls: "bg-amber-50 text-amber-800 ring-amber-600/20" },
  REFUNDED: { text: "Refunded", cls: "bg-stone-100 text-stone-700 ring-stone-500/20" },
};
