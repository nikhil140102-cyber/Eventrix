'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

// An "Import from Excel" button that opens the import form as a pop-up. The form itself (file box, Import button,
// sample links) is passed in as children, so every page keeps its own server action.
export default function ImportModal({ label = 'Import from Excel', title, children }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open]);
  const dialog = (
    <div className="confirm-back" onClick={() => setOpen(false)}>
      <div className="import-modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="import-modal-head">
          <h3>{title}</h3>
          <button type="button" className="secondary small" onClick={() => setOpen(false)} aria-label="Close">Close</button>
        </div>
        {children}
      </div>
    </div>
  );
  return (
    <div className="import-bar">
      <button type="button" className="secondary" onClick={() => setOpen(true)}>{label}</button>
      {/* Closed: the form stays in the page, hidden, so it also works before the scripts load.
          Open: it is drawn on the page body, so no animated parent can shift or clip the pop-up. */}
      {open ? createPortal(dialog, document.body) : <div className="confirm-back" hidden>{dialog.props.children}</div>}
    </div>
  );
}
