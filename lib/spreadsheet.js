// Reading and writing spreadsheets for imports. Handles .xlsx and .csv. Not a "use server" file.
import ExcelJS from 'exceljs';

const FIELD_NAMES = {
  name: ['name', 'fullname', 'participantname', 'attendeename', 'yourname', 'guestname', 'contactname'],
  first: ['firstname', 'givenname'],
  last: ['lastname', 'surname', 'familyname'],
  email: ['email', 'emailaddress', 'emailid', 'mail', 'youremail', 'workemail'],
  phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'contact', 'contactnumber', 'whatsapp', 'telephone'],
  company: ['company', 'companyname', 'organisation', 'organization', 'org', 'employer', 'business'],
  job_title: ['jobtitle', 'designation', 'title', 'position', 'role'],
  status: ['status', 'registrationstatus', 'arrivalstatus'],
  invited_by: ['invitedby', 'inviter', 'invitedfrom'],
  side: ['type', 'side', 'guesttype', 'hostorguest'],
  cab: ['cab', 'cabservice', 'needscab', 'transport', 'cabrequired'],
  reason: ['reason', 'absencereason', 'reasonfornotattending'],
  pickup: ['pickupaddress', 'pickup', 'pickuplocation'],
  drop: ['dropaddress', 'drop', 'droplocation'],
  password: ['password', 'pass', 'temporarypassword'],
};
const lookup = {};
for (const [field, names] of Object.entries(FIELD_NAMES)) for (const n of names) lookup[n] = field;
const norm = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Turn any cell value (text, number, date, hyperlink, formula) into a plain trimmed string.
function cellText(v) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object') {
    if (v.text != null) return cellText(v.text);
    if (v.richText) return v.richText.map((t) => t.text).join('').trim();
    if (v.result != null) return cellText(v.result);
    if (v.hyperlink) return String(v.hyperlink).replace(/^mailto:/i, '').trim();
    return '';
  }
  return String(v).trim();
}

function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      rows.push(row); row = [];
    } else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.map((r) => r.map((x) => x.trim()));
}

// Returns { rows: [{ _row, name, email, phone, company, job_title, status, password }], ignored: [header names] }
export async function readSheet(buffer, filename) {
  const ext = String(filename).toLowerCase().split('.').pop();
  let grid = [];
  if (ext === 'csv' || ext === 'txt') {
    grid = parseCsv(buffer.toString('utf8'));
  } else if (ext === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const ws = wb.worksheets.find((w) => w.actualRowCount > 0);
    if (!ws) return { rows: [], ignored: [] };
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells = [];
      for (let c = 1; c <= ws.actualColumnCount; c++) cells.push(cellText(row.getCell(c).value));
      grid.push(cells);
    });
  } else {
    throw new Error('Please upload an .xlsx or .csv file. (In Excel: File, Save As, choose Excel Workbook or CSV.)');
  }
  grid = grid.filter((r) => r.some((x) => x !== ''));
  if (grid.length === 0) return { rows: [], ignored: [] };
  const header = grid[0];
  const map = header.map((h) => lookup[norm(h)] || null);
  const ignored = header.filter((h, i) => h && !map[i]);
  const rows = grid.slice(1).map((cells, i) => {
    const o = { _row: i + 2 };
    map.forEach((f, idx) => { if (f && o[f] === undefined) o[f] = cells[idx] || ''; });
    if (!o.name && (o.first || o.last)) o.name = [o.first, o.last].filter(Boolean).join(' ');
    return o;
  });
  return { rows, ignored, hasEmail: map.includes('email') };
}

const TEMPLATES = {
  registrations: {
    head: ['Full name', 'Email', 'Phone', 'Company', 'Job title', 'Status', 'Password'],
    widths: [24, 30, 16, 22, 20, 12, 16],
    rows: [
      ['Meera Kapoor', 'meera@example.com', '+91 98765 43210', 'Bluepeak Studio', 'Design Lead', 'confirmed', ''],
      ['Arjun Nair', 'arjun@example.com', '+91 91234 56789', 'Orbit Systems', 'Engineer', 'confirmed', ''],
      ['Sneha Rao', 'sneha@example.com', '', 'Finch & Co', 'Marketing Head', 'waitlisted', 'MyChosenPass1'],
    ],
    note: 'Only Full name and Email are required. Status can be pending, confirmed, waitlisted, cancelled or attended (blank = confirmed). Password is optional (8+ characters): leave it blank to email a temporary one.',
  },
  guests: {
    head: ['Name', 'Email', 'Phone', 'Company', 'Designation', 'Status', 'Invited by', 'Type', 'Cab', 'Pickup address', 'Drop address'],
    widths: [24, 30, 18, 24, 20, 14, 16, 10, 8, 28, 28],
    rows: [
      ['Dr. Leela Menon', 'leela@example.com', '+91 98765 11111', 'Menon Research', 'Director', 'confirmed', 'Kannha', 'Guest', 'Yes', 'Andheri East, Mumbai', 'Hotel Courtyard'],
      ['Rahul Verma', '', '+91 98765 22222', 'Verma Group', 'Founder', 'invited', '', 'Host', 'No', '', ''],
    ],
    note: 'Only Name is required. Email and Phone are optional but needed to contact the person later. Status can be invited, confirmed, attended or not attended (blank = invited); Yes and No also work for attended and not attended. Type is Guest or Host. Cab is Yes or No; pickup and drop addresses fill the cab pickup list.',
  },
};

export async function buildTemplateXlsx(kind) {
  const t = TEMPLATES[kind];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(kind === 'guests' ? 'Guests' : 'Registrations');
  ws.addRow(t.head).font = { bold: true };
  t.widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  for (const r of t.rows) ws.addRow(r);
  const help = wb.addWorksheet('How to fill this');
  help.getColumn(1).width = 110;
  help.addRow(['Fill the first sheet, then upload it. Delete the three sample rows first.']);
  help.addRow([t.note]);
  help.addRow(['Column names can be in any order. Extra columns are ignored.']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function buildTemplateCsv(kind) {
  const t = TEMPLATES[kind];
  const cell = (x) => (/[",\n]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x);
  return [t.head, ...t.rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
