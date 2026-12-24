const GOOGLE_ANALYTICS_ID_PATTERN = /^G-[A-Za-z0-9]{4,32}$/;
const MICROSOFT_CLARITY_ID_PATTERN = /^[A-Za-z0-9_-]{4,64}$/;
const VERIFICATION_TOKEN_PATTERN = /^[A-Za-z0-9._-]{1,256}$/;

function normalizeStringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function normalizeGoogleAnalyticsId(value: unknown): string | null {
  const id = normalizeStringValue(value);
  return GOOGLE_ANALYTICS_ID_PATTERN.test(id) ? id : null;
}

export function normalizeClarityId(value: unknown): string | null {
  const id = normalizeStringValue(value);
  return MICROSOFT_CLARITY_ID_PATTERN.test(id) ? id : null;
}

export function normalizeVerificationToken(value: unknown): string | null {
  const token = normalizeStringValue(value);
  return VERIFICATION_TOKEN_PATTERN.test(token) ? token : null;
}
