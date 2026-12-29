import React from 'react';
import { numerZadania } from '../../shared/zadania';

/** A task's number in front of its title or among its badges — quiet, so the title stays what is read. */
const NumerZadania: React.FC<{ id: number; tip?: string }> = ({ id, tip }) => (
  <span className="zad-numer" data-tip={tip}>
    {numerZadania(id)}
  </span>
);

export default NumerZadania;
