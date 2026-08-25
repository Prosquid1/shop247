type RateRecord = { count: number; resetAt: number };

const globalRateState = globalThis as typeof globalThis & {
  shopRateLimits?: Map<string, RateRecord>;
};

export function requestIp(request: Request) {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export function checkRateLimit(
  key: string,
  maximum: number,
  windowMs: number,
) {
  const state = (globalRateState.shopRateLimits ??= new Map());
  const now = Date.now();
  const current = state.get(key);
  if (!current || current.resetAt <= now) {
    state.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  current.count += 1;
  return {
    allowed: current.count <= maximum,
    retryAfterSeconds: Math.ceil((current.resetAt - now) / 1000),
  };
}
