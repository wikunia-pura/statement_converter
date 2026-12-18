import React, { useEffect, useState } from 'react';
import { PodpisHistoriaEntry } from '../../shared/types';
import { translations, Language } from '../translations';
import { useNotify } from '../components/Notifications';
import Loader from '../components/Loader';
import PodpisHistoryTimeline from '../components/PodpisHistoryTimeline';
import { FormSection } from '../components/FormSection';
import Icon from '../components/Icon';
import { useClearTeamHistory } from '../hooks/useClearTeamHistory';

interface Props {
  language: Language;
  /** Signed-in mailbox — clearing the team's history needs the Administracja password. */
  userEmail?: string;
}

/** Podpis kwalifikowany → Historia: every run of signing, who did it and with which certificate. */
const PodpisHistoria: React.FC<Props> = ({ language, userEmail }) => {
  const t = translations[language];
  const notify = useNotify();
  const [history, setHistory] = useState<PodpisHistoriaEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { clearTeamHistory, adminModal } = useClearTeamHistory(language, userEmail);

  const loadHistory = async () => {
    try {
      setHistory(await window.electronAPI.podpisGetHistoria());
    } catch (error) {
      // Without this the view would just show "no history" for a list that failed to load.
      console.error('Error loading signing history:', error);
      notify.error(t.podpisHistoryLoadError);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const handleClear = () =>
    clearTeamHistory(t.podpisPdfConfirmClearHistory.replace('{count}', String(history.length)), async () => {
      await window.electronAPI.podpisClearHistoria();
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
        title={t.podpisTitle}
        description={t.podpisPdfHistoryDesc}
        aside={
          history.length > 0 ? (
            <button className="button button-ghost icon-danger" onClick={handleClear} data-tip={t.clearTeamHistoryAdmin}>
              <Icon name="trash" size={14} /> {t.odczytyClearHistory}
            </button>
          ) : undefined
        }
      >
        <PodpisHistoryTimeline history={history} language={language} />
      </FormSection>
      {adminModal}
    </div>
  );
};

export default PodpisHistoria;
