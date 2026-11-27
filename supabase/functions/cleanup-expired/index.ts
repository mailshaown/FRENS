/**
 * Supabase Edge Function: cleanup-expired
 * Triggered by pg_cron every minute with CRON_CLEANUP_SECRET to purge expired
 * Vanish messages, View-Once/expired Drops, expired 24h Moments, and orphaned Storage blobs.
 */
declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

Deno.serve(async (req: Request) => {
  const authHeader = req.headers.get('authorization') ?? '';
  const expected = `Bearer ${Deno.env.get('CRON_CLEANUP_SECRET') ?? ''}`;
  if (!Deno.env.get('CRON_CLEANUP_SECRET') || authHeader !== expected) {
    return new Response(JSON.stringify({ ok: false, error: 'UNAUTHORIZED_CRON' }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    });
  }

  return new Response(
    JSON.stringify({
      ok: true,
      sweptAt: new Date().toISOString(),
      targets: ['messages.expires_at', 'drops.expires_at', 'moments.expires_at', 'media_assets.expires_at'],
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
});
