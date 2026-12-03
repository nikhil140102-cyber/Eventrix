import { notFound, redirect } from 'next/navigation';
import Dash from '@/components/Dash.js';
import LiveResults from '@/components/LiveResults.js';
import { Alert, Badge, PageHead } from '@/components/ui.js';
import { passCode } from '@/lib/qrpass.js';
import { qrSvg } from '@/lib/qr.js';
import { castVote, submitFeedback } from '@/app/actions/attendee.js';
import { deleteMyDocument, uploadDocument } from '@/app/actions/documents.js';
import { requireUser } from '@/lib/auth.js';
import { can } from '@/lib/permissions.js';
import { db } from '@/lib/db.js';
import { fmt, fmtDay, fmtTime, joinLink, whereText } from '@/lib/format.js';
import { eventFeatures } from '@/lib/features.js';
import { DOC_LABEL, DOC_TYPES } from '@/lib/docstore.js';
import { getSetting } from '@/lib/settings.js';

export const dynamic = 'force-dynamic';

const TYPE_LABEL = { session: 'Session', flight: 'Flight', cab: 'Cab', pickup: 'Pickup', transfer: 'Transfer', hotel: 'Hotel', meal: 'Meal', other: 'Item' };
const BOOKING_NAME = { cab: 'Cab', flight: 'Flight', hotel: 'Hotel', other: 'Booking' };
const waLink = (n) => `https://wa.me/${String(n).replace(/\D/g, '')}`;

function Contact({ c }) {
  return (
    <p style={{ margin: '.4rem 0' }}>
      <b>{c.name}</b> {c.role_title ? `· ${c.role_title}` : ''}<br />
      <span className="muted small">{[c.phone, c.email].filter(Boolean).join(' · ')}</span>
      {c.whatsapp ? <> <a className="btn small secondary" style={{ marginTop: 0 }} href={waLink(c.whatsapp)} target="_blank" rel="noreferrer">WhatsApp</a></> : null}
    </p>
  );
}

// One cab, flight or hotel booking as a card. Driver details show only when they were filled in.
function BookingCard({ b, tz, title }) {
  const when = [b.starts_at ? fmt(b.starts_at, tz) : '', b.ends_at ? `to ${fmt(b.ends_at, tz)}` : ''].filter(Boolean).join(' ');
  const route = b.kind === 'cab' && (b.from_place || b.to_place) ? `${b.from_place || '...'} → ${b.to_place || '...'}` : '';
  const hasDriver = b.kind === 'cab' && (b.driver_name || b.driver_phone || b.vehicle_no);
  return (
    <div className={`bk-card bk-${b.kind}`}>
      <div className="bk-head"><b>{title}</b> <Badge tone={b.status === 'booked' ? 'green' : b.status === 'cancelled' ? 'red' : 'amber'}>{b.status}</Badge></div>
      {when ? <div className="muted small">{when}</div> : null}
      {route ? <div className="small">{route}</div> : null}
      {b.reference ? <div className="small">{b.kind === 'flight' ? 'PNR' : 'Reference'}: <b>{b.reference}</b></div> : null}
      {hasDriver ? (
        <div className="bk-driver small">
          <span className="muted">Driver</span>{' '}
          {b.driver_name ? <b>{b.driver_name}</b> : null}
          {b.driver_phone ? <> · <a href={`tel:${String(b.driver_phone).replace(/[^+\d]/g, '')}`}>{b.driver_phone}</a></> : null}
          {b.vehicle_no ? <> · <span>{b.vehicle_no}</span></> : null}
        </div>
      ) : null}
      {b.details ? <div className="small" style={{ whiteSpace: 'pre-wrap' }}>{b.details}</div> : null}
    </div>
  );
}

