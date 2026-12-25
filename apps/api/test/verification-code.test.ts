import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CODE_LIFETIME_MS, MAX_FAILED_ATTEMPTS, checkVerificationCode, issueCode } from "../src/members/verification-code.ts";

describe("checkVerificationCode", () => {
  const now = new Date("2026-12-25T08:00:00.000Z");
  const expiresAt = new Date(now.getTime() + CODE_LIFETIME_MS);

  it("returns matched when the code matches before expiry and below the attempt limit", () => {
    const issued = issueCode();
    const result = checkVerificationCode(
      { salt: issued.salt, hash: issued.hash, expiresAt, failedAttempts: MAX_FAILED_ATTEMPTS - 1 },
      issued.code,
      now,
    );
    assert.equal(result, "matched");
  });

  it("returns too_many_attempts at or above MAX_FAILED_ATTEMPTS, even if expired or matching", () => {
    const issued = issueCode();
    assert.equal(
      checkVerificationCode(
        { salt: issued.salt, hash: issued.hash, expiresAt: now, failedAttempts: MAX_FAILED_ATTEMPTS },
        issued.code,
        now,
      ),
      "too_many_attempts",
    );
    assert.equal(
      checkVerificationCode(
        { salt: issued.salt, hash: issued.hash, expiresAt, failedAttempts: MAX_FAILED_ATTEMPTS + 1 },
        "000000",
        now,
      ),
      "too_many_attempts",
    );
  });

  it("returns expired when now is equal to or after expiresAt, including placeholder rows", () => {
    const issued = issueCode();
    assert.equal(
      checkVerificationCode({ salt: issued.salt, hash: issued.hash, expiresAt: now, failedAttempts: 0 }, issued.code, now),
      "expired",
    );
    assert.equal(
      checkVerificationCode(
        { salt: issued.salt, hash: issued.hash, expiresAt: new Date(now.getTime() - 1), failedAttempts: 0 },
        issued.code,
        now,
      ),
      "expired",
    );
    assert.equal(
      checkVerificationCode({ salt: null, hash: null, expiresAt: now, failedAttempts: 0 }, "123456", now),
      "expired",
    );
  });

  it("returns mismatch for a wrong code or a placeholder row with null salt or hash", () => {
    const issued = issueCode();
    const wrong = issued.code === "000000" ? "000001" : "000000";
    assert.equal(
      checkVerificationCode({ salt: issued.salt, hash: issued.hash, expiresAt, failedAttempts: 0 }, wrong, now),
      "mismatch",
    );
    assert.equal(
      checkVerificationCode({ salt: null, hash: null, expiresAt, failedAttempts: 0 }, "123456", now),
      "mismatch",
    );
    assert.equal(
      checkVerificationCode({ salt: issued.salt, hash: null, expiresAt, failedAttempts: 0 }, issued.code, now),
      "mismatch",
    );
    assert.equal(
      checkVerificationCode({ salt: null, hash: issued.hash, expiresAt, failedAttempts: 0 }, issued.code, now),
      "mismatch",
    );
  });
});
