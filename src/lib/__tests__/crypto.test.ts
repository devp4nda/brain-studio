import { describe, expect, it } from "vitest";
import { decryptSession, encryptSession } from "../crypto";

const SECRET = "0123456789abcdef0123456789abcdef";

describe("AES-256-GCM session cookie encryption", () => {
  it("round-trips valid session payloads", () => {
    const token = encryptSession(
      { accessToken: "gho_example_token", login: "devp4nda", issuedAt: 1700000000 },
      SECRET
    );
    const decoded = decryptSession(token, SECRET);
    expect(decoded).toEqual({
      accessToken: "gho_example_token",
      login: "devp4nda",
      issuedAt: 1700000000,
    });
  });

  it("round-trips optional refresh token and expiration fields", () => {
    const token = encryptSession(
      {
        accessToken: "ghu_example_token",
        login: "devp4nda",
        issuedAt: 1700000000,
        expiresAt: 1700028800,
        refreshToken: "ghr_example_refresh",
        refreshExpiresAt: 1715000000,
      },
      SECRET
    );
    const decoded = decryptSession(token, SECRET);
    expect(decoded).toEqual({
      accessToken: "ghu_example_token",
      login: "devp4nda",
      issuedAt: 1700000000,
      expiresAt: 1700028800,
      refreshToken: "ghr_example_refresh",
      refreshExpiresAt: 1715000000,
    });
  });

  it("rejects tampered tokens or wrong secrets", () => {
    const token = encryptSession(
      { accessToken: "gho_example_token", login: "devp4nda", issuedAt: 1700000000 },
      SECRET
    );
    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${parts[2].slice(0, -2)}AA`;
    expect(decryptSession(tampered, SECRET)).toBeNull();
    expect(decryptSession(token, "wrong-secret-0123456789abcdef")).toBeNull();
  });
});
