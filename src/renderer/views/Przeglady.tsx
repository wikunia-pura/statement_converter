import React, { useEffect, useMemo, useState } from 'react';
import { Adres } from '../../shared/types';
import {
  PrzegladTyp,
  PrzegladWiersz,
  PrzegladyStan,
  licznikiStatusow,
  sortTypy,
  wierszeTypu,
} from '../../shared/przeglady';
import { todayKey } from '../../shared/calendar';
import { translations, Language } from '../translations';
import { useNotify } from '../components/Notifications';
import { useNavItem } from '../navigation';
import { ipcErrorMessage } from '../ipcError';
import Icon from '../components/Icon';
import Loader from '../components/Loader';
import ModuleTabs, { ModuleTab } from '../components/ModuleTabs';
import PrzegladyLista, { LISTA_POCZATKOWA, ListaWidok } from '../components/przeglady/PrzegladyLista';
import PrzegladScreen from '../components/przeglady/PrzegladScreen';
import PrzegladyTypy, { PrzegladTypModal } from '../components/przeglady/PrzegladyTypy';
import { TAB_TYPY, tabTypu, typZTabu } from '../components/przeglady/przegladyShared';
import './przeglady.css';

interface Props {
  language: Language;
  /** The tab the shell remembers: `typ:<id>` or `typy`; empty on a first visit. */
  tab: string;
  onTab: (tab: string) => void;
}

const PUSTY: PrzegladyStan = { dostepne: true, typy: [], przeglady: [], zalaczniki: [], wspolnoty: [] };

/**
 * Przeglądy: the inspections the communities must have done. Each kind from the
 * office's dictionary is a tab listing every community from Adresy with its next
 * deadline — overdue and due-soon ones flagged — and a community opens on its
 * own screen with the inspections recorded and their files. The last tab is the
 * dictionary itself.
 */
