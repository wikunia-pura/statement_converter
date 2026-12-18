/**
 * Entry of the utility process that reads the shared mailbox (see
 * main/poczta/imapPraca.ts). Started by main/pocztaWatek.ts; talks only through
 * `process.parentPort`. A job is `{ id, typ, zadanie }`; the answer is
 * `{ id, wynik }`. Nothing here touches electron's main-process modules, the
 * store or the log — the credentials arrive with each job and are not kept.
 */
import { pobierzOryginal, pobierzZalacznik, skanuj, testuj, opisBledu } from './poczta/imapPraca';
import type { ImapKonfig, ZadanieOryginalu, ZadanieSkanu, ZadanieZalacznika } from './poczta/imapPraca';

export type ZlecenieImap =
  | { id: number; typ: 'skanuj'; zadanie: ZadanieSkanu }
  | { id: number; typ: 'oryginal'; zadanie: ZadanieOryginalu }
  | { id: number; typ: 'zalacznik'; zadanie: ZadanieZalacznika }
  | { id: number; typ: 'testuj'; zadanie: ImapKonfig };

const port = process.parentPort;

port.on('message', (event) => {
  const m = event.data as ZlecenieImap;
  if (!m || typeof m.id !== 'number') return;
  void (async () => {
    try {
      const wynik =
        m.typ === 'skanuj'
          ? await skanuj(m.zadanie)
          : m.typ === 'oryginal'
            ? await pobierzOryginal(m.zadanie)
            : m.typ === 'zalacznik'
              ? await pobierzZalacznik(m.zadanie)
              : await testuj(m.zadanie);
      port.postMessage({ id: m.id, wynik });
    } catch (error: unknown) {
      port.postMessage({ id: m.id, wynik: opisBledu(error) });
    }
  })();
});