export default async function PortalEvent({ params, searchParams }) {
  const { slug } = await params;
  const sp = await searchParams;
  const user = await requireUser();

  // The view only returns events this person is registered for.
  const event = await db.one(`select * from v_attendee_portal where user_id = $1 and slug = $2`, [user.id, slug]);
  if (!event) notFound();
  if (!(await can(user.id, 'portal.view', event.event_id))) redirect('/forbidden');
  const confirmed = ['confirmed', 'attended'].includes(event.registration_status);
  const [ev, features, mine] = await Promise.all([
    db.one('select * from events where id = $1', [event.event_id]),
    eventFeatures(event.event_id),
    db.one('select group_id from registrations where id = $1', [event.registration_id]),
  ]);
  const groupId = mine?.group_id || null;
  const gated = ['pending', 'rejected'].includes(event.registration_status);
  const retention = Number(await getSetting('document_retention_days')) || 30;

  // Support: my group's contact, the general contacts and the escalation contact.
  const contacts = features.has('support')
    ? await db.rows(
        `select * from event_contacts where event_id = $1 and not is_escalation and (group_id is null or group_id = $2) order by (group_id is null), position`,
        [event.event_id, groupId]
      )
    : [];
  const escalation = features.has('support')
    ? await db.rows(`select * from event_contacts where event_id = $1 and is_escalation and (group_id is null or group_id = $2) order by position`, [event.event_id, groupId])
    : [];
  const support = (contacts.length > 0 || escalation.length > 0) ? (
    <div className="card" id="support"><h2>Contacts and support</h2>
      {contacts.map((c) => <Contact key={c.id} c={c} />)}
      {escalation.length > 0 ? (
        <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
          <p className="muted small" style={{ margin: '0 0 4px' }}>If your contact cannot help, message us on WhatsApp or by email and we will respond as soon as we can.</p>
          {escalation.map((c) => <Contact key={c.id} c={c} />)}
        </div>
      ) : null}
    </div>
  ) : null;

  if (gated) {
    return (
      <Dash active={`event:${event.slug}`}>
        <PageHead title={<>{event.title} <Badge>{event.registration_status}</Badge></>} sub={`${fmt(event.starts_at, event.timezone) || 'Date to be announced'} · ${whereText(ev)}`} />
        <Alert error={sp.error} notice={sp.notice} />
        {event.registration_status === 'pending' ? (
          <p className="alert info">Your registration is waiting for approval. We will email you as soon as it is accepted, and your itinerary will appear here.</p>
        ) : (
          <p className="alert error">Your registration was not accepted this time. If you think this is a mistake, please contact us.</p>
        )}
        <div className="card"><p>{event.description}</p></div>
        {support}
      </Dash>
    );
  }

  // The Guests/Hosts rows that are this person (items and bookings can be given to a row even when that person had no login then).
  const myGuestIds = (await db.rows(
    `select g.id from guests g left join registrations r on r.id = g.registration_id where g.event_id = $1 and (r.user_id = $2 or lower(btrim(g.email)) = lower($3))`,
    [event.event_id, user.id, user.email || '']
  )).map((x) => x.id);
  const items = features.has('itinerary')
    ? await db.rows(
        `select * from itinerary_items where event_id = $1 and (user_id = $2 or guest_id = any($4::uuid[]) or (user_id is null and guest_id is null and (group_id is null or group_id = $3))) order by starts_at nulls last, created_at`,
        [event.event_id, user.id, groupId, myGuestIds]
      )
    : [];
  const passGuest = confirmed
    ? await db.one(
        `select g.id from guests g left join registrations r on r.id = g.registration_id
          where g.event_id = $1 and g.side = 'guest' and (r.user_id = $2 or lower(btrim(g.email)) = lower($3)) order by (r.user_id = $2) desc nulls last limit 1`,
        [event.event_id, user.id, user.email || '']
      )
    : null;
  const bookings = features.has('travel') ? await db.rows('select * from travel_bookings where event_id = $1 and (user_id = $2 or guest_id = any($3::uuid[])) order by starts_at nulls last', [event.event_id, user.id, myGuestIds]) : [];
  // Cab, flight and hotel bookings sit in the itinerary as cards between the other items.
  const inItinerary = features.has('itinerary');
  const timeline = [
    ...items.map((x) => ({ key: `i${x.id}`, type: x.type, title: x.title, sub: '', starts_at: x.starts_at, ends_at: x.ends_at, location: x.location, notes: x.notes })),
    ...(inItinerary ? bookings.map((b) => ({ key: `b${b.id}`, type: b.kind, title: `${BOOKING_NAME[b.kind] || 'Booking'}${b.provider ? ` · ${b.provider}` : ''}`, starts_at: b.starts_at, ends_at: b.ends_at, booking: b })) : []),
  ].sort((a, b) => (a.starts_at ? new Date(a.starts_at).getTime() : Infinity) - (b.starts_at ? new Date(b.starts_at).getTime() : Infinity));
  const now = Date.now();
  const next = timeline.find((x) => x.starts_at && new Date(x.ends_at || x.starts_at).getTime() >= now) || null;
  const days = [];
  for (const x of timeline) {
    const label = x.starts_at ? fmtDay(x.starts_at, event.timezone) : 'Time to be confirmed';
    const last = days[days.length - 1];
    if (last && last.label === label) last.rows.push(x);
    else days.push({ label, rows: [x] });
  }
  const docs = features.has('documents') && confirmed ? await db.rows('select id, doc_type, file_name, status, note, delete_after from guest_documents where event_id = $1 and (user_id = $2 or guest_id = any($3::uuid[])) order by uploaded_at', [event.event_id, user.id, myGuestIds]) : [];
  const extras = await db.rows('select * from event_extras where event_id = $1 and (user_id is null or user_id = $2) order by position', [event.event_id, user.id]);
  const guests = features.has('guest_list') ? await db.rows('select name, company, kind from v_guest_list where event_id = $1 order by name', [event.event_id]) : [];
  const polls = confirmed && features.has('polls')
    ? await db.rows(`select * from polls where event_id = $1 and status in ('open','closed') order by created_at`, [event.event_id])
    : [];
  for (const p of polls) {
    p.options = (await db.rows('select option_id as id, label, votes from v_poll_results where poll_id = $1 order by position', [p.id]));
    const mineVote = await db.one('select option_id from poll_votes where poll_id = $1 and user_id = $2', [p.id, user.id]);
    p.myVote = mineVote?.option_id ?? null;
  }
  const form = confirmed && features.has('feedback') ? await db.one(`select * from feedback_forms where event_id = $1 and status = 'open'`, [event.event_id]) : null;
  let questions = [];
  let submitted = false;
  if (form) {
    questions = await db.rows('select * from feedback_questions where form_id = $1 order by position', [form.id]);
    submitted = !!(await db.one('select 1 as x from feedback_responses where form_id = $1 and user_id = $2', [form.id, user.id]));
  }

  return (
    <Dash active={`event:${event.slug}`}>
      <PageHead title={<>{event.title} <Badge>{event.registration_status}</Badge></>} sub={`${fmt(event.starts_at, event.timezone) || 'Date to be announced'} · ${whereText(ev)}`} />
      <Alert error={sp.error} notice={sp.notice} />
      {confirmed && joinLink(ev) ? (
        <div className="card">
          <h2>Join online</h2>
          <p className="muted small">Use this link at the time of the event. Please do not share it.</p>
          <a className="btn" href={joinLink(ev)} target="_blank" rel="noopener noreferrer">Open the online link</a>
        </div>
      ) : null}
      {passGuest ? (
        <div className="card" id="pass">
          <h2>Your check-in pass</h2>
          <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
            <div dangerouslySetInnerHTML={{ __html: qrSvg(passCode(passGuest.id), { size: 180 }) }} />
            <p className="muted" style={{ margin: 0, maxWidth: 420 }}>Show this QR code at the reception desk on the day. It is only for you, so please do not share it.</p>
          </div>
        </div>
      ) : null}
      {event.registration_status === 'waitlisted' ? <p className="alert error" style={{ background: '#fff4d6', color: '#9a6700' }}>You are on the waitlist. We will email you if a place opens up.</p> : null}
      <div className="card"><p>{event.description}</p></div>
      {ev.agenda ? <div className="card"><h2>Agenda</h2><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{ev.agenda}</p></div> : null}

      {features.has('itinerary') && timeline.length > 0 ? (
        <>
          <div className="card" id="next" style={{ borderLeft: '4px solid var(--accent)' }}>
            <h2>What is next</h2>
            {next ? (
              <p style={{ margin: 0 }}><b>{next.title}</b> <span className="badge grey">{TYPE_LABEL[next.type]}</span><br />
                <span className="muted">{fmtDay(next.starts_at, event.timezone)}, {fmtTime(next.starts_at, event.timezone)}{next.location ? ` · ${next.location}` : ''}</span>
                {next.notes ? <><br /><span className="muted small">{next.notes}</span></> : null}</p>
            ) : <p className="muted" style={{ margin: 0 }}>That is everything on your itinerary.</p>}
          </div>
          <div className="card" id="itinerary"><h2>Your itinerary</h2>
            {days.map((d) => (
              <div key={d.label} style={{ marginBottom: 10 }}>
                <div className="muted small" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em' }}>{d.label}</div>
                <table><tbody>{d.rows.map((x) => (
                  <tr key={x.key}>
                    <td style={{ width: 110 }}>{x.starts_at ? fmtTime(x.starts_at, event.timezone) : ''}</td>
                    {x.booking ? <td><BookingCard b={x.booking} tz={event.timezone} title={x.title} /></td> : <td><b>{x.title}</b> {x.type !== 'session' ? <span className="badge grey">{TYPE_LABEL[x.type]}</span> : null}
                      {x.sub ? <div className="muted small">{x.sub}</div> : null}
                      {x.location ? <div className="muted small">{x.location}</div> : null}
                      {x.notes ? <div className="muted small">{x.notes}</div> : null}</td>}
                  </tr>
                ))}</tbody></table>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {features.has('travel') && !inItinerary ? (
        <div className="card" id="travel"><h2>Your cab, flight and hotel</h2>
          {bookings.length === 0 ? <p className="muted">Your team will add your cab, tickets and hotel details here once they are booked.</p> : bookings.map((b) => <div key={b.id} style={{ marginBottom: 10 }}><BookingCard b={b} tz={event.timezone} title={`${BOOKING_NAME[b.kind] || 'Booking'}${b.provider ? ` · ${b.provider}` : ''}`} /></div>)}
        </div>
      ) : null}

      {features.has('guest_list') && event.guest_list_visibility !== 'hidden' ? (
        <div className="card"><h2>Guest list</h2>
          {guests.length === 0 ? <p className="muted">No guests listed yet.</p> : (
            <table><tbody>{guests.map((g, i) => (
              <tr key={i}><td>{g.name}</td><td className="muted">{g.company || ''}</td></tr>
            ))}</tbody></table>
          )}
        </div>
      ) : null}

      {features.has('documents') && confirmed ? (
        <div className="card" id="documents"><h2>ID documents</h2>
          <p className="muted small">So the hotel can check you in before you arrive, upload a scan or photo of your ID (PDF, JPG or PNG, up to 4 MB). If you would rather not, call the support number below and we will help.</p>
          {docs.map((d) => (
            <div key={d.id} className="act-row" style={{ alignItems: 'center' }}>
              <div style={{ flex: 1 }}><b>{DOC_LABEL[d.doc_type]}</b> <Badge tone={d.status === 'verified' ? 'green' : d.status === 'rejected' ? 'red' : 'amber'}>{d.status === 'uploaded' ? 'received' : d.status}</Badge>
                <div className="muted small">{d.file_name}{d.note ? ` · ${d.note}` : ''}</div></div>
              {d.status !== 'verified' ? <form action={deleteMyDocument}><input type="hidden" name="id" value={d.id} /><button className="small danger" style={{ marginTop: 0 }}>Delete</button></form> : null}
            </div>
          ))}
          <form action={uploadDocument} encType="multipart/form-data" style={{ marginTop: 10 }}>
            <input type="hidden" name="event_id" value={event.event_id} />
            <div className="form-grid">
              <div><label htmlFor="doc_type">Document</label><select id="doc_type" name="doc_type" defaultValue="aadhaar">{DOC_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
              <div><label htmlFor="doc_file">File</label><input id="doc_file" name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required /></div>
            </div>
            <label className="tog" style={{ marginTop: 10 }}><input type="checkbox" name="consent" /><i /> I agree that Avacast may keep this document and share it with the hotel for my check-in. It is deleted {retention} days after the event.</label>
            <button>Upload</button>
          </form>
        </div>
      ) : null}

      {support}

      {extras.length > 0 ? (
        <div className="card" id="more"><h2>More for you</h2>
          {extras.map((x) => <p key={x.id} style={{ margin: '.4rem 0' }}><b>{x.title}</b><br /><span className="muted" style={{ whiteSpace: 'pre-wrap' }}>{x.details}</span></p>)}
        </div>
      ) : null}

      {polls.map((p) => (
        <div key={p.id} id={`poll-${p.id}`} className="card">
          <h2>{p.question}</h2>
          {p.status === 'open' && !p.myVote ? (
            <form action={castVote}>
              <input type="hidden" name="poll_id" value={p.id} />
              {p.options.map((o) => (
                <label key={o.id} className="opt"><input type="radio" name="option_id" value={o.id} required /> {o.label}</label>
              ))}
              <button>Vote</button>
            </form>
          ) : (
            <>
              {p.myVote ? <p className="muted small">Thanks, your vote is in.</p> : null}
              <LiveResults pollId={p.id} initial={{ status: p.status, options: p.options }} />
            </>
          )}
        </div>
      ))}

      {form ? (
        <div id="feedback" className="card">
          <h2>{form.title}</h2>
          {submitted ? <p className="muted">Thank you, we have your feedback.</p> : (
            <form action={submitFeedback}>
              <input type="hidden" name="form_id" value={form.id} />
              {questions.map((q) => (
                <div key={q.id}>
                  <label htmlFor={`q_${q.id}`}>{q.prompt}</label>
                  {q.kind === 'rating' ? (
                    <select id={`q_${q.id}`} name={`q_${q.id}`} required defaultValue="">
                      <option value="" disabled>Choose 1 to 5</option>
                      {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  ) : <textarea id={`q_${q.id}`} name={`q_${q.id}`} />}
                </div>
              ))}
              <button>Send feedback</button>
            </form>
          )}
        </div>
      ) : null}

      {features.has('feedback') && ev.google_review_url && (submitted || event.registration_status === 'attended') ? (
        <div className="card"><h2>Enjoyed it?</h2><p className="muted">A Google review helps other people find us. It takes a minute.</p>
          <a className="btn" href={ev.google_review_url} target="_blank" rel="noreferrer">Leave a Google review</a></div>
      ) : null}
    </Dash>
  );
}
