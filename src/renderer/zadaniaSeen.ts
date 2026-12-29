/**
 * Which comment of each task THIS person has already looked at, kept on this
 * computer only (like the notifier's cursor): the board marks a card whose newest
 * comment — written by someone else — is past it. Nothing here is shared data, so
 * it is not part of the backup.
 */
export type SeenComments = Record<number, number>;

const keyFor = (email: string): string => `zadania.komentarzeSeen.${email.trim().toLowerCase()}`;

/** `null` = nothing stored yet for this person (the first visit: no baseline). */
export function loadSeenComments(email: string): SeenComments | null {
  try {
    const raw = window.localStorage.getItem(keyFor(email));
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const out: SeenComments = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'number' && Number.isFinite(value)) out[Number(id)] = value;
    }
    return out;
  } catch {
    return null;
  }
}

/**
 * One card's newest comment was read outside the board. Before the person's first
 * visit there is no baseline, and a map with this one card would make every other
 * card shout — the board then takes its own.
 */
export function markSeenComment(email: string, zadanieId: number, commentId: number): void {
  const seen = loadSeenComments(email);
  if (seen === null || (seen[zadanieId] ?? 0) >= commentId) return;
  saveSeenComments(email, { ...seen, [zadanieId]: commentId });
}

export function saveSeenComments(email: string, seen: SeenComments): void {
  try {
    window.localStorage.setItem(keyFor(email), JSON.stringify(seen));
  } catch {
    // Storage blocked or full: the marks simply come back next time.
  }
}
