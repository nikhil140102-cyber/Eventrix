'use client';
import { useState } from 'react';
import { Calendar, Flag, Person, StatusIcon } from '@/components/icons.js';

// Compact controls for the plan rows: a symbol on screen, the real <select>/<input> invisibly on top so it still posts with the form.

// Status (progress ring) or stage priority (flag + number). options = [[value, label], ...]
export function IconSelect({ kind, form, name, defaultValue, options, label }) {
  const [v, setV] = useState(String(defaultValue ?? ''));
  const text = (options.find(([k]) => String(k) === v) || [])[1] || '';
  return (
    <span className={`pick ${kind === 'status' ? `st-${v}` : 'prio'}`} title={`${label}: ${text}`}>
      {kind === 'status' ? <StatusIcon value={v} /> : <><Flag /><b>{v}</b></>}
      <select form={form} name={name} value={v} onChange={(e) => setV(e.target.value)} aria-label={label}>
        {options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </span>
  );
}

const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

// Who it is assigned to: their initials, or a person outline when unassigned.
export function PersonSelect({ form, name, defaultValue, people }) {
  const [v, setV] = useState(defaultValue || '');
  const who = people.find((p) => p.id === v);
  return (
    <span className={`pick who${who ? ' on' : ''}`} title={who ? `Assigned to ${who.name}` : 'Unassigned'}>
      {who ? <b className="avatar">{initials(who.name)}</b> : <Person />}
      <select form={form} name={name} value={v} onChange={(e) => setV(e.target.value)} aria-label="Assigned to">
        <option value="">Unassigned</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    </span>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${Number(v.slice(8))} ${MONTHS[Number(v.slice(5, 7)) - 1]}` : '');

// A date: calendar symbol, plus the short date when one is set. Clicking opens the browser's date picker.
export function DateSelect({ form, name, defaultValue, label = 'Due', late = false }) {
  const [v, setV] = useState(defaultValue || '');
  return (
    <span className={`pick date${v ? ' on' : ''}${late ? ' late' : ''}`} title={v ? `${label}: ${short(v)}${late ? ' (overdue)' : ''}` : `${label}: not set`}>
      <Calendar />{v ? <b>{short(v)}</b> : null}
      <input form={form} name={name} type="date" value={v} onChange={(e) => setV(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker(); } catch {} }} aria-label={label} />
    </span>
  );
}
