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
// Column names the vendor-quote sheets understand (a different set: here "contact" is a person, not a phone number).
const QUOTE_FIELDS = {
  vendor: ['vendor', 'vendorname', 'supplier', 'suppliername', 'name', 'company', 'hotel', 'venue', 'hotelname', 'venuename'],
  category: ['category', 'type', 'kind', 'vendortype'],
  description: ['description', 'whatitcovers', 'covers', 'item', 'service', 'details', 'package', 'room', 'cartype'],
  amount: ['amount', 'amountrs', 'amountinr', 'price', 'rate', 'cost', 'quote', 'quoteamount', 'total'],
  unit: ['per', 'unit', 'priceper', 'pricingbasis', 'basis'],
  valid_until: ['validuntil', 'validtill', 'validupto', 'validity', 'expiry', 'expires', 'expirydate'],
  contact_name: ['contactname', 'contactperson', 'contact', 'person'],
  contact_phone: ['contactphone', 'phone', 'phonenumber', 'mobile', 'mobilenumber', 'whatsapp'],
  notes: ['notes', 'note', 'remarks', 'comments'],
};
const FIELD_SETS = {
  quotes: QUOTE_FIELDS,
  lines: {
    item: ['item', 'particulars', 'expense', 'expenseitem', 'description', 'name', 'head'],
    immediate: ['immediate', 'neednow', 'needednow', 'now', 'payfirst', 'advance', 'immediatepayment', 'immediateamount', 'amountnow'],
    later: ['later', 'neededlater', 'laterpayment', 'balance', 'afterevent', 'lateramount', 'amountlater'],
    payment_mode: ['paymentmode', 'mode', 'payment', 'paidvia'],
  },
  options: {
    kind: ['type', 'kind', 'flightorhotel'],
    name: ['name', 'airline', 'hotel', 'hotelname', 'vendor', 'airlineorhotel'],
    leg: ['leg', 'route', 'sector'],
    flight_no: ['flightno', 'flightnumber', 'flight'],
    on_date: ['date', 'ondate', 'departson', 'departureday', 'departuredate', 'departson'],
    dep_time: ['deptime', 'departstime', 'departsat', 'departat', 'departure', 'departuretime', 'departs'],
    arr_on: ['arriveson', 'arrivalday', 'arrivaldate', 'arrdate'],
    arr_time: ['arrtime', 'arrivestime', 'arrivesat', 'arriveat', 'arrival', 'arrivaltime', 'arrives'],
    check_in: ['checkin', 'checkindate'],
    check_out: ['checkout', 'checkoutdate'],
    room_type: ['room', 'roomtype'],
    rooms: ['rooms', 'noofrooms', 'numberofrooms'],
    address: ['address', 'hoteladdress'],
    distance: ['distance', 'distancefromvenue'],
    contact: ['contact', 'contactphone', 'phone', 'contactperson'],
    price: ['price', 'amount', 'rate', 'cost', 'fare', 'amountrs', 'amountinr'],
    notes: ['notes', 'note', 'remarks'],
  },
  itinerary: {
    type: ['type', 'kind'],
    title: ['title', 'item', 'what', 'session', 'name', 'activity'],
    starts_at: ['starts', 'start', 'startson', 'startsat', 'from', 'begins', 'startdate', 'startdatetime', 'date'],
    ends_at: ['ends', 'end', 'endson', 'endsat', 'to', 'until', 'enddate', 'enddatetime'],
    location: ['where', 'location', 'venue', 'place', 'room'],
    notes: ['notes', 'note', 'remarks', 'details'],
  },
};
const modeLookup = {};
for (const [mode, fields] of Object.entries(FIELD_SETS)) {
  modeLookup[mode] = {};
  for (const [field, names] of Object.entries(fields)) for (const n of names) modeLookup[mode][n] = field;
}
const quoteLookup = modeLookup.quotes;
const lookup = {};
for (const [field, names] of Object.entries(FIELD_NAMES)) for (const n of names) lookup[n] = field;
// "Needed now (Rs)" and "Email (required)" match "needednow" and "email": anything in brackets is ignored.
const norm = (h) => String(h || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]/g, '');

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
export async function readSheet(buffer, filename, mode = 'people') {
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
  const look = modeLookup[mode] || lookup;
  const map = header.map((h) => look[norm(h)] || null);
  const ignored = header.filter((h, i) => h && !map[i]);
  const rows = grid.slice(1).map((cells, i) => {
    const o = { _row: i + 2 };
    map.forEach((f, idx) => { if (f && o[f] === undefined) o[f] = cells[idx] || ''; });
    if (mode === 'people' && !o.name && (o.first || o.last)) o.name = [o.first, o.last].filter(Boolean).join(' ');
    return o;
  });
  return { rows, ignored, hasEmail: map.includes('email'), hasVendor: map.includes('vendor'), has: new Set(map.filter(Boolean)) };
}

