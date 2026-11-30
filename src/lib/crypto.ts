import crypto from "node:crypto";

export interface SessionPayload {
  accessToken: string;
  login: string;
  issuedAt: number;
  expiresAt?: number;
  refreshToken?: string;
  refreshExpiresAt?: number;
}

const ALGORITHM = "aes-256-gcm";

function deriveKey(secret: string): Buffer {
  if (!secret || secret.length < 16) {
    throw new Error("SESSION_SECRET must be set to at least 16 characters.");
  }
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

export function encryptSession(payload: SessionPayload, secret: string): string {
  const key = deriveKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptSession(token: string, secret: string): SessionPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = deriveKey(secret);
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const data = Buffer.from(dataB64, "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    const parsed = JSON.parse(decrypted.toString("utf8")) as Partial<SessionPayload>;
    if (
      typeof parsed.accessToken !== "string" ||
      typeof parsed.login !== "string" ||
      typeof parsed.issuedAt !== "number"
    ) {
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      login: parsed.login,
      issuedAt: parsed.issuedAt,
      ...(typeof parsed.expiresAt === "number" && Number.isFinite(parsed.expiresAt)
        ? { expiresAt: parsed.expiresAt }
        : {}),
      ...(typeof parsed.refreshToken === "string" && parsed.refreshToken.length > 0
        ? { refreshToken: parsed.refreshToken }
        : {}),
      ...(typeof parsed.refreshExpiresAt === "number" &&
      Number.isFinite(parsed.refreshExpiresAt)
        ? { refreshExpiresAt: parsed.refreshExpiresAt }
        : {}),
    };
  } catch {
    return null;
  }
}

export function generateOAuthState(): string {
  return crypto.randomBytes(24).toString("base64url");
}
