/**
 * Accepts a post-sign-in destination only when it is a path on this site, so a crafted
 * link like /sign-in?next=https://evil.example cannot send people elsewhere.
 */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || next.length > 512) return null;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return null;
  if (/[\u0000-\u001f]/.test(next)) return null;
  // The auth pages themselves are never a useful destination
  if (/^(\/en)?\/(sign-in|sign-up|verify-email|forgot-password|reset-password)(\/|\?|$)/.test(next)) return null;
  return next;
}
