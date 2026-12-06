/** A failed transport or a temporary server error is not an explicit sign-out. */
export default function isRecoverableSessionError(error: unknown): boolean {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return !status || status === 408 || status === 425 || status === 429 || status >= 500;
}
