/**
 * Which of a statement's text fields the bank cut off at its length limit.
 *
 * Every format stores the payer's name, address and the transfer title in fields
 * of a fixed length, and the bank drops whatever does not fit. A field filled to
 * its last character with no space there was cut in the middle of a token, and
 * what we read at its end may be the head of something longer: PKO BP's MT940
 * keeps 2 × 27 characters of name and address, so "…AL TESTOWA 103M43"
 * arrives as "…103M4". Each converter reports such fields as
 * `NormalizedTransaction.cutFields`; `apartmentAtCut` decides whether the
 * apartment number rests on one.
 *
 * Measured on the raw field, before any trimming: a field that ends in a space
 * was cut between two tokens, and trimming would make the same field look cut in
 * the middle of one. Only the shape of the format decides which field can lose
 * its continuation:
 *
 *  - a stream the bank re-chunks — one long text poured into equal slots, as
 *    PKO BP writes `~32`/`~33` — can only lose text past its last slot; a full
 *    slot in the middle is followed by the rest of the text in the next one.
 *    See `cutStream`.
 *  - a field kept line by line — the payer's bank's 35-character lines, as Alior
 *    writes `<27`…`<29` — loses text wherever a full line is not followed by
 *    another, because the payer's bank cut that line on its own form. See
 *    `cutLines`.
 */

/** One field as it reads in descBase / descOpt: the raw text, trimmed. */
function asRead(raw: string): string {
  return raw.trim();
}

/** True when the raw value fills `width` and its last character is not a space. */
export function fillsWidth(raw: string | null | undefined, width: number): boolean {
  const value = (raw ?? '').replace(/[\r\n]/g, '');
  return value.length >= width && /\S$/.test(value);
}

/** A single field of a known capacity: cut when it fills it. */
export function cutAtCapacity(raw: string | null | undefined, capacity: number): string[] {
  return fillsWidth(raw, capacity) ? [asRead(raw ?? '')] : [];
}

/**
 * The last slot of a re-chunked stream, when the bank filled it — the only slot
 * whose continuation can be lost.
 *
 * `slots` are the raw values in stream order (missing slots as undefined or ''),
 * `width` the capacity of the last one. A last slot too short to be looked up on
 * its own (PKO BP's title ends in a slot of 5) comes back with the slots before
 * it, until the tail holds `minTail` characters other than spaces — joined as the
 * parsers join them, each slot trimmed, so the tail is found in the text as read.
 */
export function cutStream(slots: Array<string | null | undefined>, width: number, minTail = 0): string[] {
  const last = slots[slots.length - 1];
  if (!fillsWidth(last, width)) return [];
  let tail = asRead(last ?? '');
  for (let i = slots.length - 2; i >= 0 && tail.replace(/\s/g, '').length < minTail; i--) {
    tail = asRead((slots[i] ?? '').replace(/[\r\n]/g, '')) + tail;
  }
  return [tail];
}

/**
 * The last non-empty slot of a re-chunked stream whose text reached `capacity`
 * characters in all — for a stream whose slot layout is not known well enough to
 * name its last slot's width, only the total its sender could send.
 *
 * Every title and every name-and-address field reaching us through ELIXIR is at
 * most 4 × 35 = 140 characters long (`ELIXIR_TEXT_CAPACITY`), whatever the
 * receiving bank's slots: a stream as long as that was cut by the payer's bank.
 */
export function cutStreamAtCapacity(slots: Array<string | null | undefined>, capacity: number): string[] {
  const present = slots.map((slot) => (slot ?? '').replace(/[\r\n]/g, '')).filter((slot) => slot.trim());
  const total = present.reduce((sum, slot) => sum + slot.length, 0);
  const last = present[present.length - 1];
  return last !== undefined && total >= capacity && /\S$/.test(last) ? [asRead(last)] : [];
}

/** The payer's bank sends a title or a name and address of at most 4 lines of 35. */
export const ELIXIR_TEXT_CAPACITY = 140;

/**
 * Every line of a line-kept field that fills its width with no following line
 * to carry the rest.
 *
 * `widths` is one width for all lines, or one per line.
 */
export function cutLines(lines: Array<string | null | undefined>, widths: number | number[]): string[] {
  const cut: string[] = [];
  lines.forEach((line, i) => {
    const width = Array.isArray(widths) ? widths[Math.min(i, widths.length - 1)] : widths;
    const next = lines[i + 1];
    if (fillsWidth(line, width) && !(next ?? '').trim()) cut.push(asRead(line ?? ''));
  });
  return cut;
}

/**
 * The raw subfields of a structured MT940 `:86:` — `~20…`, or `<20…` in the
 * dialects that use `<` — keyed by tag, untrimmed, with wrapped lines joined and
 * repeated tags concatenated, as the parsers read them.
 */
export function mt940RawSubfields(field86: string, separator: '~' | '<'): Map<string, string> {
  const combined = (field86 ?? '').replace(/\r/g, '').replace(/\n/g, '');
  const pattern = separator === '~' ? /~(?=\d\d)/ : /<(?=\d\d)/;
  const subfields = new Map<string, string>();
  for (const part of combined.split(pattern).slice(1)) {
    const tag = part.slice(0, 2);
    subfields.set(tag, (subfields.get(tag) ?? '') + part.slice(2));
  }
  return subfields;
}
