import type { MentionSegment, MentionValue } from './components/MentionEditor';

/**
 * Comments typed but not added yet: closing the card, going to another view or
 * restarting the app must not lose them. Kept per person on this computer only
 * (like `zadaniaSeen.ts`) — a draft is nobody else's business until it is sent,
 * so it is not shared data and not part of the backup.
 */
export interface MiejsceSzkicu {
  email: string;
  /** Task and mail ids are counted separately, so the id alone would mix them up. */
  rodzaj: 'zadanie' | 'poczta';
  id: number;
}

type Zapisany = MentionValue & { at: number };

/** Drafts of deleted tasks have no one to clean them up; the oldest go first. */
export const MAKS_SZKICOW = 200;
const ZMIANA = 'szkic-komentarza:zmiana';

const keyFor = (email: string): string => `zadania.szkiceKomentarzy.${email.trim().toLowerCase()}`;
const wpisFor = (m: MiejsceSzkicu): string => `${m.rodzaj}:${m.id}`;

const teksty = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/** `undefined` = nothing usable stored: the box then finds the tags in the text. */
function kawalki(v: unknown): MentionSegment[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const dobre = v.every(
    (x) => typeof x === 'string' || (typeof x?.email === 'string' && typeof x?.label === 'string'),
  );
  return dobre ? (v as MentionSegment[]) : undefined;
}

function wczytajWszystkie(email: string): Record<string, Zapisany> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(keyFor(email)) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, Zapisany> = {};
    for (const [wpis, value] of Object.entries(parsed as Record<string, Partial<Zapisany> | null>)) {
      if (typeof value?.text !== 'string' || !value.text.trim()) continue;
      out[wpis] = {
        text: value.text,
        mentions: teksty(value.mentions),
        segments: kawalki(value.segments),
        at: typeof value.at === 'number' ? value.at : 0,
      };
    }
    return out;
  } catch {
    return {};
  }
}

function zapiszWszystkie(m: MiejsceSzkicu, szkice: Record<string, Zapisany>): void {
  const najnowsze = Object.entries(szkice)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, MAKS_SZKICOW);
  try {
    window.localStorage.setItem(keyFor(m.email), JSON.stringify(Object.fromEntries(najnowsze)));
  } catch {
    // Storage blocked or full: the text then lives only as long as its box.
    return;
  }
  window.dispatchEvent(new CustomEvent(ZMIANA, { detail: { email: m.email, wpis: wpisFor(m) } }));
}

export function wczytajSzkic(m: MiejsceSzkicu): MentionValue | null {
  const zapisany = m.email.trim() ? wczytajWszystkie(m.email)[wpisFor(m)] : undefined;
  return zapisany ? { text: zapisany.text, mentions: zapisany.mentions, segments: zapisany.segments } : null;
}

/** An emptied box has no draft. */
export function zapiszSzkic(m: MiejsceSzkicu, { text, mentions, segments }: MentionValue): void {
  if (!m.email.trim()) return;
  const szkice = wczytajWszystkie(m.email);
  const byl = szkice[wpisFor(m)];
  if (!text.trim()) {
    if (!byl) return;
    delete szkice[wpisFor(m)];
  } else {
    if (byl?.text === text && JSON.stringify(byl.segments) === JSON.stringify(segments)) return;
    szkice[wpisFor(m)] = { text, mentions, segments, at: Date.now() };
  }
  zapiszWszystkie(m, szkice);
}

/** The comment was added. Only its own text goes: something else may have been typed in the meantime. */
export function usunWyslanySzkic(m: MiejsceSzkicu, wyslany: string): void {
  if (wczytajSzkic(m)?.text === wyslany) zapiszSzkic(m, { text: '', mentions: [] });
}

/** The same conversation can be open twice (the task's window and its card): both boxes show one draft. */
export function naZmianeSzkicu(m: MiejsceSzkicu, odbierz: () => void): () => void {
  const handler = (e: Event) => {
    const { email, wpis } = (e as CustomEvent<{ email: string; wpis: string }>).detail;
    if (keyFor(email) === keyFor(m.email) && wpis === wpisFor(m)) odbierz();
  };
  window.addEventListener(ZMIANA, handler);
  return () => window.removeEventListener(ZMIANA, handler);
}
