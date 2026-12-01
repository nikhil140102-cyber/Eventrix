'use server';

import { redirect } from 'next/navigation';
import { db } from '@/lib/db.js';
import { guard, str, url } from '@/lib/guard.js';
import { audit } from '@/lib/audit.js';

// Every export here is callable from the browser, so each one checks its own permission.

export async function savePlatformSettings(formData) {
  const actor = await guard('platform.manage');
  const name = str(formData, 'org_name');
  const days = Number(str(formData, 'document_retention_days'));
  if (!name) redirect(url('/admin/platform', { error: 'Please enter the organisation name.' }));
  if (!Number.isInteger(days) || days < 1 || days > 365) redirect(url('/admin/platform', { error: 'Keep documents for between 1 and 365 days after the event.' }));
  await db.tx(async (t) => {
    await t.query('update organizations set name = $1 where id = (select id from organizations order by created_at limit 1)', [name]);
    await setSettingTx(t, 'document_retention_days', String(days), actor.id);
    await setSettingTx(t, 'public_registration_enabled', formData.get('public_registration_enabled') === 'on' ? '1' : '0', actor.id);
    await setSettingTx(t, 'sync_api_enabled', formData.get('sync_api_enabled') === 'on' ? '1' : '0', actor.id);
    await audit(t, actor.id, 'platform.settings_saved', 'platform', 'settings', {
      document_retention_days: days,
      public_registration_enabled: formData.get('public_registration_enabled') === 'on',
      sync_api_enabled: formData.get('sync_api_enabled') === 'on',
    });
  });
  redirect(url('/admin/platform', { notice: 'Platform settings saved.' }));
}

async function setSettingTx(t, key, value, userId) {
  await t.query(
    `insert into platform_settings (key, value, updated_by, updated_at) values ($1,$2,$3,now())
     on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
    [key, value, userId]
  );
}