const Przeglady: React.FC<Props> = ({ language, tab, onTab }) => {
  const t = translations[language];
  const notify = useNotify();
  const navItem = useNavItem();

  const [stan, setStan] = useState<PrzegladyStan>(PUSTY);
  const [adresy, setAdresy] = useState<Adres[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyAdres, setBusyAdres] = useState<number | null>(null);
  const [widoki, setWidoki] = useState<Record<number, ListaWidok>>({});
  const [edycjaTypu, setEdycjaTypu] = useState<PrzegladTyp | null>(null);
  // "Dodaj przegląd" from a list row: the community's screen opens with the form.
  const [dodajDla, setDodajDla] = useState<number | null>(null);

  const load = async (silent = false) => {
    if (silent) setIsRefreshing(true);
    try {
      const [s, a] = await Promise.all([window.electronAPI.przegladyStan(), window.electronAPI.getAdresy()]);
      setStan(s);
      setAdresy(a);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przLoadError));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const typy = useMemo(() => sortTypy(stan.typy), [stan.typy]);
  const dzis = todayKey();

  const wierszeWg = useMemo(() => {
    const m = new Map<number, PrzegladWiersz[]>();
    for (const typ of typy) m.set(typ.id, wierszeTypu(typ, adresy, stan, dzis));
    return m;
  }, [typy, adresy, stan, dzis]);

  // The shell's tab, or the first kind when it names none (or one since deleted).
  const typId = typZTabu(tab);
  const aktywny: string =
    tab === TAB_TYPY ? TAB_TYPY : typId !== null && typy.some((x) => x.id === typId) ? tab : typy[0] ? tabTypu(typy[0].id) : TAB_TYPY;
  const typ = typy.find((x) => tabTypu(x.id) === aktywny) ?? null;

  const ustawNieDotyczy = async (w: PrzegladWiersz, nieDotyczy: boolean) => {
    if (!typ) return;
    setBusyAdres(w.adresId);
    try {
      await window.electronAPI.przegladyWspolnota(typ.id, w.adresId, {
        nieDotyczy,
        terminReczny: w.ustawienia?.terminReczny ?? null,
      });
      notify.success((nieDotyczy ? t.przNaSetFor : t.przNaClearedFor).replace('{name}', w.adresNazwa));
      await load(true);
    } catch (err: unknown) {
      notify.error(ipcErrorMessage(err, t.przSaveError));
    } finally {
      setBusyAdres(null);
    }
  };

  if (isLoading) {
    return (
      <div className="content-body">
        <Loader label={t.loading} />
      </div>
    );
  }

  if (!stan.dostepne) {
    return (
      <div className="content-body">
        <div className="zeb-empty">
          <span className="zeb-tab-empty__icon">
            <Icon name="clipboard" size={22} />
          </span>
          <strong>{t.przUnavailableTitle}</strong>
          <p>{t.przUnavailableText}</p>
        </div>
      </div>
    );
  }

  /* ------------------------------- One community ------------------------------- */

  const item = navItem.item;
  if (item && typ && /^\d+$/.test(item)) {
    const wiersz = wierszeWg.get(typ.id)?.find((w) => String(w.adresId) === item);
    if (wiersz) {
      const ids = new Set(wiersz.historia.map((p) => p.id));
      return (
        <PrzegladScreen
          key={`${typ.id}-${wiersz.adresId}`}
          language={language}
          typ={typ}
          wiersz={wiersz}
          zalaczniki={stan.zalaczniki.filter((z) => ids.has(z.przegladId))}
          wykonawcy={wykonawcyTypu(stan, typ.id)}
          startAdding={dodajDla === wiersz.adresId}
          onStartHandled={() => setDodajDla(null)}
          onBack={() => navItem.close()}
          onChanged={() => load(true)}
        />
      );
    }
  }

  /* ------------------------------- The tabs ------------------------------- */

  const tabs: ModuleTab[] = [
    ...typy.map((x) => {
      const l = licznikiStatusow(wierszeWg.get(x.id) ?? []);
      const pilne = l.po_terminie + l.wkrotce;
      return {
        id: tabTypu(x.id),
        label: x.nazwa,
        icon: 'clipboard' as const,
        count: pilne || undefined,
        countTone: l.po_terminie > 0 ? ('danger' as const) : ('warning' as const),
        countTip: [
          l.po_terminie > 0 ? t.przTabOverdue.replace('{count}', String(l.po_terminie)) : '',
          l.wkrotce > 0 ? t.przTabSoon.replace('{count}', String(l.wkrotce)) : '',
        ]
          .filter(Boolean)
          .join(' · '),
      };
    }),
    { id: TAB_TYPY, label: t.przTabTypes, icon: 'settings' },
  ];

  const plikiAdresu = (typId: number) => {
    const przegladAdres = new Map<number, number>();
    for (const p of stan.przeglady) if (p.typId === typId) przegladAdres.set(p.id, p.adresId);
    const m = new Map<number, number>();
    for (const z of stan.zalaczniki) {
      const a = przegladAdres.get(z.przegladId);
      if (a !== undefined) m.set(a, (m.get(a) ?? 0) + 1);
    }
    return m;
  };

  return (
    <>
      <ModuleTabs className="prz-tabs" tabs={tabs} active={aktywny} onChange={onTab} />
      {typ ? (
        <PrzegladyLista
          key={typ.id}
          language={language}
          typ={typ}
          wiersze={wierszeWg.get(typ.id) ?? []}
          plikiAdresu={plikiAdresu(typ.id)}
          widok={widoki[typ.id] ?? LISTA_POCZATKOWA}
          onWidok={(w) => setWidoki((prev) => ({ ...prev, [typ.id]: w }))}
          busyAdres={busyAdres}
          isRefreshing={isRefreshing}
          onRefresh={() => load(true)}
          onOpen={(w, dodaj) => {
            setDodajDla(dodaj ? w.adresId : null);
            navItem.open(String(w.adresId), w.adresNazwa);
          }}
          onNieDotyczy={(w, v) => void ustawNieDotyczy(w, v)}
          onEditTyp={() => setEdycjaTypu(typ)}
        />
      ) : (
        <PrzegladyTypy
          language={language}
          typy={typy}
          stan={stan}
          intro={
            typy.length === 0 ? (
              <div className="zeb-empty">
                <span className="zeb-tab-empty__icon">
                  <Icon name="clipboard" size={22} />
                </span>
                <strong>{t.przEmptyTitle}</strong>
                <p>{t.przEmptyText}</p>
              </div>
            ) : undefined
          }
          onChanged={() => load(true)}
          onAdded={(x) => {
            void load(true).then(() => onTab(tabTypu(x.id)));
          }}
          onOpenTyp={(id) => onTab(tabTypu(id))}
        />
      )}
      {edycjaTypu && (
        <PrzegladTypModal
          language={language}
          editing={edycjaTypu}
          typy={typy}
          onCancel={() => setEdycjaTypu(null)}
          onSaved={(x) => {
            setEdycjaTypu(null);
            notify.success(t.przTypSaved.replace('{name}', x.nazwa));
            void load(true);
          }}
        />
      )}
    </>
  );

};

/** Contractors named before for a kind, the most recent first, each once. */
function wykonawcyTypu(stan: PrzegladyStan, typId: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const lista = stan.przeglady
    .filter((p) => p.typId === typId && p.wykonawca.trim())
    .sort((a, b) => b.dataPrzegladu.localeCompare(a.dataPrzegladu));
  for (const p of lista) {
    const k = p.wykonawca.trim().toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p.wykonawca.trim());
  }
  return out;
}

export default Przeglady;
