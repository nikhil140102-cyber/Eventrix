import { Hid } from '@/components/EventFrame.js';
import { saveAsTemplate } from '@/app/actions/setup.js';

// "Save as a template" form. Shown on the Plan and Checklist tabs to people who may create events.
export default function TemplateCard({ event, tab }) {
  return (
    <form action={saveAsTemplate} className="card">
      <h2>Save this plan as a template</h2>
      <p className="muted small">Keep this event&apos;s plan (stages, tasks, priorities, who each task depends on) and its event-day checklist, together with its type, format and features, so future events can start from it. Dates are kept as days before or after the start. Saving under a name that already exists replaces that template.</p>
      <Hid eventId={event.id} tab={tab} />
      <label htmlFor={`tpl_${tab}`}>Template name</label>
      <input id={`tpl_${tab}`} name="template_name" required maxLength={60} defaultValue={event.title} />
      <button>Save as template</button>
    </form>
  );
}
