import React from 'react';
import { personColor, type NamedPerson } from '../../shared/app-users';
import type { CzatStanOsoby } from '../../shared/czat';
import { LOGO_BAND_COLOR, MAILING_LOGO_SVG_BASE64 } from '../../shared/mailing-logo';
import Icon from '../components/Icon';

interface Props {
  /** A person: the dot in their colour, the same as in Zadania and Księgowania. */
  osoba?: NamedPerson;
  /** Whether the person is at the computer: a small dot on theirs. Nothing when it is not known. */
  obecnosc?: { stan: CzatStanOsoby; opis: string };
  /** Or a channel / group: an icon; `biuro` is the office channel, with the company's mark. */
  ikona?: 'messages' | 'users' | 'biuro';
}

/**
 * The house from the INTER-EJ logo, without the lettering, which cannot be read in a
 * 28 px circle. Cut out of the letterhead artwork: the lettering is its off-white group.
 */
const ZNAK_BIURA = `data:image/svg+xml;base64,${btoa(
  atob(MAILING_LOGO_SVG_BASE64)
    .replace(/<g [^>]*fill="#ddddd9"[^>]*>[\s\S]*?<\/g>/, '')
    .replace(/viewBox="[^"]*" width="\d+" height="\d+"/, 'viewBox="-54 187 1600 1600" width="64" height="64"'),
)}`;

/** The round mark of a person, the office channel or a group. The name always stands next to it. */
const CzatAwatar: React.FC<Props> = ({ osoba, obecnosc, ikona }) => {
  if (osoba) {
    return (
      <span
        className="zad-avatar czat-kulka"
        style={{ ['--avatar' as string]: personColor(osoba) }}
        data-tip={obecnosc?.opis}
        {...(obecnosc ? { role: 'img', 'aria-label': obecnosc.opis } : { 'aria-hidden': true })}
      >
        {obecnosc && <span className={`czat-obecnosc is-${obecnosc.stan}`} />}
      </span>
    );
  }
  if (ikona === 'biuro') {
    return (
      <span className="czat-ikona czat-ikona--biuro" style={{ background: LOGO_BAND_COLOR }} aria-hidden="true">
        <img src={ZNAK_BIURA} alt="" />
      </span>
    );
  }
  return (
    <span className="czat-ikona" aria-hidden="true">
      <Icon name={ikona ?? 'users'} size={16} />
    </span>
  );
};

export default CzatAwatar;
