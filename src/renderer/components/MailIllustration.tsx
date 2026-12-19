import React from 'react';

/**
 * The small scene on the mailbox banner: a stack of letters with an open
 * envelope on top and a flagged card beside it.
 *
 * Built like `TasksIllustration` — the same disc silhouette, explicit colours
 * (a drawing has colours, and tokens would wash it out), the same gentle float —
 * so every banner in the app reads as one family.
 */

const PAPER = '#fbfbfd';
const PAPER_EDGE = '#c9cfd8';
const INK = '#3d4657';
const BLUE = '#3b8fd0';
const AMBER = '#e0902f';

const MailIllustration: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={`month-art ${className ?? ''}`.trim()}
    viewBox="0 0 96 72"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <circle cx="48" cy="34" r="33" fill="#dcebf7" opacity="0.7" />

    <g className="month-art__scene">
      {/* The letter, peeking out of the envelope. */}
      <rect x="25" y="12" width="40" height="30" rx="3" fill="#ffffff" stroke={PAPER_EDGE} strokeWidth="1.2" />
      <rect x="30" y="18" width="22" height="2.2" rx="1.1" fill={INK} opacity="0.55" />
      <rect x="30" y="23" width="30" height="1.8" rx="0.9" fill={INK} opacity="0.25" />
      <rect x="30" y="27" width="26" height="1.8" rx="0.9" fill={INK} opacity="0.25" />

      {/* The envelope. */}
      <rect x="16" y="30" width="56" height="32" rx="4" fill={PAPER} stroke={PAPER_EDGE} strokeWidth="1.6" />
      <path d="M17.5 32 L44 51 L70.5 32" fill="none" stroke={BLUE} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />

      {/* A flagged card: the one that needs somebody. */}
      <rect x="62" y="40" width="22" height="18" rx="3" fill="#ffffff" stroke={PAPER_EDGE} strokeWidth="1.2" />
      <rect x="62" y="40" width="2.6" height="18" rx="1.2" fill={AMBER} />
      <rect x="68" y="45" width="12" height="2" rx="1" fill={INK} opacity="0.55" />
      <rect x="68" y="50" width="8" height="1.8" rx="0.9" fill={INK} opacity="0.25" />
    </g>
  </svg>
);

export default MailIllustration;
