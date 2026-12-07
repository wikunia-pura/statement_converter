import React, { useState } from 'react';
import Icon from './Icon';

/**
 * "Uruchom ponownie" — offered by every error dialog in the app.
 *
 * Restarting goes the ordinary quit way (the exit backup included, which can
 * take a few seconds), so the button says it is busy until the window goes.
 */
export function useRestartApp() {
  const [restarting, setRestarting] = useState(false);
  const restart = async () => {
    setRestarting(true);
    try {
      await window.electronAPI.restartApp();
    } catch (err) {
      console.error('Restart failed:', err);
      setRestarting(false);
    }
  };
  return { restarting, restart };
}

interface RestartAppButtonProps {
  label: string;
  /** Shown while the app is closing. */
  busyLabel: string;
}

/** The secondary restart button: error dialogs keep their own OK as the main answer. */
const RestartAppButton: React.FC<RestartAppButtonProps> = ({ label, busyLabel }) => {
  const { restarting, restart } = useRestartApp();
  return (
    <button type="button" className="button button-secondary" onClick={() => void restart()} disabled={restarting}>
      <Icon name={restarting ? 'loader' : 'refresh'} size={14} className={restarting ? 'icon-spin' : undefined} />
      {restarting ? busyLabel : label}
    </button>
  );
};

export default RestartAppButton;
