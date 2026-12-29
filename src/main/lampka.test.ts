import { describe, expect, it, vi } from 'vitest';

const warn = vi.hoisted(() => vi.fn());
vi.mock('electron-log', () => ({ default: { warn } }));

import type { CzatRozmowa } from '../shared/types';
import { Lampka } from './lampka';

const rozmowa = (id: number, nieprzeczytane: number, ostatniaId = 10): CzatRozmowa => ({
  id,
  rodzaj: 'grupa',
  nazwa: '',
  uczestnicy: [],
  createdAt: '',
  ostatnia: { id: ostatniaId, autorEmail: 'b@example.test', tresc: '', createdAt: '' },
  nieprzeczytane,
});

function zestaw() {
  const stan = { email: 'a@example.test' as string | null, dzwonek: 0, rozmowy: [] as CzatRozmowa[] };
  const pokaz = vi.fn();
  const getRozmowy = vi.fn(async () => stan.rozmowy);
  const lampka = new Lampka({
    getEmail: async () => stan.email,
    getRozmowy,
    ileDzwonek: () => stan.dzwonek,
    pokaz,
  });
  return { stan, pokaz, getRozmowy, lampka };
}

describe('Lampka', () => {
  it('counts the bell and the chat, and speaks up only when a number changes', async () => {
    const { stan, pokaz, lampka } = zestaw();
    await lampka.odswiez();
    expect(pokaz).not.toHaveBeenCalled();
    stan.dzwonek = 2;
    stan.rozmowy = [rozmowa(1, 3), rozmowa(2, 1)];
    await lampka.odswiez();
    await lampka.odswiez();
    expect(pokaz).toHaveBeenCalledExactlyOnceWith({ dzwonek: 2, czat: 4 });
  });

  it('goes out once a conversation is read, until something newer comes', async () => {
    const { stan, pokaz, lampka } = zestaw();
    stan.rozmowy = [rozmowa(1, 3, 10)];
    await lampka.odswiez();
    lampka.przeczytano(1, 10);
    expect(pokaz).toHaveBeenLastCalledWith({ dzwonek: 0, czat: 0 });
    await lampka.odswiez(); // the list read a moment ago still says 3
    expect(pokaz).toHaveBeenCalledTimes(2);
    stan.rozmowy = [rozmowa(1, 1, 11)];
    await lampka.odswiez();
    expect(pokaz).toHaveBeenLastCalledWith({ dzwonek: 0, czat: 1 });
  });

  it('is out with nobody signed in, also when a read was still on its way', async () => {
    const { stan, pokaz, getRozmowy, lampka } = zestaw();
    stan.dzwonek = 1;
    stan.rozmowy = [rozmowa(1, 3)];
    await lampka.odswiez();
    let oddaj = (_: CzatRozmowa[]) => {};
    getRozmowy.mockImplementationOnce(() => new Promise((ok) => (oddaj = ok)));
    const wDrodze = lampka.odswiez();
    await vi.waitFor(() => expect(getRozmowy).toHaveBeenCalledTimes(2));
    stan.email = null;
    await lampka.odswiez();
    oddaj([rozmowa(1, 5)]);
    await wDrodze;
    expect(pokaz).toHaveBeenLastCalledWith({ dzwonek: 0, czat: 0 });
    expect(getRozmowy).toHaveBeenCalledTimes(2);
  });

  it('stays as it was while the database does not answer, and logs it once', async () => {
    const { stan, pokaz, getRozmowy, lampka } = zestaw();
    stan.rozmowy = [rozmowa(1, 3)];
    await lampka.odswiez();
    getRozmowy.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    await lampka.odswiez();
    await lampka.odswiez();
    expect(pokaz).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('asks the database itself only while the window does not', async () => {
    vi.useFakeTimers();
    try {
      const { getRozmowy, lampka } = zestaw();
      lampka.start();
      await vi.advanceTimersByTimeAsync(0);
      expect(getRozmowy).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(15_000);
      await lampka.rozmowyDlaOkna();
      await vi.advanceTimersByTimeAsync(5_000); // tick at 20 s: the window has just read
      expect(getRozmowy).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(60_000); // hidden: ticks at 40 (window's read 25 s old), 60 and 80 s
      expect(getRozmowy).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });
});
