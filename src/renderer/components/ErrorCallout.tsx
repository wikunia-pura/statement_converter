import React, { useEffect, useRef } from 'react';
import Icon from './Icon';

/**
 * A failed row action, shown above its list. It brings itself into view, so the
 * reason is not left off screen when the row sits far down the list. A form's
 * error does not belong here — it goes to `ModalFooter error`, next to the button.
 */
const ErrorCallout: React.FC<{ message: string }> = ({ message }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [message]);
  return (
    <div ref={ref} className="callout callout--danger" role="alert">
      <Icon name="alert-triangle" size={16} />
      <div className="callout__body">{message}</div>
    </div>
  );
};

export default ErrorCallout;
