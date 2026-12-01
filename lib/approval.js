import { db } from './db.js';
import { hashPassword, randomPassword, TEMP_PASSWORD_HOURS } from './passwords.js';
import { appUrl, sendTemplate } from './mail.js';
import { buildInvite } from './ics.js';
import { fmt, joinLink, whereText } from './format.js';

// The "you are in" email: access link, calendar invite and, for someone who has never set or used a
// password (for example from a landing-page sync or an import), a temporary login.
// Kept out of the 'use server' files on purpose.
export async function sendAcceptance(event, userId) {
  const user = await db.one('select id, email, full_name, must_change_password, last_login_at from users where id = $1', [userId]);
  if (!user) return;
  let access;
  if (user.must_change_password && !user.last_login_at) {
    const pw = randomPassword();
    const expires = new Date(Date.now() + TEMP_PASSWORD_HOURS * 3600 * 1000);
    await db.query(
      `update users set password_hash = $2, must_change_password = true, temp_credential_expires_at = $3::timestamptz, updated_at = now() where id = $1`,
      [user.id, await hashPassword(pw), expires.toISOString()]
    );
    access = `Open your event page: ${appUrl()}/login\nEmail: ${user.email}\nTemporary password: ${pw}\n(You will choose your own password the first time. This one stops working after ${fmt(expires)}.)`;
  } else {
    access = `Open your event page and log in with your email and password:\n${appUrl()}/login\n\nForgot it? ${appUrl()}/forgot-password`;
  }
  const invite = buildInvite(event, { url: `${appUrl()}/portal/${event.slug}` });
  await sendTemplate(
    'registration_accepted',
    user.email,
    {
      name: user.full_name || user.email,
      event: event.title,
      date: event.starts_at ? fmt(event.starts_at, event.timezone) : 'To be announced',
      venue: whereText(event, 'To be announced'),
      join_link: joinLink(event),
      access,
    },
    { attachment: invite ? { filename: invite.filename, text: invite.text } : null }
  );
}

export async function sendRejection(event, userId) {
  const user = await db.one('select id, email, full_name from users where id = $1', [userId]);
  if (!user) return;
  await sendTemplate('registration_rejected', user.email, { name: user.full_name || user.email, event: event.title });
}
