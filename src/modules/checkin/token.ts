import { createHash, randomBytes } from "node:crypto";

/**
 * Entry codes shown to the driver as a QR. Only the SHA-256 hash is stored, so a database leak cannot be turned into
 * working codes. The prefix lets the scanner tell our codes from any other QR it is pointed at.
 */
export const ENTRY_CODE_PREFIX = "SPQ1.";

export const newEntryCode = (): string => ENTRY_CODE_PREFIX + randomBytes(24).toString("base64url");

export const hashEntryCode = (code: string): string => createHash("sha256").update(code.trim()).digest("hex");

export const looksLikeEntryCode = (s: string): boolean => /^SPQ1\.[A-Za-z0-9_-]{32}$/.test(s.trim());
