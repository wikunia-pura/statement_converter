import log from 'electron-log';
import type { CzatRozmowa } from '../shared/types';

/**
 * The red light on the app's icon (taskbar, Dock, tray): how much is unread at
 * the bell and in the chat together — the two red numbers of the sidebar.
 *
 * Counted here and not in the window, which stops asking the database while it
 * is hidden: exactly when the light is all the person sees. While the window
 * does ask, its reads are used and no second one is made.
 */

/** As often as the window reads the counter. */
const CO_ILE_MS = 20_000;
/** The window has read the list this recently: it is awake and will read it again itself. */
const OKNO_CZYTA_MS = CO_ILE_MS + 5_000;

export interface Nieprzeczytane {
  dzwonek: number;
  czat: number;
}

interface Zaleznosci {
  /** The mailbox signed in, or null: then nothing is unread. */
  getEmail: () => Promise<string | null>;
  getRozmowy: () => Promise<CzatRozmowa[]>;
  /** Unread notifications at the bell. */
  ileDzwonek: (email: string) => number;
  /** Called only when a number has changed. */
  pokaz: (ile: Nieprzeczytane) => void;
}

export class Lampka {
  private email = '';
  private rozmowy: CzatRozmowa[] = [];
  /** Last message read per conversation, ahead of what a list read a moment ago still says. */
  private widziane = new Map<number, number>();
  private numerOdczytu = 0;
  private oknoCzytaloO = 0;
  private pokazane: Nieprzeczytane = { dzwonek: 0, czat: 0 };
  private zepsute = false;

  constructor(private readonly z: Zaleznosci) {}

  start(): void {
    void this.odswiez();
    setInterval(() => void this.odswiez(Date.now() - this.oknoCzytaloO > OKNO_CZYTA_MS), CO_ILE_MS);
  }

  /** The list of conversations for the window; the light goes by it too. */
  async rozmowyDlaOkna(): Promise<CzatRozmowa[]> {
    this.oknoCzytaloO = Date.now();
    await this.ktoJest();
    return this.czytaj();
  }

  /** The person has read a conversation up to this message. */
  przeczytano(rozmowaId: number, wiadomoscId: number): void {
    this.widziane.set(rozmowaId, Math.max(wiadomoscId, this.widziane.get(rozmowaId) ?? 0));
    this.przelicz();
  }

  /** Counts again. `zCzatem` false = the bell alone, without asking the database. Never throws. */
  async odswiez(zCzatem = true): Promise<void> {
    try {
      await this.ktoJest();
      if (zCzatem && this.email) await this.czytaj();
      else this.przelicz();
      this.zepsute = false;
    } catch (error) {
      // Once per outage, not every round of it; the light stays as it was.
      if (!this.zepsute) log.warn('[LAMPKA] Unread not counted:', error instanceof Error ? error.message : error);
      this.zepsute = true;
    }
  }

  /** Another person (or nobody) at this computer: the last one's messages do not count. */
  private async ktoJest(): Promise<void> {
    const email = ((await this.z.getEmail()) ?? '').trim().toLowerCase();
    if (email === this.email) return;
    this.email = email;
    this.rozmowy = [];
    this.widziane.clear();
    this.numerOdczytu++; // a read still on its way was the last person's
    this.przelicz();
  }

  private async czytaj(): Promise<CzatRozmowa[]> {
    const numer = ++this.numerOdczytu;
    const rozmowy = await this.z.getRozmowy();
    if (numer === this.numerOdczytu) {
      this.rozmowy = rozmowy;
      this.przelicz();
    }
    return rozmowy;
  }

  private przelicz(): void {
    const dzwonek = this.email ? this.z.ileDzwonek(this.email) : 0;
    const czat = this.rozmowy
      .filter((r) => (r.ostatnia?.id ?? 0) > (this.widziane.get(r.id) ?? 0))
      .reduce((n, r) => n + r.nieprzeczytane, 0);
    if (dzwonek === this.pokazane.dzwonek && czat === this.pokazane.czat) return;
    this.pokazane = { dzwonek, czat };
    this.z.pokaz(this.pokazane);
  }
}
