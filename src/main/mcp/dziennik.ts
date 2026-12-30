/**
 * What Claude changed, on whose order: one JSON line per write, kept on this
 * computer only — it quotes conversations and bank statements.
 */
import fs from 'fs';

export interface WpisDziennika {
  kiedy: string;
  kto: string;
  narzedzie: string;
  polecenie: string;
  argumenty: Record<string, unknown>;
  wynik: string;
  blad: boolean;
}

const MAX_LINII = 2000;
const MAX_WYNIK = 2000;

export class DziennikZapisow {
  constructor(
    private readonly plik: string,
    private readonly naBlad: (error: unknown) => void,
  ) {
    try {
      const linie = this.linie();
      if (linie.length > MAX_LINII) fs.writeFileSync(plik, linie.slice(-MAX_LINII).join('\n') + '\n', { mode: 0o600 });
    } catch (error: unknown) {
      naBlad(error);
    }
  }

  private linie(): string[] {
    return fs.existsSync(this.plik) ? fs.readFileSync(this.plik, 'utf8').split('\n').filter(Boolean) : [];
  }

  /** Never throws: the change is already made, and a full disk must not report it as failed. */
  dopisz(wpis: WpisDziennika): void {
    try {
      fs.appendFileSync(this.plik, JSON.stringify({ ...wpis, wynik: wpis.wynik.slice(0, MAX_WYNIK) }) + '\n', { mode: 0o600 });
    } catch (error: unknown) {
      this.naBlad(error);
    }
  }

  /** Newest first. */
  ostatnie(ile: number): WpisDziennika[] {
    try {
      return this.linie()
        .slice(-ile)
        .reverse()
        .flatMap((l) => {
          try {
            return [JSON.parse(l) as WpisDziennika];
          } catch {
            return [];
          }
        });
    } catch (error: unknown) {
      this.naBlad(error);
      return [];
    }
  }
}
