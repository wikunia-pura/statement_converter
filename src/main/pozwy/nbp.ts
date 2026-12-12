/**
 * The statutory interest rates for Pozwy sądowe, from NBP's own published files —
 * the archive of every base-rate change since 1998 and the current rates (the
 * newest change may reach the current file first). Both are plain XML on NBP's
 * static server; no key, no API contract beyond the file's shape, which
 * `parsujStopyNbp` checks before anything is believed (a moved file answers 200
 * with an HTML page).
 *
 * A failure is thrown, never papered over: the renderer stops the computation
 * and asks the user whether the stored table may be used instead.
 */
import { net } from 'electron';
import log from 'electron-log';
import { AppError } from '../../shared/app-errors';
import { PozwyStawka, parsujStopyNbp, stawkiUstawowe } from '../../shared/pozwy';

const ARCHIWUM = 'https://static.nbp.pl/dane/stopy/stopy_procentowe_archiwum.xml';
const BIEZACE = 'https://static.nbp.pl/dane/stopy/stopy_procentowe.xml';
const LIMIT_MS = 15_000;

async function pobierz(url: string): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LIMIT_MS);
  try {
    // net.fetch goes through Chromium's network stack, so the system proxy applies.
    const res = await net.fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/xml,text/xml' } });
    if (!res.ok) throw new AppError('nbpUnavailable', { detail: `HTTP ${res.status}` });
    return await res.text();
  } catch (error: unknown) {
    if (error instanceof AppError) throw error;
    const detail = ctrl.signal.aborted ? `brak odpowiedzi w ${LIMIT_MS / 1000} s` : error instanceof Error ? error.message : String(error);
    throw new AppError('nbpUnavailable', { detail });
  } finally {
    clearTimeout(timer);
  }
}

/** The statutory rate's periods from 1 January 2016, as NBP's files give them now. */
export async function pobierzStawkiNbp(): Promise<PozwyStawka[]> {
  const [archiwum, biezace] = await Promise.all([pobierz(ARCHIWUM), pobierz(BIEZACE)]);
  const stopyArchiwum = parsujStopyNbp(archiwum);
  if (!stopyArchiwum) throw new AppError('nbpNotRecognized');
  // The current file only adds a change the archive may not carry yet; its shape is checked the same way.
  const stopyBiezace = parsujStopyNbp(biezace) ?? [];
  const wszystkie = new Map(stopyArchiwum.map((s) => [s.obowiazujeOd, s] as const));
  for (const s of stopyBiezace) if (!wszystkie.has(s.obowiazujeOd)) wszystkie.set(s.obowiazujeOd, s);
  const stawki = stawkiUstawowe([...wszystkie.values()]);
  if (stawki.length === 0) throw new AppError('nbpNotRecognized');
  log.info(`[POZWY] NBP: ${stawki.length} statutory-rate periods, latest from ${stawki[stawki.length - 1].obowiazujeOd}`);
  return stawki;
}
