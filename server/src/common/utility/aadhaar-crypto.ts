import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function loadKey(envName: string): Buffer {
  const hex = process.env[envName];
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error(
      `Missing or invalid ${envName}. Expected a 64-character hex string (32 bytes) in server/.env.`
    );
  }
  return Buffer.from(hex, "hex");
}

/**
 * Strips spaces/hyphens and validates that Aadhaar contains exactly 12 digits.
 * Never logs or echoes raw Aadhaar values in errors.
 */
export function normalizeAadhaar(input: string): string {
  const digits = String(input || "").replace(/[\s-]/g, "");
  if (!/^\d{12}$/.test(digits)) {
    throw new Error("Invalid Aadhaar format");
  }
  return digits;
}

/**
 * Encrypts a 12-digit Aadhaar number using AES-256-GCM.
 * Returns base64 payload formatted as: iv:authTag:ciphertext
 */
export function encryptAadhaar(input: string): string {
  const normalized = normalizeAadhaar(input);
  const key = loadKey("AADHAAR_ENCRYPTION_KEY");
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const ciphertext = Buffer.concat([
    cipher.update(normalized, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString("base64")}:${authTag.toString("base64")}:${ciphertext.toString("base64")}`;
}

export function decryptAadhaar(payload: string): string {
  const parts = String(payload || "").split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted Aadhaar payload");
  }

  const iv = Buffer.from(parts[0], "base64");
  const authTag = Buffer.from(parts[1], "base64");
  const ciphertext = Buffer.from(parts[2], "base64");
  const key = loadKey("AADHAAR_ENCRYPTION_KEY");
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return normalizeAadhaar(plaintext.toString("utf8"));
}

export function maskAadhaar(input: string | null | undefined): string | null {
  if (!input) {
    return null;
  }

  const digits = String(input).replace(/[\s-]/g, "");
  if (!/^\d{12}$/.test(digits)) {
    return null;
  }

  return `XXXX-XXXX-${digits.slice(-4)}`;
}

/**
 * Computes a keyed HMAC-SHA256 digest of a normalized Aadhaar number
 * for secure server-side lookup/matching without storing plaintext.
 */
export function hmacAadhaar(input: string): string {
  const normalized = normalizeAadhaar(input);
  const key = loadKey("AADHAAR_HMAC_KEY");
  return crypto.createHmac("sha256", key).update(normalized, "utf8").digest("hex");
}

/**
 * Constant-time comparison between a submitted Aadhaar and a stored HMAC hex string.
 */
export function verifyAadhaarHmac(
  submittedAadhaar: string,
  storedHmac: string | null | undefined
): boolean {
  if (!storedHmac || storedHmac.length !== 64) {
    return false;
  }
  try {
    const computed = Buffer.from(hmacAadhaar(submittedAadhaar), "hex");
    const stored = Buffer.from(storedHmac, "hex");
    if (computed.length !== stored.length) {
      return false;
    }
    return crypto.timingSafeEqual(computed, stored);
  } catch {
    return false;
  }
}

/**
 * Builds normalized display/matching name from first, optional middle, and last name.
 */
export function buildFullName(
  firstName: string,
  middleName: string | null | undefined,
  lastName: string
): string {
  return [firstName, middleName, lastName]
    .map((p) => (p || "").trim())
    .filter(Boolean)
    .join(" ");
}

/**
 * Normalizes a full name for safe case-insensitive / whitespace-insensitive comparison.
 */
export function normalizeName(name: string): string {
  return String(name || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}
