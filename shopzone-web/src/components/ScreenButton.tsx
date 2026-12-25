import type { CSSProperties, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

interface ScreenButtonStyle extends CSSProperties {
  '--tile-color'?: string;
}

interface ScreenButtonProps {
  /** Address of the screen it opens. */
  to: string;
  className: string;
  /** Colour of the `.tile-icon` inside it. */
  color?: string;
  children: ReactNode;
}

/**
 * A button that opens another screen of the app, for cards and actions that should not look or act like a link.
 * Put only text-level elements in it (`span`, `strong`, `i`): HTML does not allow a `div` or `p` inside a button.
 * Show it only to people who may open that screen; the route sends everyone else back to Home.
 */
export function ScreenButton({ to, className, color, children }: ScreenButtonProps) {
  const navigate = useNavigate();
  const style: ScreenButtonStyle = { '--tile-color': color };
  return (
    <button type="button" className={className} style={style} onClick={() => navigate(to)}>
      {children}
    </button>
  );
}
