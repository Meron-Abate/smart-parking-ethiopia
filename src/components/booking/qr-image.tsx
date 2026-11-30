import qrcode from "qrcode-generator";

const QUIET_ZONE = 4; // modules of white border, as the QR standard requires for reliable scanning

/**
 * The ONLY place that turns an entry code into a QR picture. Draws an SVG from the module grid (no injected HTML).
 * Error correction "M" survives a scratched or glare-covered phone screen; type 0 picks the smallest size that fits.
 */
export function QrImage({ value, size, label }: { value: string; size: number; label: string }) {
  const qr = qrcode(0, "M");
  qr.addData(value, "Byte");
  qr.make();
  const n = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (qr.isDark(row, col)) path += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`;
    }
  }
  const total = n + QUIET_ZONE * 2;
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${total} ${total}`} shapeRendering="crispEdges">
      <rect width={total} height={total} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
