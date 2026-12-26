// Edge Function: wysyła powiadomienie push (Expo Push API – bezpłatne) po wstawieniu wiersza do public.notifications.
// Wywoływana przez Database Webhook z nagłówkiem x-webhook-secret. Klucz service_role żyje wyłącznie tutaj.
import { createClient } from 'npm:@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  const secret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!secret || req.headers.get('x-webhook-secret') !== secret) return new Response('unauthorized', { status: 401 });
  const { record } = await req.json();
  if (!record?.user_id) return new Response('ignored');
  const { data: tokens } = await db.from('push_tokens').select('token').eq('user_id', record.user_id);
  if (!tokens?.length) return new Response('no tokens');
  const res = await fetch('https://exp.host/--/api/v2/push/send', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(tokens.map(({ token }) => ({ to: token, title: record.title, body: record.body, data: record.data, sound: 'default', channelId: 'squad' }))),
  });
  const out = await res.json().catch(() => null);
  // nieaktualne tokeny (odinstalowana aplikacja) usuwamy
  const dead = tokens.filter((_, i) => out?.data?.[i]?.details?.error === 'DeviceNotRegistered').map((t) => t.token);
  if (dead.length) await db.from('push_tokens').delete().in('token', dead);
  return new Response(JSON.stringify({ sent: tokens.length - dead.length }), { headers: { 'content-type': 'application/json' } });
});
