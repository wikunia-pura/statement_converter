import React, { useEffect, useState } from 'react';
import { OdczytyHistoryEntry } from '../../shared/types';
import { translations, Language } from '../translations';
import { useNotify } from '../components/Notifications';
import Loader from '../components/Loader';
import OdczytyHistoryTimeline from '../components/OdczytyHistoryTimeline';
import { FormSection } from '../components/FormSection';
import Icon from '../components/Icon';
import { useClearTeamHistory } from '../hooks/useClearTeamHistory';

interface Props {
  language: Language;
  /** Signed-in mailbox — clearing the team's history needs the Administracja password. */
  userEmail?: string;
}

/** Operation history of the meter-readings module — the module's "Historia" tab. */
const OdczytyHistoria: React.FC<Props> = ({ language, userEmail }) => {
  const t = translations[language];
  const notify = useNotify();
  const [history, setHistory] = useState<OdczytyHistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { clearTeamHistory, adminModal } = useClearTeamHistory(language, userEmail);

  useEffect(() => {
    void loadHistory();
  }, []);

  const loadHistory = async () => {
    try {
      setHistory(await window.electronAPI.odczytyGetHistory());
    } catch (error) {
      // Without this the view would just show "no history" for a list that failed to load.
      console.error('Error loading odczyty history:', error);
      notify.error(t.odczytyHistoryLoadError);
    } finally {
      setIsLoading(false);
    }
  };

  const handleClear = () =>
    clearTeamHistory(t.odczytyConfirmClearHistory.replace('{count}', String(history.length)), async () => {
      await window.electronAPI.odczytyClearHistory();
      await loadHistory();
    });

  if (isLoading) {
    return (
      <div className="content-body">
        <Loader label={t.loading} />
      </div>
    );
  }

  return (
    <div className="content-body">
      <FormSection
        icon="history"
        title={t.odczytyTitle}
        description={t.odczytyHistoryDesc}
        aside={
          history.length > 0 ? (
            <button className="button button-ghost icon-danger" onClick={handleClear} data-tip={t.clearTeamHistoryAdmin}>
              <Icon name="trash" size={14} />{' '}{t.odczytyClearHistory}
            </button>
          ) : undefined
        }
      >
        <OdczytyHistoryTimeline history={history} language={language} />
      </FormSection>
      {adminModal}
    </div>
  );
};

export default OdczytyHistoria;
