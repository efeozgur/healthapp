// Mock express-rate-limit so tests don't hit the strict 5/15min cap.
// The real limiter is exercised by the running container; tests focus on
// business logic (auth, scoping, validation, i18n).

jest.mock('express-rate-limit', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const passthrough = (_opts: unknown) => (_req: unknown, _res: unknown, next: (err?: unknown) => void) => next();
  const fn = passthrough as unknown as { (...args: unknown[]): unknown };
  (fn as { default?: unknown }).default = passthrough;
  return { __esModule: true, default: passthrough, rateLimit: passthrough };
});
