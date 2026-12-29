import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AppUser, CzatRozmowa } from '../../shared/types';
import { greetingName } from '../../shared/app-users';
import { kluczOsoby, nazwaRozmowy } from '../../shared/czat';
import { translations, Language } from '../translations';
import Icon from '../components/Icon';
import { ago } from '../components/NotificationBell';
import { usePanelObokMenu } from '../hooks/usePanelObokMenu';
import { useCzat } from './CzatContext';

/**
 * The chat's icon beside the bell: how many messages are unread, and the
 * conversations they are in. Not a list of its own — it shows what the chat holds,
 * so reading a conversation is what clears it, on every computer. Marking one read
 * here is the same reading: its authors see it as read.
 */
const CzatDzwonek: React.FC<{ language: Language; userEmail: string }> = ({ language, userEmail }) => {
  const t = translations[language];
  const czat = useCzat();
  const { at, button, panel, open, close } = usePanelObokMenu();
  const [osoby, setOsoby] = useState<AppUser[]>([]);
  const otwarty = at !== null;
  useEffect(() => {
    let nadal = true;
    window.electronAPI
      .getAppUsers()
      .then((lista) => nadal && setOsoby(lista))
      .catch(() => undefined); // the last list, or bare mailboxes
    return () => {
      nadal = false;
    };
  }, [otwarty]);

  if (!czat) return null;
  const { nieprzeczytane, noweRozmowy } = czat;
  const opis = nieprzeczytane > 0 ? t.czatNavTipNowe.replace('{n}', String(nieprzeczytane)) : t.czatDzwonekTytul;

  const przelacz = () => {
    if (otwarty) {
      close();
      return;
    }
    open();
    void czat.odswiez();
  };
  // Up to the message the list shows: one that came a moment later stays unread.
  const oznacz = (r: CzatRozmowa) => {
    if (r.ostatnia) czat.przeczytano(r.id, r.ostatnia.id);
  };
  const tresc = (r: CzatRozmowa) => {
    if (!r.ostatnia) return '';
    const { autorEmail, tresc: tekst } = r.ostatnia;
    const autor = kluczOsoby(autorEmail);
    if (autor === kluczOsoby(userEmail)) return `${t.czatTy}: ${tekst}`;
    // Between two people the title already says who.
    if (r.rodzaj === 'osoba') return tekst;
    return `${greetingName(osoby.find((o) => kluczOsoby(o.email) === autor) ?? { email: autorEmail })}: ${tekst}`;
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`bell${otwarty ? ' is-open' : ''}`}
        data-tip={opis}
        aria-label={opis}
        aria-haspopup="dialog"
        aria-expanded={otwarty}
        onClick={przelacz}
      >
        <Icon name="messages" size={18} />
        {nieprzeczytane > 0 && <span className="bell__count">{nieprzeczytane > 99 ? '99+' : nieprzeczytane}</span>}
      </button>
      {at &&
        createPortal(
          <div
            ref={panel}
            className="inbox"
            role="dialog"
            aria-label={t.czatDzwonekTytul}
            style={{ left: at.left, top: at.top }}
          >
            <div className="inbox__head">
              <span className="inbox__title">{t.czatDzwonekTytul}</span>
              <span className="inbox__bulk">
                <button
                  type="button"
                  className="button button-small button-subtle"
                  onClick={() => {
                    close();
                    czat.pokaz(null);
                  }}
                >
                  {t.czatDzwonekOtworz}
                </button>
                <button
                  type="button"
                  className="inbox__icon"
                  data-tip={t.inboxMarkAllRead}
                  aria-label={t.inboxMarkAllRead}
                  disabled={noweRozmowy.length === 0}
                  onClick={() => noweRozmowy.forEach(oznacz)}
                >
                  <Icon name="check-circle" size={16} />
                </button>
              </span>
            </div>
            {noweRozmowy.length === 0 ? (
              <div className="inbox__empty">
                {czat.rozmowy === null && czat.blad ? t.czatBladWczytania : t.czatDzwonekPusto}
              </div>
            ) : (
              <ul className="inbox__list">
                {noweRozmowy.map((r) => (
                  <li key={r.id} className="inbox__item is-unread">
                    <button
                      type="button"
                      className="inbox__open"
                      onClick={() => {
                        close();
                        czat.pokaz(r.id);
                      }}
                    >
                      <span className="inbox__dot" aria-hidden="true" />
                      <span className="inbox__text">
                        <span className="inbox__item-title">
                          {r.rodzaj === 'ogolny' ? t.czatOgolny : (nazwaRozmowy(r, userEmail, osoby) ?? t.czatGrupaPusta)}
                          {r.nieprzeczytane > 1 && ` (${r.nieprzeczytane})`}
                        </span>
                        <span className="inbox__item-body">{tresc(r)}</span>
                        {r.ostatnia && (
                          <span className="inbox__time">{ago(r.ostatnia.createdAt, language, t.inboxJustNow)}</span>
                        )}
                      </span>
                    </button>
                    <span className="inbox__actions">
                      <button
                        type="button"
                        className="inbox__icon"
                        data-tip={t.inboxMarkRead}
                        aria-label={t.inboxMarkRead}
                        onClick={() => oznacz(r)}
                      >
                        <Icon name="check" size={15} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>,
          document.body,
        )}
    </>
  );
};

export default CzatDzwonek;
