import { describe, expect, it, vi } from 'vitest';

const warn = vi.hoisted(() => vi.fn());
vi.mock('electron', () => ({ powerMonitor: {} }));
vi.mock('electron-log', () => ({ default: { warn } }));

import { LIMIT_ZGLOSZENIA_MS, utworzZglaszanie } from './czatObecnosc';

describe('utworzZglaszanie', () => {
  it('reports how long the computer has been idle, only for somebody signed in', async () => {
    const zglos = vi.fn(async () => undefined);
    let email: string | null = null;
    const raz = utworzZglaszanie({ getEmail: async () => email, bezczynnosc: () => 42, zglos });
    await raz();
    expect(zglos).not.toHaveBeenCalled();
    email = 'a@example.test';
    await raz();
    expect(zglos).toHaveBeenCalledExactlyOnceWith(42);
  });

  it('does not pile reports up while one is on its way', async () => {
    let koniec = () => {};
    const zglos = vi.fn(() => new Promise<void>((ok) => (koniec = ok)));
    const raz = utworzZglaszanie({ getEmail: async () => 'a@example.test', bezczynnosc: () => 0, zglos });
    const pierwszy = raz();
    await raz();
    expect(zglos).toHaveBeenCalledTimes(1);
    koniec();
    await pierwszy;
    void raz();
    await vi.waitFor(() => expect(zglos).toHaveBeenCalledTimes(2));
  });

  it('does not wait forever for a request that never answers', async () => {
    vi.useFakeTimers();
    try {
      const zglos = vi.fn(() => new Promise<void>(() => {}));
      const raz = utworzZglaszanie({ getEmail: async () => 'a@example.test', bezczynnosc: () => 0, zglos });
      const wiszace = raz();
      await vi.advanceTimersByTimeAsync(LIMIT_ZGLOSZENIA_MS);
      await wiszace;
      void raz();
      await vi.advanceTimersByTimeAsync(0);
      expect(zglos).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('logs an outage once and goes on', async () => {
    warn.mockClear();
    let dziala = false;
    const zglos = vi.fn(async () => {
      if (!dziala) throw new Error('offline');
    });
    const raz = utworzZglaszanie({ getEmail: async () => 'a@example.test', bezczynnosc: () => 0, zglos });
    await raz();
    await raz();
    expect(warn).toHaveBeenCalledTimes(1);
    dziala = true;
    await raz();
    dziala = false;
    await raz();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
