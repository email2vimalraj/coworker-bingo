/** Submit rules for the player board (0019). Pure: no imports from the app. */
export const CARD_SIZE = 24;

export interface SubmitInput {
  /** Confirmed squares only (pending claims don't count). */
  confirmed: number;
  /** sessions.submit_requires_full_card; undefined (older server) is treated as off. */
  requiresFullCard: boolean | undefined;
}

export function canSubmit({ confirmed, requiresFullCard }: SubmitInput): boolean {
  return !requiresFullCard || confirmed >= CARD_SIZE;
}

/** Label shown under the disabled Submit button, or null when submitting is allowed. */
export function submitHint(input: SubmitInput): string | null {
  if (canSubmit(input)) return null;
  return `Fill all ${CARD_SIZE} squares to submit · ${Math.max(0, input.confirmed)}/${CARD_SIZE}`;
}
