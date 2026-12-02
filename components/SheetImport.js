// An always-open "Import from Excel or CSV" card with a visible Import button and links to a sample sheet.
// `fields` are hidden inputs (event_id, tab ...). The action does the work and redirects back with a message.
export default function SheetImport({ title, help, action, fields = {}, sampleBase, id }) {
  return (
    <form action={action} encType="multipart/form-data" className="card import-card" id={id}>
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div className="import-head">
        <div><h2>{title}</h2><p className="muted small" style={{ margin: 0 }}>{help}</p></div>
        <div className="import-act">
          <input name="file" type="file" accept=".xlsx,.csv" required aria-label="Excel or CSV file" />
          <button>Import</button>
        </div>
      </div>
      <p className="muted small" style={{ margin: '8px 0 0' }}>The first row must hold the column names. Up to 1000 rows. <a href={`${sampleBase}&format=xlsx`}>Download the sample Excel sheet</a> or <a href={`${sampleBase}&format=csv`}>the sample CSV</a>.</p>
    </form>
  );
}
