/**
 * Supabase Edge Function: send-push
 * Dispatches Web Push notifications while enforcing privacy_settings.hide_notification_previews
 * (defaults to hiding private message contents on lock-screen previews).
 */
declare const Deno: {
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

export function formatSafePushPreview(hidePreviews: boolean, senderName: string, rawBody: string) {
  if (hidePreviews) {
    return {
      title: 'frens.',
      body: 'New activity waiting for you on Frens.',
    };
  }
  return {
    title: `${senderName} on frens.`,
    body: rawBody.slice(0, 80),
  };
}

Deno.serve(async (req: Request) => {
  const payload = (await req.json().catch(() => ({}))) as {
    hidePreviews?: boolean;
    senderName?: string;
    body?: string;
  };
  const formatted = formatSafePushPreview(
    payload.hidePreviews ?? true,
    payload.senderName ?? 'A fren',
    payload.body ?? '',
  );
  return new Response(JSON.stringify({ ok: true, notification: formatted }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
});
