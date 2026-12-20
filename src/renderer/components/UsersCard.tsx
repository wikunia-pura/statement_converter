import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppUser } from '../../shared/types';
import {
  comparePeople,
  isHexColor,
  personColor,
  personInitials,
  personLabel,
} from '../../shared/app-users';
import { translations, Language } from '../translations';
import { useNotify } from './Notifications';
import { ipcErrorMessage } from '../ipcError';
import { FormSection } from './FormSection';
import Icon from './Icon';
import Loader from './Loader';

interface Props {
  language: Language;
  /** Mailbox of the person looking at the list, marked as "Ty". */
  currentEmail?: string;
  /** Fired after a name is saved, so the greeting can pick it up at once. */
  onNamesChanged?: () => void;
}

/** One row's editable state. */
interface Draft {
  firstName: string;
  lastName: string;
  zakres: string;
}

function draftOf(user: AppUser): Draft {
  return { firstName: user.firstName ?? '', lastName: user.lastName ?? '', zakres: user.zakres ?? '' };
}

function isDirty(user: AppUser, draft: Draft): boolean {
  return (
    draft.firstName.trim() !== (user.firstName ?? '').trim() ||
    draft.lastName.trim() !== (user.lastName ?? '').trim() ||
    draft.zakres.trim() !== (user.zakres ?? '').trim()
  );
}

interface ColorSwatchProps {
  user: AppUser;
  disabled: boolean;
  label: string;
  resetLabel: string;
  /** A colour, or null to hand the person back to the automatic one. */
  onCommit: (color: string | null) => void;
}

/**
 * A round colour picker for one person.
 *
 * The browser's colour input fires `input` continuously while the picker is
 * being dragged and `change` once it is closed on a colour. Saving on every
 * `input` would be dozens of writes to the shared database per pick, so the
 * swatch previews locally and saves on the native `change`. A chosen colour can
 * be taken back with the small ×, which returns the person to the automatic
 * colour derived from their mailbox.
 */
const ColorSwatch: React.FC<ColorSwatchProps> = ({
  user,
  disabled,
  label,
  resetLabel,
  onCommit,
}) => {
  const shown = personColor(user);
  const [value, setValue] = useState(shown);
  const input = useRef<HTMLInputElement>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;

  // Follows the saved colour when the list is re-read (a reset, or someone else's pick).
  useEffect(() => setValue(shown), [shown]);

  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const onChange = () => commit.current(el.value);
    el.addEventListener('change', onChange);
    return () => el.removeEventListener('change', onChange);
  }, []);

  return (
    <span className="users-color">
      <input
        ref={input}
        type="color"
        className="users-color__input"
        value={value}
        disabled={disabled}
        aria-label={`${label} — ${user.email}`}
        data-tip={label}
        onChange={(e) => setValue(e.target.value)}
      />
      {isHexColor(user.color) && (
        <button
          type="button"
          className="users-color__reset"
          data-tip={resetLabel}
          aria-label={`${resetLabel} — ${user.email}`}
          disabled={disabled}
          onClick={() => onCommit(null)}
        >
          <Icon name="x" size={12} />
        </button>
      )}
    </span>
  );
};

/**
 * The accounts with access to the app, and a name for each.
 *
 * The list itself is not editable: accounts are created and removed in Supabase
 * and mirrored here by a trigger, so this screen adds the one thing the mirror
 * cannot know — what the person is actually called. That name is what the
 * calendar offers instead of a mailbox, and what the app greets them by.
 */
