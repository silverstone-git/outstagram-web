import { useEffect, useState } from 'react';
import { t_, tr } from '../lib/tr';

const LINES = [
  t_('Sharpening the pencils…'), t_('Asking Newton for a second opinion…'), t_('Carrying the one…'), t_('Balancing the equation…'),
  t_('Finding the missing minus sign…'), t_('Checking the units…'), t_('Dropping the constant of integration… no, wait.'), t_('Letting x be patient…'),
];

/** A page-sized wait: the bouncing ball, and after a moment a line to smile at. Inside buttons use Loader2. */
export function Bouncer({ className = 'py-10', label }: { className?: string; label?: string }) {
  const [line, setLine] = useState(-1); // none at first: most waits end before you could read one
  useEffect(() => {
    let i = Math.floor(Math.random() * LINES.length);
    const next = () => setLine(i++ % LINES.length);
    const first = window.setTimeout(next, 900), rest = window.setInterval(next, 3200);
    return () => { window.clearTimeout(first); window.clearInterval(rest); };
  }, []);
  return (
    <div role="status" className={`text-center ${className}`} data-testid="bouncer">
      <span className="sr-only">{label ?? tr('Loading…')}</span>
      <div aria-hidden className="bouncer"><i /></div>
      <p aria-hidden key={line} className="mt-3 min-h-5 text-sm text-muted-foreground eq-menu-in">{line >= 0 ? tr(LINES[line]) : ''}</p>
    </div>
  );
}
