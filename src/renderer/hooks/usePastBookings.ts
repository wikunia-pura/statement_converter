import { useCallback, useEffect, useRef } from 'react';
import type { PastBooking } from '../../shared/payer-history';

/** The longest a save waits for the files; past it the rule is saved without this check. */
const WAIT_MS = 8000;

/**
 * The community's past bookings for the rule forms. Reading starts when the form
 * opens (`active`), so that Save rarely waits; the returned function gives what is
 * known by then, or undefined when it could not be read in time.
 */
export function usePastBookings(
  adresName: string | null | undefined,
  active: boolean,
): () => Promise<PastBooking[] | undefined> {
  const pending = useRef<{ name: string; load: Promise<PastBooking[] | undefined> } | null>(null);

  const start = useCallback((): Promise<PastBooking[] | undefined> => {
    if (!adresName) return Promise.resolve(undefined);
    if (pending.current?.name === adresName) return pending.current.load;
    const load = window.electronAPI.rulePastBookings(adresName).then(
      (bookings) => bookings ?? undefined,
      () => undefined,
    );
    const entry = { name: adresName, load };
    pending.current = entry;
    // A failed read is tried again on the next save.
    void load.then((bookings) => {
      if (!bookings && pending.current === entry) pending.current = null;
    });
    return load;
  }, [adresName]);

  useEffect(() => {
    if (active) void start();
  }, [active, start]);

  return useCallback(async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), WAIT_MS); });
    try {
      return await Promise.race([start(), late]);
    } finally {
      clearTimeout(timer);
    }
  }, [start]);
}
