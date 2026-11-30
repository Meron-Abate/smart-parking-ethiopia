"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/**
 * Camera QR scanning with the browser's built-in BarcodeDetector (Chrome/Edge on Android, ChromeOS and macOS; not
 * Windows desktop or iOS Safari). No library. Where it isn't available the button is hidden and the attendant uses the
 * text box, which also works with USB/Bluetooth handheld scanners (they type the code and press Enter).
 */
interface Detector { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> }
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

export const cameraScanSupported = (): boolean =>
  typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;

export function CameraScanner({ onResult, onClose }: { onResult: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    const stop = () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
    (async () => {
      try {
        const Ctor = (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector;
        const detector = new Ctor({ formats: ["qr_code"] });
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped || !video.current) return stop();
        video.current.srcObject = stream;
        await video.current.play();
        timer = setInterval(async () => {
          if (!video.current || video.current.readyState < 2) return;
          const found = await detector.detect(video.current).catch(() => []);
          const text = found[0]?.rawValue;
          if (text) {
            stop();
            onResult(text);
          }
        }, 300);
      } catch {
        setErr("Could not open the camera. Allow camera access, or type the reference instead.");
      }
    })();
    return stop;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="mt-2 space-y-2">
      <video ref={video} className="w-full max-w-sm rounded-md bg-black" muted playsInline aria-label="Camera view for scanning the entry QR code" />
      {err && <p role="alert" className="text-sm text-red-900">{err}</p>}
      <Button type="button" variant="ghost" onClick={onClose}>Stop scanning</Button>
    </div>
  );
}
