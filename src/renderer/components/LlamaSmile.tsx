import React from 'react';

/**
 * A llama smiling with her eyes shut: the face of a list with nothing left to do.
 * Her neck ends at the bottom of the view box, so she looks out over whatever edge
 * she stands on. Explicit colours, as in the other drawings, so she looks the same
 * in both themes.
 */

const WOOL = '#e3c49a';
const WOOL_LIGHT = '#efd8b6';
const FACE = '#f8e9d2';
const INK = '#5a4033';

const LlamaSmile: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    {/* Ears */}
    <path d="M 24 23 Q 15 13, 20 2 Q 30 6, 32 18 Z" fill={WOOL} />
    <path d="M 25 19 Q 19.5 12, 21.5 6 Q 27.5 9.5, 29 17 Z" fill="#eea99a" />
    <path d="M 48 23 Q 57 13, 52 2 Q 42 6, 40 18 Z" fill={WOOL} />
    <path d="M 47 19 Q 52.5 12, 50.5 6 Q 44.5 9.5, 43 17 Z" fill="#eea99a" />

    {/* Neck */}
    <path d="M 24 42 Q 24 58, 19 72 L 53 72 Q 48 58, 48 42 Z" fill={WOOL_LIGHT} />

    {/* Wool around the face */}
    <g fill={WOOL}>
      <circle cx="22.5" cy="28" r="5" />
      <circle cx="21" cy="36" r="5" />
      <circle cx="23.5" cy="44" r="5" />
      <circle cx="49.5" cy="28" r="5" />
      <circle cx="51" cy="36" r="5" />
      <circle cx="48.5" cy="44" r="5" />
    </g>

    {/* Face */}
    <ellipse cx="36" cy="35" rx="14.5" ry="17" fill={FACE} />

    {/* Fringe */}
    <g fill={WOOL}>
      <circle cx="28" cy="20" r="5.5" />
      <circle cx="44" cy="20" r="5.5" />
      <circle cx="36" cy="16.5" r="7" />
      <circle cx="32.5" cy="22" r="4.5" />
      <circle cx="39.5" cy="22" r="4.5" />
    </g>
    <circle cx="35" cy="14.5" r="3.5" fill={WOOL_LIGHT} />

    {/* Eyes, shut from smiling, with lashes at the outer corners */}
    <g stroke={INK} strokeWidth="2" strokeLinecap="round" fill="none">
      <path d="M 25.5 34 Q 28.5 29.5, 31.5 34" />
      <path d="M 40.5 34 Q 43.5 29.5, 46.5 34" />
      <path d="M 25.5 34 L 23.6 32.6" strokeWidth="1.4" />
      <path d="M 46.5 34 L 48.4 32.6" strokeWidth="1.4" />
    </g>

    {/* Cheeks */}
    <ellipse cx="25.8" cy="39.5" rx="3" ry="2" fill="#f08a86" opacity="0.5" />
    <ellipse cx="46.2" cy="39.5" rx="3" ry="2" fill="#f08a86" opacity="0.5" />

    {/* Muzzle: nose and smile */}
    <ellipse cx="36" cy="43.5" rx="8.5" ry="7" fill="#fffaf3" />
    <path d="M 33 39.6 Q 36 38.4, 39 39.6 Q 38.4 42.6, 36 42.8 Q 33.6 42.6, 33 39.6 Z" fill={INK} />
    <path d="M 30.8 44.4 Q 36 50.4, 41.2 44.4" stroke={INK} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" />

    {/* Woven collar with pompoms */}
    <path d="M 23 56 Q 36 62.5, 49 56 L 50.3 61 Q 36 68, 21.7 61 Z" fill="#3f9d8f" />
    <path d="M 22.6 58.6 Q 36 65.2, 49.4 58.6" stroke="#f3c65b" strokeWidth="1.4" strokeDasharray="2.4 2" fill="none" />
    <circle cx="28" cy="65.5" r="2.7" fill="#e8685d" />
    <circle cx="36" cy="67.2" r="2.7" fill="#f3c65b" />
    <circle cx="44" cy="65.5" r="2.7" fill="#e8685d" />

    {/* Two sparkles */}
    <path d="M 65 17 Q 65.6 21.4, 70 22 Q 65.6 22.6, 65 27 Q 64.4 22.6, 60 22 Q 64.4 21.4, 65 17 Z" fill="#e9b949" />
    <path d="M 8 32 Q 8.4 34.6, 11 35 Q 8.4 35.4, 8 38 Q 7.6 35.4, 5 35 Q 7.6 34.6, 8 32 Z" fill="#e9b949" />
  </svg>
);

export default LlamaSmile;
