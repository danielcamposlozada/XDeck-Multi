// When a column's page counts as failed, and what its error card says.

/** net::ERR_ABORTED: a navigation that was cancelled or replaced, not a failure. */
const ERR_ABORTED = -3;

/** Only the main frame failing breaks a column; a cancelled navigation doesn't. */
export function isLoadFailure(errorCode: number, isMainFrame: boolean): boolean {
  return isMainFrame && errorCode !== 0 && errorCode !== ERR_ABORTED;
}

/** The same wording WebKit uses on the Mac for the usual network errors. */
const DESCRIPTIONS: Readonly<Record<number, string>> = {
  [-7]: 'The request timed out.', // ERR_TIMED_OUT
  [-21]: 'The network connection was lost.', // ERR_NETWORK_CHANGED
  [-100]: 'The network connection was lost.', // ERR_CONNECTION_CLOSED
  [-101]: 'The network connection was lost.', // ERR_CONNECTION_RESET
  [-102]: 'Could not connect to the server.', // ERR_CONNECTION_REFUSED
  [-104]: 'Could not connect to the server.', // ERR_CONNECTION_FAILED
  [-105]: 'A server with the specified hostname could not be found.', // ERR_NAME_NOT_RESOLVED
  [-106]: 'The Internet connection appears to be offline.', // ERR_INTERNET_DISCONNECTED
  [-109]: 'Could not connect to the server.', // ERR_ADDRESS_UNREACHABLE
  [-118]: 'The request timed out.', // ERR_CONNECTION_TIMED_OUT
  [-137]: 'A server with the specified hostname could not be found.', // ERR_NAME_RESOLUTION_FAILED
  [-312]: 'Not allowed to use restricted network port.', // ERR_UNSAFE_PORT
};

/** A short description for the error card: a sentence for common errors, Chromium's name otherwise. */
export function loadErrorText(errorCode: number, description: string): string {
  return DESCRIPTIONS[errorCode] ?? (description.trim() === '' ? `Error ${errorCode}` : description.trim());
}

/** A column whose page process died reloads on its own at most once in this long. */
export const AUTO_RECOVERY_WINDOW_MS = 60_000;

/**
 * Whether a column whose page process died (or was killed to free memory) reloads by itself, or
 * shows the "This column stopped" card: only if it hasn't already recovered on its own in the
 * last minute, so a page that keeps crashing doesn't reload forever.
 */
export function shouldAutoRecover(lastRecoveryAt: number | null, now: number): boolean {
  return lastRecoveryAt === null || now - lastRecoveryAt >= AUTO_RECOVERY_WINDOW_MS;
}
