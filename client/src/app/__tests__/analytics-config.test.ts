import { describe, expect, it } from "bun:test";
import {
  normalizeClarityId,
  normalizeGoogleAnalyticsId,
  normalizeVerificationToken,
} from "../analytics-config";

describe("analytics and verification config normalization", () => {
  it("accepts valid GA4 measurement IDs and rejects injected or malformed values", () => {
    expect(normalizeGoogleAnalyticsId("G-ABC123DEF4")).toBe("G-ABC123DEF4");
    expect(normalizeGoogleAnalyticsId("  G-test1234  ")).toBe("G-test1234");
    expect(normalizeGoogleAnalyticsId("G-123456'); alert(1);//")).toBeNull();
    expect(normalizeGoogleAnalyticsId("UA-12345-1")).toBeNull();
    expect(normalizeGoogleAnalyticsId("")).toBeNull();
    expect(normalizeGoogleAnalyticsId(undefined)).toBeNull();
  });

  it("accepts valid Clarity IDs and rejects unsafe characters", () => {
    expect(normalizeClarityId("abcdefghij")).toBe("abcdefghij");
    expect(normalizeClarityId("abcd_1234-ef")).toBe("abcd_1234-ef");
    expect(normalizeClarityId('abcd"</script>')).toBeNull();
    expect(normalizeClarityId("abc")).toBeNull();
    expect(normalizeClarityId("")).toBeNull();
  });

  it("normalizes verification tokens and rejects unsafe content", () => {
    expect(normalizeVerificationToken(" google-site-token_123 ")).toBe("google-site-token_123");
    expect(normalizeVerificationToken('"><script>alert(1)</script>')).toBeNull();
    expect(normalizeVerificationToken("")).toBeNull();
    expect(normalizeVerificationToken(null)).toBeNull();
  });
});
