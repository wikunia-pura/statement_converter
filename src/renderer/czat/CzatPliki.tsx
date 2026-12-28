import React, { useEffect, useState } from 'react';
import type { CzatZalacznik } from '../../shared/types';
import { formatBytes, imageMimeType, isImageAttachment } from '../../shared/zadania';
import type { translations } from '../translations';
import Icon from '../components/Icon';
import { ImageLightbox, ImageStrip } from '../components/ZadanieImages';
import { useAttachmentDownload } from '../hooks/useAttachmentDownload';

type T = (typeof translations)['pl'];

/** The files of one message: pictures as tiles opening the viewer, the rest as names that save the file. */
export const CzatZalaczniki: React.FC<{ zalaczniki: CzatZalacznik[]; t: T }> = ({ zalaczniki, t }) => {
  const { busyId, download } = useAttachmentDownload(t);
  const [podglad, setPodglad] = useState<number | null>(null);
  const obrazy = zalaczniki.filter(isImageAttachment);
  const inne = zalaczniki.filter((z) => !isImageAttachment(z));

  return (
    <div className="czat-pliki">
      <ImageStrip images={obrazy} t={t} size="md" onOpen={setPodglad} />
      {inne.map((z) => (
        <button
          key={z.id}
          type="button"
          className="czat-plik"
          onClick={() => void download(z)}
          disabled={busyId !== null}
          data-tip={t.zadAttachDownload}
        >
          <Icon
            name={busyId === z.id ? 'loader' : 'paperclip'}
            size={14}
            className={busyId === z.id ? 'icon-spin' : undefined}
          />
          <span className="czat-plik__nazwa">{z.nazwa}</span>
          <span className="czat-plik__rozmiar">{formatBytes(z.rozmiar)}</span>
        </button>
      ))}
      {podglad !== null && (
        <ImageLightbox
          images={obrazy}
          startIndex={podglad}
          t={t}
          onClose={() => setPodglad(null)}
          onDownload={(z) => void download(z)}
          downloading={busyId !== null}
        />
      )}
    </div>
  );
};

/** A chosen file not sent yet: its bytes are still only the renderer's. */
export interface CzatDoWyslania {
  id: string;
  plik: File;
}

const Kafel: React.FC<{ plik: File; t: T; onUsun: () => void }> = ({ plik, t, onUsun }) => {
  const obraz = imageMimeType(plik.name) !== null;
  const [url, setUrl] = useState<string | null>(null);
  const [podglad, setPodglad] = useState(false);

  useEffect(() => {
    if (!obraz) return undefined;
    const adres = URL.createObjectURL(plik);
    setUrl(adres);
    return () => URL.revokeObjectURL(adres);
  }, [plik, obraz]);

  const usun = (
    <button
      type="button"
      className="czat-wybrany__x"
      onClick={onUsun}
      data-tip={t.zadAttachRemove}
      aria-label={t.zadAttachRemove}
    >
      <Icon name="x" size={11} />
    </button>
  );

  if (!obraz) {
    return (
      <span className="czat-wybrany czat-wybrany--plik">
        <Icon name="paperclip" size={14} />
        <span className="czat-plik__nazwa">{plik.name}</span>
        <span className="czat-plik__rozmiar">{formatBytes(plik.size)}</span>
        {usun}
      </span>
    );
  }
  const opis = `${t.zadImgOpen.replace('{name}', plik.name)} (${formatBytes(plik.size)})`;
  return (
    <span className="czat-wybrany">
      <button
        type="button"
        className="zad-thumb zad-thumb--sm"
        onClick={() => setPodglad(true)}
        data-tip={opis}
        aria-label={opis}
      >
        {url && <img src={url} alt="" />}
      </button>
      {usun}
      {podglad && url && (
        <ImageLightbox
          images={[{ id: url, nazwa: plik.name, rozmiar: plik.size, url }]}
          startIndex={0}
          t={t}
          onClose={() => setPodglad(false)}
        />
      )}
    </span>
  );
};

/** The files waiting above the field, each removable. */
export const CzatWybrane: React.FC<{ pliki: CzatDoWyslania[]; t: T; onUsun: (id: string) => void }> = ({
  pliki,
  t,
  onUsun,
}) =>
  pliki.length === 0 ? null : (
    <div className="czat-wybrane">
      {pliki.map((p) => (
        <Kafel key={p.id} plik={p.plik} t={t} onUsun={() => onUsun(p.id)} />
      ))}
    </div>
  );
