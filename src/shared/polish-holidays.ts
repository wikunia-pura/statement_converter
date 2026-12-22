/**
 * Polish public holidays and banking days — one calendar for every module that
 * needs to know when a bank or an office is closed (ZUS due dates, statement
 * coverage on the Pulpit).
 */

const pad2 = (n: number): string => String(n).padStart(2, '0');

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + n));
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

/** Easter Sunday (Gregorian, anonymous algorithm), `YYYY-MM-DD`. */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

const holidayCache = new Map<number, ReadonlySet<string>>();

/** Polish public holidays of a year, `YYYY-MM-DD` (Christmas Eve since 2025). */
export function polishHolidays(year: number): ReadonlySet<string> {
  const cached = holidayCache.get(year);
  if (cached) return cached;
  const easter = easterSunday(year);
  const fixed = ['01-01', '01-06', '05-01', '05-03', '08-15', '11-01', '11-11', '12-25', '12-26', ...(year >= 2025 ? ['12-24'] : [])];
  const out = new Set([
    ...fixed.map((d) => `${year}-${d}`),
    easter,
    addDays(easter, 1), // Easter Monday
    addDays(easter, 49), // Pentecost (a Sunday, listed for completeness)
    addDays(easter, 60), // Corpus Christi
  ]);
  holidayCache.set(year, out);
  return out;
}

/** A Saturday, a Sunday or a public holiday — a day banks post nothing on. */
export function isNonBankingDay(iso: string): boolean {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return weekday === 0 || weekday === 6 || polishHolidays(y).has(iso.slice(0, 10));
}
