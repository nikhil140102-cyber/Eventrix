'use client';

import { useState } from 'react';
import KindPicker from '@/components/KindPicker.js';
import FormatPicker from '@/components/FormatPicker.js';

// The "New event" form. Picking a saved template fills in the type, format, capacity and description.
// The template's features and plan are added when the event is created.
export default function NewEventForm({ action, kinds, formats, templates }) {
  const [templateId, setTemplateId] = useState('');
  const s = templates.find((t) => t.id === templateId)?.settings || {};
  return (
    <form action={action} className="card narrow-form" id="new">
      <h2>New event</h2>
      {templates.length > 0 ? (
        <div className="field-narrow" style={{ marginBottom: 6 }}>
          <label htmlFor="template_id">Start from</label>
          <select id="template_id" name="template_id" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            <option value="">A blank event (standard plan)</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <div className="muted small" style={{ marginTop: 4 }}>A template fills in the type, format, features, plan and description. You can change anything afterwards. Choose it first, because choosing a different template replaces the fields below.</div>
        </div>
      ) : null}
      <div className="form-grid">
        <div className="span-2"><label htmlFor="title">Title</label><input id="title" name="title" required /></div>
        <div><label htmlFor="starts_at">Starts (IST)</label><input id="starts_at" name="starts_at" type="datetime-local" /></div>
        <div><label htmlFor="ends_at">Ends (IST)</label><input id="ends_at" name="ends_at" type="datetime-local" /></div>
      </div>
      <div key={templateId}>
        <div className="form-grid">
          <FormatPicker formats={formats} defaultFormat={s.format || 'offline'} />
          <div><label htmlFor="capacity">Capacity (seats)</label><input id="capacity" name="capacity" type="number" min="0" defaultValue={s.capacity ?? ''} /></div>
          <div><KindPicker kinds={kinds} defaultKind={s.kind || 'mice'} defaultOther={s.kind_other || ''} /></div>
        </div>
        <div className="split-2">
          <div><label htmlFor="description">Description</label>
            <textarea id="description" name="description" rows={5} defaultValue={s.description || ''} /></div>
          <div><label htmlFor="agenda">Agenda</label>
            <textarea id="agenda" name="agenda" rows={5} placeholder={'One line per session, for example:\n10:00  Registration and coffee\n10:45  Opening keynote (Dr. Leela Menon)\n12:45  Lunch and networking'} />
            <div className="muted small" style={{ marginTop: 4 }}>Optional. Guests see it line by line. You can change it later on the Details tab.</div></div>
        </div>
      </div>
      <button>Create event</button>
    </form>
  );
}
