/**
 * Entry of the utility process that moves the cloud copies (see
 * main/archiwumPraca.ts). Started by main/archiwumWatek.ts; talks only through
 * `process.parentPort`. A job is `{ id, typ, zadanie }`; the answer is
 * `{ id, wynik }`, a download also sends `{ id, postep }` on the way. Nothing
 * here touches electron's main-process modules, the store or the log.
 */
import { pobierzPlik, wyslijPlik, ZadaniePobrania, ZadanieWysylki } from './archiwumPraca';

type Wiadomosc =
  | { id: number; typ: 'wyslij'; zadanie: ZadanieWysylki }
  | { id: number; typ: 'pobierz'; zadanie: ZadaniePobrania }
  | { id: number; typ: 'anuluj' };

const kontrolery = new Map<number, AbortController>();
const port = process.parentPort;

port.on('message', (event) => {
  const m = event.data as Wiadomosc;
  if (!m || typeof m.id !== 'number') return;
  if (m.typ === 'anuluj') {
    kontrolery.get(m.id)?.abort();
    return;
  }
  const kontroler = new AbortController();
  kontrolery.set(m.id, kontroler);
  void (async () => {
    try {
      const wynik =
        m.typ === 'wyslij'
          ? await wyslijPlik(m.zadanie, kontroler.signal)
          : await pobierzPlik(m.zadanie, (pobrane, razem) => port.postMessage({ id: m.id, postep: { pobrane, razem } }), kontroler.signal);
      port.postMessage({ id: m.id, wynik });
    } catch (error: unknown) {
      port.postMessage({
        id: m.id,
        wynik: { wynik: 'blad', status: 0, message: error instanceof Error ? error.message : String(error), siec: false },
      });
    } finally {
      kontrolery.delete(m.id);
    }
  })();
});
