import React from 'react';
import logoImage from '../assets/logo.png';

interface LogoProps {
  /**
   * Makes the logo a way home: given, it is a button (the sidebar's logo
   * opens the Pulpit, as a site's logo opens its front page). Without it the
   * logo is only a picture, as on the login card.
   */
  onClick?: () => void;
  /** The button's name for the tooltip and screen readers; used with `onClick`. */
  label?: string;
}

const Logo: React.FC<LogoProps> = ({ onClick, label }) => {
  const image = <img src={logoImage} alt="Statement Converter Logo" className="logo-image" />;
  if (!onClick) return <div className="logo-container">{image}</div>;
  return (
    <div className="logo-container">
      <button type="button" className="logo-button" onClick={onClick} data-tip={label} aria-label={label}>
        {image}
      </button>
    </div>
  );
};

export default Logo;
