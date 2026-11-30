/**
 * The ONLY place that turns an entry code into a QR picture. Rendering a QR needs an encoder library, which has not been
 * chosen yet, so for now this shows the code as text (the attendant's scan box also accepts it pasted or typed).
 * To finish: add the encoder and render an <svg>/<canvas> here; nothing else changes.
 */
export function QrImage({ value, size, label }: { value: string; size: number; label: string }) {
  return (
    <div role="img" aria-label={label} style={{ width: size }} className="flex flex-col items-center justify-center gap-1 border border-dashed border-emerald-400 p-2 text-center">
      <span className="text-[11px] text-emerald-900">QR picture coming soon. Code:</span>
      <code className="break-all font-mono text-[11px] leading-tight text-emerald-950 select-all">{value}</code>
    </div>
  );
}
