import { db } from '@/lib/db.js';
import { isUuid } from '@/lib/format.js';
import ImportModal from '@/components/ImportModal.js';

// "Import from Excel or CSV" box, plus the result of the last import (when ?import=<id> is in the address).
export default async function ImportCard({ event, kind, action, importId, as }) {
  const run = isUuid(importId)
    ? await db.one('select * from import_runs where id = $1 and event_id = $2 and kind = $3', [importId, event.id, kind])
    : null;
  const hosts = as === 'hosts';
  const base = `/admin/events/${event.slug}/template?kind=${hosts ? 'hosts' : kind}`;
  const reg = kind === 'registrations';
  const s = run?.summary;
  return (
    <>
      {run ? (
        <div className="card">
          <h2>Import finished: {run.filename}</h2>
          <div className="row" style={{ gap: 26, margin: '6px 0 10px' }}>
            <div><b className="big">{s.created}</b><div className="muted small">{reg ? 'registered' : 'added'}</div></div>
            {reg ? <div><b className="big">{s.newAccounts}</b><div className="muted small">new accounts</div></div> : null}
            <div><b className="big">{s.already}</b><div className="muted small">already there</div></div>
            <div><b className="big">{s.skipped}</b><div className="muted small">skipped</div></div>
          </div>
          {reg && s.created > 0 ? <p className="muted small">{s.sendLogins ? 'New people were emailed their login (or the password you put in the sheet is active).' : 'No emails were sent. Use the Email tab to send each person their login.'}</p> : null}
          {s.ignored?.length ? <p className="muted small">Columns that were ignored: {s.ignored.join(', ')}.</p> : null}
          {s.rows?.length ? (
            <table>
              <thead><tr><th>Row</th><th>Name</th><th>Email</th><th>What happened</th></tr></thead>
              <tbody>{s.rows.map((r, i) => <tr key={i}><td>{r.row}</td><td>{r.name}</td><td>{r.email}</td><td className={r.result === 'skipped' ? 'late' : 'muted'}>{r.note}</td></tr>)}</tbody>
            </table>
          ) : null}
        </div>
      ) : null}

      <ImportModal title={`Import ${reg ? 'registrations' : hosts ? 'hosts' : 'guests'} from Excel or CSV`}>
        <p className="muted small" style={{ marginTop: 0 }}>
          {reg ? 'Export the registration form from your website as an Excel or CSV sheet and upload it here.' : hosts ? 'Upload your host list (the people from your side) as an Excel or CSV sheet. Everyone in it is added as a host.' : 'Upload your guest list as an Excel or CSV sheet.'} The first row must hold the column names. Not sure of the layout?
          {' '}<a href={`${base}&format=xlsx`}>Download the sample Excel sheet</a> or <a href={`${base}&format=csv`}>the sample CSV</a>.
        </p>
        <form action={action} encType="multipart/form-data">
          <input type="hidden" name="event_id" value={event.id} />
          <div className="form-grid">
            <div><label htmlFor={`f_${kind}`}>File (.xlsx or .csv, up to 1000 rows)</label><input id={`f_${kind}`} name="file" type="file" accept=".xlsx,.csv" required /></div>
            {reg ? (
              <div><label htmlFor="imp_status">Status for rows that have none</label>
                <select id="imp_status" name="status" defaultValue="confirmed">{['confirmed', 'pending', 'waitlisted'].map((x) => <option key={x}>{x}</option>)}</select></div>
            ) : null}
          </div>
          {reg ? (
            <details className="more-opts">
              <summary>More options</summary>
              <label style={{ marginTop: 10 }}>Logins for new people</label>
              <label className="opt"><input type="radio" name="login" value="temp" defaultChecked /> Email each new person a temporary password now</label>
              <label className="opt"><input type="radio" name="login" value="none" /> Do not email yet. I will send logins from the Email tab</label>
              <p className="muted small">If the sheet has a Password column (8+ characters), that password is used instead and nothing about it is emailed.</p>
            </details>
          ) : null}
          <button>Import</button>
        </form>
      </ImportModal>
    </>
  );
}
