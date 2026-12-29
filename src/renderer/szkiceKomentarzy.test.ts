import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAKS_SZKICOW,
  MiejsceSzkicu,
  naZmianeSzkicu,
  usunWyslanySzkic,
  wczytajSzkic,
  zapiszSzkic,
} from './szkiceKomentarzy';

const zadanie = (id: number, email = 'anna@example.com'): MiejsceSzkicu => ({ email, rodzaj: 'zadanie', id });
const tekst = (text: string) => ({ text, mentions: [], segments: [text] });

describe('comment drafts', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    const okno = Object.assign(new EventTarget(), {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    });
    vi.stubGlobal('window', okno);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives back the text with its tags', () => {
    const szkic = {
      text: 'Hej @Janowi, sprawdź\nproszę ',
      mentions: ['jan@example.com'],
      segments: ['Hej ', { email: 'jan@example.com', label: 'Jan' }, 'owi, sprawdź\nproszę '],
    };
    zapiszSzkic(zadanie(12), szkic);
    expect(wczytajSzkic(zadanie(12))).toEqual(szkic);
  });

  it('keeps tasks, mails and people apart', () => {
    zapiszSzkic(zadanie(12), tekst('zadanie'));
    zapiszSzkic({ ...zadanie(12), rodzaj: 'poczta' }, tekst('mail'));
    expect(wczytajSzkic(zadanie(12))?.text).toBe('zadanie');
    expect(wczytajSzkic({ ...zadanie(12), rodzaj: 'poczta' })?.text).toBe('mail');
    expect(wczytajSzkic(zadanie(13))).toBeNull();
    expect(wczytajSzkic(zadanie(12, 'ewa@example.com'))).toBeNull();
    expect(wczytajSzkic(zadanie(12, ' Anna@Example.com '))?.text).toBe('zadanie');
  });

  it('forgets an emptied box', () => {
    zapiszSzkic(zadanie(12), tekst('coś'));
    zapiszSzkic(zadanie(12), tekst(' \n'));
    expect(wczytajSzkic(zadanie(12))).toBeNull();
  });

  it('drops only the text that was sent', () => {
    zapiszSzkic(zadanie(12), tekst('pierwszy'));
    usunWyslanySzkic(zadanie(12), 'pierwszy');
    expect(wczytajSzkic(zadanie(12))).toBeNull();
    zapiszSzkic(zadanie(12), tekst('drugi'));
    usunWyslanySzkic(zadanie(12), 'pierwszy');
    expect(wczytajSzkic(zadanie(12))?.text).toBe('drugi');
  });

  it('tells the other box about a change, but not about the same text again', () => {
    const odbierz = vi.fn();
    const stop = naZmianeSzkicu(zadanie(12), odbierz);
    zapiszSzkic(zadanie(12), tekst('a'));
    zapiszSzkic(zadanie(12), tekst('a'));
    zapiszSzkic(zadanie(13), tekst('b'));
    expect(odbierz).toHaveBeenCalledTimes(1);
    stop();
    zapiszSzkic(zadanie(12), tekst('c'));
    expect(odbierz).toHaveBeenCalledTimes(1);
  });

  it('lets the oldest go past the limit', () => {
    vi.useFakeTimers();
    for (let id = 1; id <= MAKS_SZKICOW + 1; id++) {
      vi.setSystemTime(id * 1000);
      zapiszSzkic(zadanie(id), tekst(`nr ${id}`));
    }
    expect(wczytajSzkic(zadanie(1))).toBeNull();
    expect(wczytajSzkic(zadanie(2))?.text).toBe('nr 2');
    expect(wczytajSzkic(zadanie(MAKS_SZKICOW + 1))).not.toBeNull();
  });

  it('survives damaged or blocked storage', () => {
    window.localStorage.setItem('zadania.szkiceKomentarzy.anna@example.com', '{"zadanie:12":null,"zadanie:13":{"text":5}}');
    expect(wczytajSzkic(zadanie(12))).toBeNull();
    window.localStorage.setItem(
      'zadania.szkiceKomentarzy.anna@example.com',
      '{"zadanie:12":{"text":"a","mentions":[],"segments":["a",{"email":1}]}}',
    );
    expect(wczytajSzkic(zadanie(12))).toEqual({ text: 'a', mentions: [], segments: undefined });
    window.localStorage.setItem('zadania.szkiceKomentarzy.anna@example.com', 'oops');
    expect(wczytajSzkic(zadanie(12))).toBeNull();
    window.localStorage.setItem = () => {
      throw new Error('full');
    };
    expect(() => zapiszSzkic(zadanie(12), tekst('a'))).not.toThrow();
  });
});
