import { EventEmitter } from 'events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

class FakeProces extends EventEmitter {
  wyslane: Array<{ id: number; typ: string; zadanie: unknown }> = [];
  zabity = false;
  postMessage(m: { id: number; typ: string; zadanie: unknown }) {
    this.wyslane.push(m);
  }
  kill() {
    this.zabity = true;
    queueMicrotask(() => this.emit('exit', null));
    return true;
  }
}

const procesy: FakeProces[] = [];
const skanujInline = vi.fn(async (_zadanie: unknown) => ({ ok: true, inline: true }));

vi.mock('electron', () => ({
  utilityProcess: {
    fork: () => {
      const p = new FakeProces();
      procesy.push(p);
      return p;
    },
  },
}));
vi.mock('electron-log', () => ({ default: { info() {}, warn() {}, error() {}, debug() {} } }));
vi.mock('./poczta/imapPraca', () => ({
  skanuj: (z: unknown) => skanujInline(z),
  pobierzOryginal: vi.fn(),
  pobierzZalacznik: vi.fn(),
  testuj: vi.fn(),
}));

const zadanie = {
  konfig: { host: 'h', port: 993, secure: true, user: 'u', pass: 'p' },
  uidvalidityZnane: 1,
  ostatniUid: 10,
  odDaty: '2026-12-01',
  limit: 20,
  wlasneAdresy: [],
};

describe('pocztaWatek', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    procesy.length = 0;
    skanujInline.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('ends a process that does not answer in time, and runs the jobs it held inline without the PDFs', async () => {
    const { pocztaWatek } = await import('./pocztaWatek');
    const pierwszy = pocztaWatek.skanuj(zadanie);
    // A second job sent a minute later, still waiting when the first one times out.
    await vi.advanceTimersByTimeAsync(60_000);
    const drugi = pocztaWatek.skanuj(zadanie);
    expect(procesy).toHaveLength(1);
    expect(procesy[0].wyslane).toHaveLength(2);

    await vi.advanceTimersByTimeAsync(4 * 60_000);
    await expect(pierwszy).resolves.toEqual({ ok: false, kod: 'siec', blad: 'Timeout' });
    expect(procesy[0].zabity).toBe(true);

    await expect(drugi).resolves.toEqual({ ok: true, inline: true });
    expect(skanujInline).toHaveBeenCalledTimes(1);
    expect(skanujInline.mock.calls[0][0]).toMatchObject({ bezPdf: true, ostatniUid: 10 });

    // The next job gets a fresh process.
    void pocztaWatek.skanuj(zadanie);
    expect(procesy).toHaveLength(2);
  });

  it('passes the answer of a live process through untouched', async () => {
    const { pocztaWatek } = await import('./pocztaWatek');
    const wynik = pocztaWatek.skanuj(zadanie);
    const { id } = procesy[0].wyslane[0];
    procesy[0].emit('message', { id, wynik: { ok: true, z: 'procesu' } });
    await expect(wynik).resolves.toEqual({ ok: true, z: 'procesu' });
    expect(procesy[0].zabity).toBe(false);
    expect(procesy[0].wyslane[0].zadanie).not.toHaveProperty('bezPdf');
  });
});
