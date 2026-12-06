// The launch screen: it covers the window while each account's session is checked, so the login
// page only shows for an account that really needs it (SplashView in the macOS edition).

/** How long the launch screen shows at least, so it never just flashes. */
export const SPLASH_MINIMUM_MS = 1400;
/** After the login page settles, how long to wait for a signed-in session's username. */
export const LOGIN_REVEAL_DELAY_MS = 4000;
/** The longest the launch screen covers a login page that never settles (offline, slow network). */
export const LOGIN_REVEAL_FALLBACK_MS = 12000;

/** The launch screen's small fact, such as "6 columns · 2 accounts". */
export function splashFact(columns: number, accounts: number): string {
  const text = columns === 1 ? '1 column' : `${columns} columns`;
  return accounts > 1 ? `${text} · ${accounts} accounts` : text;
}