const TEMPLATES = {
  registrations: {
    sheet: 'Registrations',
    head: ['Full name', 'Email', 'Phone', 'Company', 'Job title', 'Status', 'Password'],
    widths: [24, 30, 16, 22, 20, 12, 16],
    rows: [
      ['Meera Kapoor', 'meera.kapoor@example.com', '+91 98765 43210', 'Bluepeak Studio', 'Design Lead', 'confirmed', ''],
      ['Arjun Nair', 'arjun.nair@example.com', '+91 91234 56789', 'Orbit Systems', 'Engineer', 'confirmed', ''],
      ['Sneha Rao', 'sneha.rao@example.com', '+91 99887 76655', 'Finch & Co', 'Marketing Head', 'waitlisted', 'MyChosenPass1'],
      ['Vikram Shah', 'vikram.shah@example.com', '+91 98200 11223', 'Shah Logistics', 'Operations Manager', 'confirmed', ''],
      ['Ananya Bose', 'ananya.bose@example.com', '+91 97000 33445', 'Pixel Forge', 'Developer', 'pending', ''],
      ['Rohan Mehta', 'rohan.mehta@example.com', '+91 98111 55667', 'Mehta Capital', 'Analyst', 'confirmed', ''],
      ['Divya Iyer', 'divya.iyer@example.com', '+91 99000 77889', 'Harbor Health', 'Founder', 'confirmed', ''],
      ['Karan Malhotra', 'karan.malhotra@example.com', '', 'Malhotra Events', 'Director', 'pending', ''],
    ],
    note: 'Only Full name and Email are required. Status can be pending, confirmed, waitlisted, cancelled or attended (blank = confirmed). Password is optional (8+ characters): leave it blank to email a temporary one.',
  },
  guests: {
    sheet: 'Guests',
    head: ['Name', 'Email', 'Phone', 'Company', 'Designation', 'Status', 'Invited by', 'Type', 'Cab', 'Pickup address', 'Drop address'],
    widths: [24, 30, 18, 24, 20, 14, 16, 10, 8, 28, 28],
    rows: [
      ['Dr. Leela Menon', 'leela.menon@example.com', '+91 98765 11111', 'Menon Research', 'Director', 'confirmed', 'Kannha', 'Guest', 'Yes', 'Andheri East, Mumbai', 'Hotel Courtyard'],
      ['Suresh Pillai', 'suresh.pillai@example.com', '+91 98765 33333', 'Pillai & Sons', 'Managing Partner', 'invited', 'Rahul', 'Guest', 'No', '', ''],
      ['Neha Joshi', '', '+91 98765 44444', 'Joshi Media', 'Editor', 'confirmed', 'Kannha', 'Guest', 'Yes', 'Bandra West, Mumbai', 'Hotel Courtyard'],
      ['Imran Qureshi', 'imran.qureshi@example.com', '', 'Qureshi Textiles', 'CEO', 'invited', 'Rahul', 'Guest', 'No', '', ''],
      ['Pooja Deshmukh', 'pooja.deshmukh@example.com', '+91 98765 55555', 'Deshmukh Foods', 'Head of Sales', 'confirmed', '', 'Guest', 'Yes', 'Powai, Mumbai', 'Hotel Courtyard'],
    ],
    note: 'Only Name is required. Email and Phone are optional but needed to contact the person later. Status can be invited, confirmed, attended or not attended (blank = invited); Yes and No also work for attended and not attended. Type is Guest or Host (blank = Guest). Cab is Yes or No.',
  },
  hosts: {
    sheet: 'Hosts',
    head: ['Name', 'Email', 'Phone', 'Company', 'Designation', 'Status', 'Invited by', 'Cab', 'Pickup address', 'Drop address'],
    widths: [24, 30, 18, 24, 20, 14, 16, 8, 28, 28],
    rows: [
      ['Rahul Verma', 'rahul.verma@avacast.example', '+91 98765 22222', 'Avacast', 'Founder', 'confirmed', '', 'No', '', ''],
      ['Kannha Sharma', 'kannha.sharma@avacast.example', '+91 98765 66666', 'Avacast', 'Head of Events', 'confirmed', '', 'No', '', ''],
      ['Priya Nambiar', 'priya.nambiar@avacast.example', '+91 98765 77777', 'Avacast', 'Client Partner', 'invited', 'Kannha', 'Yes', 'Koramangala, Bengaluru', 'Hotel Courtyard'],
      ['Aarav Singh', 'aarav.singh@avacast.example', '+91 98765 88888', 'Avacast', 'Operations Lead', 'confirmed', 'Rahul', 'No', '', ''],
      ['Tara Kulkarni', '', '+91 98765 99999', 'Avacast', 'Hospitality Coordinator', 'invited', 'Kannha', 'No', '', ''],
      ['Dev Patel', 'dev.patel@avacast.example', '+91 98765 12121', 'Avacast', 'Production Manager', 'confirmed', 'Rahul', 'Yes', 'Andheri East, Mumbai', 'Venue'],
    ],
    note: 'These people are added as Hosts. Only Name is required. Status can be invited, confirmed, attended or not attended (blank = invited). Cab is Yes or No.',
  },
  quotes_venue: {
    sheet: 'Venue and hotels', quotes: true,
    head: ['Vendor', 'Category', 'What it covers', 'Amount (Rs)', 'Per', 'Valid until', 'Contact name', 'Contact phone', 'Notes'],
    widths: [26, 14, 40, 14, 14, 14, 20, 18, 34],
    rows: [
      ['Hotel Raj Palace', 'Hotel', 'Deluxe twin room, breakfast included', 85000, 'per night', '2027-02-28', 'Mr. Chauhan', '+91 141 555 0100', 'Block of 12 rooms, free cancellation till 10 days before'],
      ['Hotel Rajmahal', 'Hotel', 'Executive room with airport pickup', 72000, 'per night', '2027-02-15', 'Ms. Kapoor', '+91 141 555 0200', ''],
      ['Pink City Convention Centre', 'Venue', 'Main hall for 200 people, sound system included', 240000, 'per day', '2027-03-01', 'Mr. Rathore', '+91 98290 11111', 'AV extra above 8 hours'],
      ['Jaipur Heritage Banquets', 'Banquet hall', 'Garden lawn and hall, 150 guests', 180000, 'per day', '2027-03-10', 'Mrs. Sethi', '+91 98290 22222', ''],
      ['Aravali Resort', 'Resort', 'Off-site retreat, 3 nights, 40 rooms', 560000, 'lump sum', '2027-01-31', 'Mr. Bhatia', '+91 98290 33333', 'Meals not included'],
    ],
    note: 'Category can be Venue, Hotel, Banquet hall or Resort. Only Vendor is required. Amount is a number in rupees. Valid until is a date (2027-03-01). Per says how the amount is charged (per night, per day, lump sum).',
  },
  quotes_meals: {
    sheet: 'Meals and drinks', quotes: true,
    head: ['Vendor', 'Category', 'What it covers', 'Amount (Rs)', 'Per', 'Valid until', 'Contact name', 'Contact phone', 'Notes'],
    widths: [26, 16, 40, 14, 14, 14, 20, 18, 34],
    rows: [
      ['Sharma Caterers', 'Dinner', 'Gala dinner, 3 starters, 4 mains, 2 desserts', 1450, 'per head', '2027-03-05', 'Mr. Sharma', '+91 98100 11111', 'Minimum 100 guests'],
      ['Sharma Caterers', 'Lunch', 'Buffet lunch, veg and non-veg', 950, 'per head', '2027-03-05', 'Mr. Sharma', '+91 98100 11111', ''],
      ['Cocktail Co', 'Cocktails', 'Open bar, 3 hours, 2 bartenders', 90000, 'lump sum', '2027-03-05', 'Ms. Dsouza', '+91 98100 22222', 'Premium spirits +25%'],
      ['Chai Point Events', 'Tea and snacks', 'Tea and snacks stall, two sessions', 38000, 'per day', '2027-03-10', 'Mr. Gupta', '+91 98100 33333', ''],
      ['Morning Bites', 'Breakfast', 'Continental and Indian breakfast', 450, 'per head', '2027-03-05', 'Ms. Anand', '+91 98100 44444', ''],
    ],
    note: 'Category can be Dinner, Cocktails, Lunch, Breakfast, Tea and snacks or Catering. Only Vendor is required. Amount is a number in rupees. Per can be per head, per day or lump sum.',
  },
  quotes_gifts: {
    sheet: 'Gifts', quotes: true,
    head: ['Vendor', 'Category', 'What it covers', 'Amount (Rs)', 'Per', 'Valid until', 'Contact name', 'Contact phone', 'Notes'],
    widths: [26, 16, 40, 14, 14, 14, 20, 18, 34],
    rows: [
      ['Gift House', 'Return gifts', 'Leather diary and pen set with logo', 650, 'per piece', '2027-02-20', 'Ms. Arora', '+91 98200 55555', 'Lead time 10 days'],
      ['Khadi Crafts', 'Return gifts', 'Handloom stole in gift box', 520, 'per piece', '2027-02-25', 'Mr. Jain', '+91 98200 66666', ''],
      ['Welcome Co', 'Welcome kit', 'Tote bag, notebook, water bottle, badge holder', 780, 'per kit', '2027-02-20', 'Ms. Bhatt', '+91 98200 77777', 'Branding on bag'],
      ['Sweet Memories', 'Gifts', 'Mithai hamper, 500 g', 420, 'per hamper', '2027-03-01', 'Mr. Agarwal', '+91 98200 88888', ''],
    ],
    note: 'Category can be Gifts, Return gifts or Welcome kit. Only Vendor is required. Amount is a number in rupees. Per can be per piece, per kit or lump sum.',
  },
  quotes_other: {
    sheet: 'Cabs and others', quotes: true,
    head: ['Vendor', 'Category', 'What it covers', 'Amount (Rs)', 'Per', 'Valid until', 'Contact name', 'Contact phone', 'Notes'],
    widths: [26, 14, 40, 14, 14, 14, 20, 18, 34],
    rows: [
      ['Jaipur Cabs', 'Cab', 'Sedan, airport pickup or drop', 1800, 'per trip', '2027-03-31', 'Mr. Yadav', '+91 98290 44444', 'Waiting up to 30 minutes free'],
      ['Jaipur Cabs', 'Cab', 'Innova, 8 hours, 80 km', 4200, 'per day', '2027-03-31', 'Mr. Yadav', '+91 98290 44444', ''],
      ['Royal Coaches', 'Cab', 'Tempo Traveller, 12 seats, full day', 7500, 'per day', '2027-03-31', 'Mr. Khan', '+91 98290 55555', 'Fuel included'],
      ['Skyline Sound', 'AV and sound', 'PA system, 2 mics, projector', 55000, 'per day', '2027-03-01', 'Mr. Dey', '+91 98290 66666', ''],
      ['Click Studio', 'Photography', 'Two photographers, one videographer', 80000, 'per day', '2027-03-01', 'Ms. Roy', '+91 98290 77777', ''],
    ],
    note: 'Use this sheet for cabs and anything else (AV and sound, decor, photography, printing). Category is free text. Only Vendor is required. Amount is a number in rupees.',
  },
  budget_lines: {
    sheet: 'Budget lines',
    head: ['Item', 'Needed now (Rs)', 'Needed later (Rs)', 'Payment mode'],
    widths: [36, 18, 18, 18],
    rows: [
      ['Venue booking', 120000, 120000, 'Bank transfer'],
      ['Hotel rooms (12 rooms, 2 nights)', 85000, 85000, 'Bank transfer'],
      ['Dinner and cocktails', 90000, 150000, 'Cheque'],
      ['Return gifts (150 pieces)', 50000, 47500, 'UPI'],
      ['Cabs and airport transfers', 25000, 20000, 'Cash'],
      ['AV, sound and stage', 55000, 0, 'Bank transfer'],
      ['Photography and video', 40000, 40000, 'UPI'],
    ],
    note: 'Only Item is required. "Needed now" is money to pay immediately (advances), "Needed later" is the balance. Leave an amount blank for 0. Payment mode is free text (cash, cheque, UPI, bank transfer).',
  },
  hotel_flights: {
    sheet: 'Hotel and flights',
    head: ['Type', 'Name', 'Flight no.', 'Route', 'Departs on', 'Departs at', 'Arrives on', 'Arrives at', 'Check-in', 'Check-out', 'Room', 'Rooms', 'Address', 'Distance from venue', 'Contact', 'Price (Rs)', 'Notes'],
    widths: [10, 24, 12, 22, 13, 11, 13, 11, 13, 13, 18, 8, 28, 18, 18, 12, 28],
    rows: [
      ['Flight', 'IndiGo', '6E 204', 'Delhi to Jaipur', '2027-03-17', '07:30', '2027-03-17', '08:40', '', '', '', '', '', '', '', 5200, 'Cabin bag only'],
      ['Flight', 'Air India', 'AI 887', 'Delhi to Jaipur', '2027-03-17', '09:15', '2027-03-17', '10:25', '', '', '', '', '', '', '', 6100, ''],
      ['Flight', 'Akasa Air', 'QP 1719', 'Mumbai to Jaipur', '2027-03-17', '06:00', '2027-03-17', '07:50', '', '', '', '', '', '', '', 5800, ''],
      ['Hotel', 'Hotel Raj Palace', '', '', '', '', '', '', '2027-03-17', '2027-03-19', 'Deluxe twin', 12, 'MI Road, Jaipur', '4 km', '+91 141 555 0100', 6500, 'Breakfast included'],
      ['Hotel', 'Hotel Rajmahal', '', '', '', '', '', '', '2027-03-17', '2027-03-19', 'Executive room', 12, 'Sawai Ram Singh Road, Jaipur', '6 km', '+91 141 555 0200', 5800, ''],
      ['Hotel', 'Pink City Inn', '', '', '', '', '', '', '2027-03-17', '2027-03-19', 'Standard double', 10, 'Bani Park, Jaipur', '8 km', '+91 141 555 0300', 3900, ''],
    ],
    note: 'Type is Flight or Hotel. Name is the airline or the hotel (required). For flights fill Flight no., Route, Departs and Arrives. For hotels fill Check-in, Check-out, Room, Rooms and Address. Dates are written 2027-03-17 and times 07:30. Price is a number in rupees.',
  },
  itinerary: {
    sheet: 'Itinerary',
    head: ['Type', 'Title', 'Starts', 'Ends', 'Where', 'Notes'],
    widths: [12, 38, 20, 20, 26, 34],
    rows: [
      ['pickup', 'Airport pickup for arriving guests', '2027-03-17 08:00', '2027-03-17 12:00', 'Jaipur Airport, Terminal 2', 'Cab desk outside arrivals'],
      ['hotel', 'Hotel check-in', '2027-03-17 14:00', '2027-03-17 18:00', 'Hotel Raj Palace', ''],
      ['meal', 'Welcome dinner', '2027-03-17 20:00', '2027-03-17 22:30', 'Garden lawn, Hotel Raj Palace', 'Dress code: smart casual'],
      ['session', 'Registration and tea', '2027-03-18 09:30', '2027-03-18 10:00', 'Main Hall foyer', ''],
      ['session', 'Opening keynote', '2027-03-18 10:00', '2027-03-18 11:00', 'Main Hall', ''],
      ['meal', 'Lunch', '2027-03-18 13:00', '2027-03-18 14:00', 'Banquet hall', ''],
      ['transfer', 'Transfer to the airport', '2027-03-18 18:30', '2027-03-18 20:00', 'Hotel lobby', 'Vans leave every 30 minutes'],
    ],
    note: 'Type is one of session, flight, pickup, transfer, hotel, meal or other (blank = session). Title is required. Starts and Ends can be written 2027-03-17 08:00 or 17/03/2027 08:00. Everything imported here is for everyone; give an item to one guest or group afterwards.',
  },
};

export const TEMPLATE_KINDS = Object.keys(TEMPLATES);
export async function buildTemplateXlsx(kind) {
  const t = TEMPLATES[kind];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(t.sheet);
  ws.addRow(t.head).font = { bold: true };
  t.widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  for (const r of t.rows) ws.addRow(r);
  const help = wb.addWorksheet('How to fill this');
  help.getColumn(1).width = 110;
  help.addRow(['Fill the first sheet, then upload it. The rows in it are only examples: replace or delete them first.']);
  help.addRow([t.note]);
  help.addRow(['Column names can be in any order. Extra columns are ignored.']);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function buildTemplateCsv(kind) {
  const t = TEMPLATES[kind];
  const cell = (x) => (/[",\n]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x);
  return [t.head, ...t.rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';
}
