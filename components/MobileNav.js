'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';

// Hamburger + scrim for the sidebar drawer on small screens. It only toggles
// a class on <body>; the CSS (see globals.css) does the sliding.
export default function MobileNav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { setReady(true); }, []);

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    document.body.classList.toggle('nav-open', open);
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.classList.remove('nav-open'); };
  }, [open]);

  return (
    <>
      <button type="button" className="hamb" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span /><span /><span />
      </button>
      {/* portal: .top has its own stacking context and blur, which would trap a fixed scrim */}
      {ready ? createPortal(<div className="scrim" onClick={() => setOpen(false)} aria-hidden="true" />, document.body) : null}
    </>
  );
}
