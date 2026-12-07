/**
 * The end-to-end sign-in link (`libras://e2e-sign-in`) signs in Members who
 * have never seen the onboarding tour, so without this every flow would land
 * on Home under the tour. The link calls `skipTourForNextSignIn()` unless it
 * carries `tour=1`; the tour provider takes the flag once for the Member who
 * signs in next and marks their tour completed instead of showing it.
 */
let skipNext = false;

/** Called by the end-to-end sign-in screen before it signs in. */
export function skipTourForNextSignIn(): void {
  skipNext = true;
}

/** True once after `skipTourForNextSignIn()`; the tour provider calls it when a Member signs in. */
export function takeTourSkip(): boolean {
  const skip = skipNext;
  skipNext = false;
  return skip;
}