const UsersCard: React.FC<Props> = ({ language, currentEmail, onNamesChanged }) => {
  const t = translations[language];
  const notify = useNotify();
  const [users, setUsers] = useState<AppUser[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = async () => {
    try {
      // By name, not by mailbox: the name is the column people read down.
      const list = [...(await window.electronAPI.getAppUsers())].sort(comparePeople);
      setUsers(list);
      setDrafts(Object.fromEntries(list.map((u) => [u.id, draftOf(u)])));
    } catch (error) {
      notify.error(ipcErrorMessage(error, t.usersLoadFailed));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const namedCount = useMemo(
    () => users.filter((u) => (u.firstName ?? '') !== '' || (u.lastName ?? '') !== '').length,
    [users]
  );

  const setDraft = (id: string, patch: Partial<Draft>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };

  const save = async (user: AppUser) => {
    const draft = drafts[user.id];
    if (!draft || !isDirty(user, draft)) return;
    setSavingId(user.id);
    try {
      if (
        draft.firstName.trim() !== (user.firstName ?? '').trim() ||
        draft.lastName.trim() !== (user.lastName ?? '').trim()
      ) {
        await window.electronAPI.setAppUserName(user.id, draft.firstName, draft.lastName);
      }
      if (draft.zakres.trim() !== (user.zakres ?? '').trim()) {
        await window.electronAPI.setAppUserZakres(user.id, draft.zakres);
      }
      // Re-read rather than patch in place: the name is shared, and another
      // person may have renamed someone else while this list was open.
      await load();
      notify.success(t.usersSaved.replace('{name}', personLabel({ ...user, ...draft })));
      onNamesChanged?.();
    } catch (error) {
      notify.error(ipcErrorMessage(error, t.usersSaveFailed));
    } finally {
      setSavingId(null);
    }
  };

  /**
   * Colours save the moment they are picked — unlike the names there is nothing
   * to type and nothing to get half right, so a Save button would only be a step
   * between choosing a colour and having it.
   */
  /** Like the colour, the flag saves the moment it is switched. */
  const savePoczta = async (user: AppUser, bierze: boolean) => {
    setSavingId(user.id);
    try {
      await window.electronAPI.setAppUserPocztaWylaczona(user.id, !bierze);
      await load();
    } catch (error) {
      notify.error(ipcErrorMessage(error, t.usersSaveFailed));
    } finally {
      setSavingId(null);
    }
  };

  const saveColor = async (user: AppUser, color: string | null) => {
    setSavingId(user.id);
    try {
      await window.electronAPI.setAppUserColor(user.id, color);
      await load();
    } catch (error) {
      notify.error(ipcErrorMessage(error, t.usersSaveFailed));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <FormSection collapsible defaultCollapsed icon="users" title={t.usersTitle} description={t.usersHint}>

      {isLoading ? (
        <Loader inline label={t.loading} />
      ) : users.length === 0 ? (
        <div className="form-empty">
          <Icon name="users" size={16} />
          {t.usersEmpty}
        </div>
      ) : (
        <>
          <div className="users-table">
            <table className="form-table">
              <thead>
                <tr>
                  <th>{t.usersColumnPerson}</th>
                  <th className="users-table__name">{t.usersColumnFirstName}</th>
                  <th className="users-table__name">{t.usersColumnLastName}</th>
                  <th className="users-table__name">{t.usersZakres}</th>
                  <th className="users-table__fit">{t.usersColumnPoczta}</th>
                  <th className="users-table__fit">{t.usersColumnColor}</th>
                  <th className="users-table__fit" aria-label={t.save} />
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const draft = drafts[user.id] ?? draftOf(user);
                  const dirty = isDirty(user, draft);
                  const isMe = !!currentEmail && user.email === currentEmail;
                  return (
                    <tr key={user.id}>
                      <td>
                        <div className="users-person">
                          <span
                            className="user-avatar user-avatar--sm"
                            style={{ background: personColor(user) }}
                            aria-hidden="true"
                          >
                            {personInitials(user)}
                          </span>
                          <span className="users-person__text">
                            <span className="users-person__name">
                              {personLabel(user)}
                              {isMe && <em className="users-person__you"> ({t.usersYou})</em>}
                            </span>
                            <span className="users-person__email">{user.email}</span>
                          </span>
                        </div>
                      </td>
                      <td>
                        <input
                          type="text"
                          value={draft.firstName}
                          placeholder={t.usersColumnFirstName}
                          aria-label={`${t.usersColumnFirstName} — ${user.email}`}
                          disabled={savingId === user.id}
                          onChange={(e) => setDraft(user.id, { firstName: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void save(user);
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={draft.lastName}
                          placeholder={t.usersColumnLastName}
                          aria-label={`${t.usersColumnLastName} — ${user.email}`}
                          disabled={savingId === user.id}
                          onChange={(e) => setDraft(user.id, { lastName: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void save(user);
                          }}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={draft.zakres}
                          placeholder={t.usersZakresPlaceholder}
                          aria-label={`${t.usersZakres} — ${user.email}`}
                          disabled={savingId === user.id}
                          onChange={(e) => setDraft(user.id, { zakres: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void save(user);
                          }}
                        />
                      </td>
                      <td>
                        <label className="toggle-switch" data-tip={t.usersPocztaTip}>
                          <input
                            type="checkbox"
                            checked={user.pocztaWylaczona !== true}
                            disabled={savingId === user.id}
                            aria-label={`${t.usersColumnPoczta} — ${user.email}`}
                            onChange={(e) => void savePoczta(user, e.target.checked)}
                          />
                          <span className="toggle-slider"></span>
                        </label>
                      </td>
                      <td>
                        <ColorSwatch
                          user={user}
                          disabled={savingId === user.id}
                          label={t.usersColorPick}
                          resetLabel={t.usersColorReset}
                          onCommit={(color) => void saveColor(user, color)}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="button button-small button-secondary"
                          onClick={() => void save(user)}
                          disabled={!dirty || savingId === user.id}
                          data-tip={dirty ? t.save : t.usersNothingToSave}
                        >
                          <Icon name={savingId === user.id ? 'loader' : 'save'} size={13} className={savingId === user.id ? 'icon-spin' : undefined} />{' '}
                          {t.save}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="form-field__hint">{t.usersZakresHint}</div>
          <div className="form-field__hint">
            {t.usersNamedCount
              .replace('{named}', String(namedCount))
              .replace('{total}', String(users.length))}
          </div>
        </>
      )}
    </FormSection>
  );
};

export default UsersCard;
