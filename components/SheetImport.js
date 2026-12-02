import ImportModal from '@/components/ImportModal.js';

// "Import from Excel" button that opens a pop-up with the file box, an Import button and links to a sample sheet.
// `fields` are hidden inputs (event_id, tab ...). The action does the work and redirects back with a message.
export default function SheetImport({ title, help, action, fields = {}, sampleBase, id }) {
  return (
    <ImportModal title={title}>
      <form action={action} encType="multipart/form-data" id={id}>
        {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <p className="muted small" style={{ margin: '0 0 12px' }}>{help}</p>
        <label htmlFor={`file_${id || 'x'}`}>File (.xlsx or .csv, up to 1000 rows)</label>
        <input id={`file_${id || 'x'}`} name="file" type="file" accept=".xlsx,.csv" required />
        <p className="muted small" style={{ margin: '10px 0 0' }}>The first row must hold the column names. <a href={`${sampleBase}&format=xlsx`}>Download the sample Excel sheet</a> or <a href={`${sampleBase}&format=csv`}>the sample CSV</a>.</p>
        <button>Import</button>
      </form>
    </ImportModal>
  );
}
