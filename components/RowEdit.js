'use client';
import { useEffect, useRef, useState } from 'react';
import { Pencil, Save } from '@/components/icons.js';

// Edit button for a table row. The row's fields are read-only until the button is pressed; then the same button becomes Save.
// It lives inside the row's own <form>, so Save posts exactly what the row's fields contain.
export default function RowEdit({ row = 'tr' }) {
  const [editing, setEditing] = useState(false);
  const ref = useRef(null);
  const tr = () => ref.current && ref.current.closest(row);
  const controls = () => (tr() ? [...tr().querySelectorAll('input[form], select[form]')].filter((c) => c.type !== 'hidden') : []);
  useEffect(() => { const t = tr(); if (t) t.classList.add('ro'); controls().forEach((c) => { c.disabled = true; }); }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && editing) stop(true); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });
  function start() {
    const t = tr(); if (!t) return;
    t.classList.remove('ro'); t.classList.add('editing');
    const cs = controls(); cs.forEach((c) => { c.disabled = false; });
    const first = cs.find((c) => c.type !== 'checkbox'); if (first) first.focus();
    setEditing(true);
  }
  function stop(reset) {
    const t = tr(); if (!t) return;
    if (reset) controls().forEach((c) => { if (c.type === 'checkbox') c.checked = c.defaultChecked; else if (c.tagName === 'SELECT') [...c.options].forEach((o) => { o.selected = o.defaultSelected; }); else c.value = c.defaultValue; });
    t.classList.add('ro'); t.classList.remove('editing');
    controls().forEach((c) => { c.disabled = true; });
    setEditing(false);
  }
  // Pressing the button while not editing only opens the row; while editing it submits (saves).
  return editing ? (
    <button ref={ref} className="small ib" title="Save your changes" aria-label="Save changes"><Save /></button>
  ) : (
    <button ref={ref} type="button" className="small ib" title="Edit" aria-label="Edit" onClick={start}><Pencil /></button>
  );
}
