/**
 * Frens Full-Stack Application Server (HTTP + REST/RPC + WebSockets + PWA Static Shell)
 * Enforces CSP, Rate Limiting, HttpOnly Cookie Sessions, Relational DB Authorization,
 * Short-Lived Signed Media URLs, and Background Ephemeral Cleanup.
 */
import http from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { FrensDatabase } from './db.ts';
import { FrensRealtimeHub } from './ws.ts';
import { SlidingWindowRateLimiter } from '../../../packages/utils/src/index.ts';
import { buildSecurityHeaders } from '../../../packages/security/src/index.ts';
import type {
  AdminRole,
  DropPolicy,
  MomentVisibility,
  PrivacySettingsDTO,
  RegisterInput,
  ReportCategory,
  VanishMode,
} from '../../../packages/types/src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const DEFAULT_DATA_DIR = process.env.FRENS_DATA_DIR
  ? path.resolve(process.env.FRENS_DATA_DIR)
  : path.resolve(__dirname, '../../../data/dev');
const PORT = Number(process.env.PORT ?? 3000);
const SIGNING_SECRET = process.env.FRENS_SIGNING_SECRET ?? crypto.randomBytes(32).toString('hex');
const ADMIN_BOOTSTRAP_SECRET =
  process.env.FRENS_ADMIN_BOOTSTRAP_SECRET ?? 'local-dev-admin-bootstrap-only';

const SESSION_COOKIE = 'frens_session';

export function startFrensServer(opts?: { port?: number; dataDir?: string }) {
  const dataDir = opts?.dataDir ?? DEFAULT_DATA_DIR;
  const port = opts?.port ?? PORT;
  const frensDb = new FrensDatabase({ dataDir, signingSecret: SIGNING_SECRET });
  const wsHub = new FrensRealtimeHub(frensDb);
  const rateLimiter = new SlidingWindowRateLimiter();

  const cleanupInterval = setInterval(() => {
    try {
      frensDb.purgeExpiredContent();
    } catch {
      // Ignore transient sweeper errors
    }
  }, 10_000);
  cleanupInterval.unref();

  const server = http.createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const secHeaders = buildSecurityHeaders();
    for (const [k, v] of Object.entries(secHeaders)) {
      res.setHeader(k, v);
    }

    const host = req.headers.host ?? `localhost:${port}`;
    const urlObj = new URL(req.url ?? '/', `http://${host}`);
    const pathname = urlObj.pathname;
    const method = (req.method ?? 'GET').toUpperCase();
    const clientIp = String(req.socket.remoteAddress ?? '127.0.0.1');
    const sessionToken = parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? null;

    try {
      // Health Check
      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, { ok: true, data: { status: 'healthy', app: 'frens.' } });
      }

      // Public Username Check (Rate-Limited)
      if (pathname === '/api/auth/username-check' && method === 'GET') {
        const rl = rateLimiter.check(`ucheck:${clientIp}`, 30, 60_000);
        if (!rl.allowed) return sendRateLimited(res, rl.retryAfterSec);
        const u = urlObj.searchParams.get('username') ?? '';
        return sendJson(res, 200, { ok: true, data: frensDb.checkUsernameAvailability(u) });
      }

      // Registration (18+ Gate)
      if (pathname === '/api/auth/register' && method === 'POST') {
        const rl = rateLimiter.check(`reg:${clientIp}`, 15, 60_000);
        if (!rl.allowed) return sendRateLimited(res, rl.retryAfterSec);
        const body = (await readJsonBody(req)) as unknown as RegisterInput;
        const reg = frensDb.registerUser(body);
        if (!reg.ok) {
          return sendJson(res, reg.code === 'AUTH_AGE_INELIGIBLE' ? 403 : 400, {
            ok: false,
            error: { code: reg.code, message: reg.message },
          });
        }
        setSessionCookie(res, reg.data.sessionToken);
        const profile = frensDb.getProfileForViewer(reg.data.userId, reg.data.userId);
        return sendJson(res, 201, {
          ok: true,
          data: {
            userId: reg.data.userId,
            emailVerified: false,
            profile,
          },
        });
      }

      // Dev / E2E Local Verification Mailbox (Local Dev/Test Equivalent of Supabase Inbucket)
      if (pathname === '/api/auth/dev-mailbox' && method === 'GET') {
        if (process.env.NEXT_PUBLIC_APP_ENV === 'production') {
          return sendJson(res, 404, {
            ok: false,
            error: { code: 'NOT_FOUND', message: 'Not found' },
          });
        }
        const email = urlObj.searchParams.get('email') ?? '';
        return sendJson(res, 200, {
          ok: true,
          data: { messages: frensDb.getDevMailboxTokens(email) },
        });
      }

      if (pathname === '/api/auth/verify-email' && method === 'POST') {
        const body = await readJsonBody(req);
        const v = frensDb.verifyEmailToken(String(body.token ?? ''));
        if (!v.ok) {
          return sendJson(res, 400, { ok: false, error: { code: v.code, message: v.message } });
        }
        return sendJson(res, 200, { ok: true, data: v.data });
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const rl = rateLimiter.check(`login:${clientIp}`, 15, 60_000);
        if (!rl.allowed) return sendRateLimited(res, rl.retryAfterSec);
        const body = await readJsonBody(req);
        const resLogin = frensDb.loginWithPassword(
          String(body.identifier ?? ''),
          String(body.password ?? ''),
          String(req.headers['user-agent'] ?? 'Web PWA'),
        );
        if (!resLogin.ok) {
          return sendJson(res, 401, {
            ok: false,
            error: { code: resLogin.code, message: resLogin.message },
          });
        }
        setSessionCookie(res, resLogin.data.sessionToken);
        return sendJson(res, 200, { ok: true, data: { userId: resLogin.data.userId } });
      }

      if (pathname === '/api/auth/magic-link' && method === 'POST') {
        const body = await readJsonBody(req);
        if (body.token) {
          const consumed = frensDb.consumeMagicLink(String(body.token));
          if (!consumed.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: consumed.code, message: consumed.message },
            });
          }
          setSessionCookie(res, consumed.data.sessionToken);
          return sendJson(res, 200, { ok: true, data: { userId: consumed.data.userId } });
        }
        return sendJson(res, 200, {
          ok: true,
          data: frensDb.requestPasswordlessOrReset(String(body.email ?? ''), 'magic_link'),
        });
      }

      if (pathname === '/api/auth/password-reset' && method === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, {
          ok: true,
          data: frensDb.requestPasswordlessOrReset(String(body.email ?? ''), 'reset_password'),
        });
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        if (sessionToken) frensDb.logoutSession(sessionToken);
        clearSessionCookie(res);
        return sendJson(res, 200, { ok: true, data: { loggedOut: true } });
      }

      // Public / Invite Resolution
      if (pathname === '/api/invites/resolve' && method === 'GET') {
        const viewer = frensDb.authenticateSession(sessionToken)?.userId ?? null;
        const code = urlObj.searchParams.get('code') ?? '';
        const inv = frensDb.resolveProfileInvite(viewer, code);
        if (!inv.ok) {
          return sendJson(res, 404, { ok: false, error: { code: inv.code, message: inv.message } });
        }
        return sendJson(res, 200, { ok: true, data: inv.data });
      }

      // All remaining /api/* routes require authenticated active session
      if (pathname.startsWith('/api/')) {
        const auth = frensDb.authenticateSession(sessionToken);
        if (!auth) {
          return sendJson(res, 401, {
            ok: false,
            error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
          });
        }

        // Signed Media Delivery (Private Storage)
        if (pathname.startsWith('/api/media/') && method === 'GET') {
          const assetId = decodeURIComponent(pathname.slice('/api/media/'.length));
          const uid = urlObj.searchParams.get('uid') ?? '';
          const exp = Number(urlObj.searchParams.get('exp') ?? 0);
          const sig = urlObj.searchParams.get('sig') ?? '';
          if (uid !== auth.userId) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: 'FORBIDDEN', message: 'Signed URL is bound to another viewer.' },
            });
          }
          const media = frensDb.readAuthorizedMedia(auth.userId, assetId, exp, sig);
          if (!media.ok) {
            return sendJson(res, media.code === 'MEDIA_EXPIRED' ? 410 : 403, {
              ok: false,
              error: { code: media.code, message: media.message },
            });
          }
          res.writeHead(200, {
            'Content-Type': media.data.mimeType,
            'Cache-Control': 'private, no-store',
            'Content-Disposition': 'inline',
          });
          res.end(media.data.bytes);
          return;
        }

        // Binary / Base64 Media Upload
        if (pathname === '/api/media-upload' && method === 'POST') {
          const body = await readJsonBody(req, 16 * 1024 * 1024);
          const rawB64 = String(body.base64Data ?? '');
          const mimeType = String(body.mimeType ?? 'image/png');
          const bucket = (body.bucket ?? 'chat-media') as
            'avatars' | 'chat-media' | 'drops' | 'moments' | 'memz' | 'posts' | 'voice-notes';
          const bytes = new Uint8Array(Buffer.from(rawB64, 'base64'));
          const up = frensDb.uploadMediaAsset(
            auth.userId,
            bucket,
            bytes,
            mimeType,
            Boolean(body.isEncrypted),
          );
          if (!up.ok) {
            return sendJson(res, 400, { ok: false, error: { code: up.code, message: up.message } });
          }
          return sendJson(res, 201, { ok: true, data: up.data });
        }

        // Current User Bundle
        if (pathname === '/api/me/dev-verify-token' && method === 'GET') {
          if (process.env.NEXT_PUBLIC_APP_ENV === 'production') {
            return sendJson(res, 404, {
              ok: false,
              error: { code: 'NOT_FOUND', message: 'Not found' },
            });
          }
          const row = frensDb.db
            .prepare(
              `SELECT raw_dev_preview AS token FROM auth_tokens
               WHERE user_id = ? AND kind = 'verify_email' AND used_at IS NULL
               ORDER BY created_at DESC LIMIT 1`,
            )
            .get(auth.userId) as { token: string } | undefined;
          return sendJson(res, 200, { ok: true, data: { token: row?.token ?? null } });
        }

        if (pathname === '/api/me' && method === 'GET') {
          const profile = frensDb.getProfileForViewer(auth.userId, auth.userId);
          const profileVibes = frensDb.getProfileVibesForViewer(auth.userId, auth.userId);
          const settings = frensDb.getSettingsBundle(auth.userId);
          const rels = frensDb.listRelationships(auth.userId);
          const notifications = frensDb.listNotifications(auth.userId);
          const totp = frensDb.getTotpStatus(auth.userId);
          const sessions = frensDb.listActiveSessions(auth.userId, auth.sessionId);
          const opSharing = frensDb.listOpSharingDashboard(auth.userId);
          return sendJson(res, 200, {
            ok: true,
            data: {
              userId: auth.userId,
              sessionId: auth.sessionId,
              emailVerified: auth.emailVerified,
              accountStatus: auth.accountStatus,
              adminRole: auth.adminRole,
              profile,
              profileVibes,
              ...settings,
              totp,
              sessions,
              opSharing,
              relationships: rels,
              notifications,
            },
          });
        }

        if (pathname === '/api/me/profile-vibes' && method === 'PATCH') {
          const body = await readJsonBody(req);
          const updated = frensDb.updateProfileVibes(
            auth.userId,
            body as Parameters<FrensDatabase['updateProfileVibes']>[1],
          );
          if (!updated.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: updated.code, message: updated.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: updated.data });
        }

        if (pathname === '/api/me/profile' && method === 'PATCH') {
          const body = await readJsonBody(req);
          const updated = frensDb.updateProfile(
            auth.userId,
            body as Parameters<FrensDatabase['updateProfile']>[1],
          );
          if (!updated.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: updated.code, message: updated.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: updated.data });
        }

        if (pathname === '/api/me/privacy' && method === 'PATCH') {
          const body = (await readJsonBody(req)) as Partial<PrivacySettingsDTO>;
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.updatePrivacySettings(auth.userId, body),
          });
        }

        if (pathname === '/api/me/notifications' && method === 'PATCH') {
          const body = await readJsonBody(req);
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.updateNotificationSettings(
              auth.userId,
              body as Parameters<FrensDatabase['updateNotificationSettings']>[1],
            ),
          });
        }

        if (pathname === '/api/me/sessions' && method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            data: { sessions: frensDb.listActiveSessions(auth.userId, auth.sessionId) },
          });
        }

        if (pathname === '/api/me/sessions/revoke' && method === 'POST') {
          const body = await readJsonBody(req);
          const rev = frensDb.revokeUserSession(
            auth.userId,
            String(body.sessionId ?? ''),
            auth.sessionId,
          );
          if (!rev.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: rev.code, message: rev.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: rev.data });
        }

        if (pathname === '/api/me/2fa/enroll' && method === 'POST') {
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.beginTotpEnrollment(auth.userId),
          });
        }

        if (pathname === '/api/me/2fa/verify' && method === 'POST') {
          const body = await readJsonBody(req);
          const ver = frensDb.confirmTotpEnrollment(auth.userId, String(body.code ?? ''));
          if (!ver.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: ver.code, message: ver.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: ver.data });
        }

        if (pathname === '/api/me/2fa/disable' && method === 'POST') {
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.disableTotp(auth.userId),
          });
        }

        if (pathname === '/api/me/theme' && method === 'PATCH') {
          const body = await readJsonBody(req);
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.updateThemeSettings(
              auth.userId,
              body as Parameters<FrensDatabase['updateThemeSettings']>[1],
            ),
          });
        }

        if (pathname === '/api/me/rotate-invite' && method === 'POST') {
          return sendJson(res, 200, {
            ok: true,
            data: { frenCode: frensDb.rotateProfileInvite(auth.userId) },
          });
        }

        if (pathname === '/api/me/export' && method === 'GET') {
          const profile = frensDb.getProfileForViewer(auth.userId, auth.userId);
          const settings = frensDb.getSettingsBundle(auth.userId);
          const memz = frensDb.listMemz(auth.userId);
          return sendJson(res, 200, {
            ok: true,
            data: { exportedAt: new Date().toISOString(), profile, settings, memz },
          });
        }

        if (pathname === '/api/me' && method === 'DELETE') {
          frensDb.deleteAccount(auth.userId);
          clearSessionCookie(res);
          return sendJson(res, 200, { ok: true, data: { deleted: true } });
        }

        // Profile Lookup
        if (pathname.startsWith('/api/profiles/') && method === 'GET') {
          const handle = decodeURIComponent(pathname.slice('/api/profiles/'.length));
          const prof = frensDb.getProfileForViewer(auth.userId, handle);
          if (!prof) {
            return sendJson(res, 404, {
              ok: false,
              error: { code: 'USER_NOT_FOUND', message: 'User not found.' },
            });
          }
          return sendJson(res, 200, { ok: true, data: prof });
        }

        // User Search
        if (pathname === '/api/users/search' && method === 'GET') {
          const rl = rateLimiter.check(`search:${auth.userId}`, 40, 60_000);
          if (!rl.allowed) return sendRateLimited(res, rl.retryAfterSec);
          const q = urlObj.searchParams.get('q') ?? '';
          return sendJson(res, 200, {
            ok: true,
            data: { users: frensDb.searchUsers(auth.userId, q) },
          });
        }

        // Friendships, Blocking & Inner Circle
        if (pathname === '/api/friends/requests' && method === 'POST') {
          const rl = rateLimiter.check(`freq:${auth.userId}`, 30, 3600_000);
          if (!rl.allowed) return sendRateLimited(res, rl.retryAfterSec);
          const body = await readJsonBody(req);
          const out = frensDb.sendFriendRequest(
            auth.userId,
            String(body.target ?? ''),
            body.inviteCode ? String(body.inviteCode) : undefined,
          );
          if (!out.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: out.code, message: out.message },
            });
          }
          const targetProf = frensDb.getProfileForViewer(auth.userId, String(body.target ?? ''));
          if (targetProf?.id) {
            wsHub.sendToUser(String(targetProf.id), { event: 'friend_request:new' });
          }
          return sendJson(res, 201, { ok: true, data: out.data });
        }

        if (pathname === '/api/friends/respond' && method === 'POST') {
          const body = await readJsonBody(req);
          const out = frensDb.respondFriendRequest(
            auth.userId,
            String(body.requestId ?? ''),
            body.decision as 'accept' | 'decline' | 'cancel',
          );
          if (!out.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: out.code, message: out.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: out.data });
        }

        if (pathname === '/api/friends/remove' && method === 'POST') {
          const body = await readJsonBody(req);
          frensDb.removeFriend(auth.userId, String(body.targetUserId ?? ''));
          return sendJson(res, 200, { ok: true, data: { removed: true } });
        }

        if (pathname === '/api/safety/block' && method === 'POST') {
          const body = await readJsonBody(req);
          if (body.unblock) {
            frensDb.unblockUser(auth.userId, String(body.targetUserId ?? ''));
            return sendJson(res, 200, { ok: true, data: { blocked: false } });
          }
          const b = frensDb.blockUser(
            auth.userId,
            String(body.targetUserId ?? ''),
            String(body.reason ?? ''),
          );
          if (!b.ok) {
            return sendJson(res, 400, { ok: false, error: { code: b.code, message: b.message } });
          }
          return sendJson(res, 200, { ok: true, data: b.data });
        }

        if (pathname === '/api/inner-circle' && method === 'POST') {
          const body = await readJsonBody(req);
          const ic = frensDb.setInnerCircleMembership(
            auth.userId,
            String(body.friendId ?? ''),
            Boolean(body.include),
          );
          if (!ic.ok) {
            return sendJson(res, 400, { ok: false, error: { code: ic.code, message: ic.message } });
          }
          return sendJson(res, 200, { ok: true, data: ic.data });
        }

        // E2EE Public Key Directory
        if (pathname === '/api/e2ee/keys' && method === 'POST') {
          const body = await readJsonBody(req);
          frensDb.publishEncryptionKey(
            auth.userId,
            String(body.publicKeyB64 ?? ''),
            String(body.keyFingerprint ?? ''),
          );
          return sendJson(res, 200, { ok: true, data: { published: true } });
        }
        if (pathname.startsWith('/api/e2ee/keys/') && method === 'GET') {
          const uid = decodeURIComponent(pathname.slice('/api/e2ee/keys/'.length));
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.getActiveEncryptionKey(auth.userId, uid),
          });
        }

        // Conversations, FrenChat & Frenzy Groups
        if (pathname === '/api/conversations' && method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            data: { conversations: frensDb.listConversations(auth.userId) },
          });
        }

        if (pathname === '/api/conversations/direct' && method === 'POST') {
          const body = await readJsonBody(req);
          const conv = frensDb.getOrCreateDirectConversation(
            auth.userId,
            String(body.peerUserId ?? ''),
          );
          if (!conv.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: conv.code, message: conv.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: conv.data });
        }

        if (pathname === '/api/conversations/frenzy' && method === 'POST') {
          const body = await readJsonBody(req);
          const grp = frensDb.createFrenzyGroup(
            auth.userId,
            String(body.title ?? ''),
            Array.isArray(body.memberIds) ? (body.memberIds as string[]) : [],
          );
          if (!grp.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: grp.code, message: grp.message },
            });
          }
          wsHub.notifyConversationMembers(grp.data.conversationId, {
            event: 'conversation:new',
            conversationId: grp.data.conversationId,
          });
          return sendJson(res, 201, { ok: true, data: grp.data });
        }

        if (pathname === '/api/conversations/frenzy/members' && method === 'POST') {
          const body = await readJsonBody(req);
          const resMem = frensDb.manageFrenzyMember(
            auth.userId,
            String(body.conversationId ?? ''),
            String(body.targetUserId ?? ''),
            body.action as 'add' | 'remove' | 'promote_admin' | 'leave',
          );
          if (!resMem.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: resMem.code, message: resMem.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: resMem.data });
        }

        if (
          pathname.startsWith('/api/conversations/') &&
          pathname.endsWith('/messages') &&
          method === 'GET'
        ) {
          const convId = decodeURIComponent(
            pathname.slice('/api/conversations/'.length, pathname.length - '/messages'.length),
          );
          const list = frensDb.listMessages(auth.userId, convId);
          if (!list.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: list.code, message: list.message },
            });
          }
          if (list.data.newlyReadCount > 0) {
            for (const memberId of frensDb.getActiveConversationMemberIds(convId)) {
              if (memberId !== auth.userId) {
                wsHub.sendToUser(memberId, {
                  event: 'receipt:read',
                  conversationId: convId,
                  readerId: auth.userId,
                });
              }
            }
          }
          return sendJson(res, 200, { ok: true, data: list.data });
        }

        if (
          pathname.startsWith('/api/conversations/') &&
          pathname.endsWith('/settings') &&
          method === 'PATCH'
        ) {
          const convId = decodeURIComponent(
            pathname.slice('/api/conversations/'.length, pathname.length - '/settings'.length),
          );
          const body = await readJsonBody(req);
          const up = frensDb.updateConversationSettings(
            auth.userId,
            convId,
            body as Parameters<FrensDatabase['updateConversationSettings']>[2],
          );
          if (!up.ok) {
            return sendJson(res, 403, { ok: false, error: { code: up.code, message: up.message } });
          }
          wsHub.notifyConversationMembers(convId, {
            event: 'conversation:updated',
            conversationId: convId,
          });
          return sendJson(res, 200, { ok: true, data: up.data });
        }

        if (pathname === '/api/messages' && method === 'POST') {
          const rl = rateLimiter.check(`msg:${auth.userId}`, 80, 60_000);
          if (!rl.allowed) return sendRateLimited(res, rl.retryAfterSec);
          const body = await readJsonBody(req);
          const sent = frensDb.sendMessage(auth.userId, {
            conversationId: String(body.conversationId ?? ''),
            clientMsgId: String(body.clientMsgId ?? crypto.randomUUID()),
            kind: (body.kind as 'text' | 'media' | 'profile_card') ?? 'text',
            body: body.body ? String(body.body) : '',
            ciphertextB64: body.ciphertextB64 ? String(body.ciphertextB64) : undefined,
            encryptionMetadata: (body.encryptionMetadata as Record<string, unknown>) ?? undefined,
            replyToId: body.replyToId ? String(body.replyToId) : undefined,
            attachmentAssetIds: Array.isArray(body.attachmentAssetIds)
              ? (body.attachmentAssetIds as string[])
              : undefined,
            vanishModeOverride: body.vanishModeOverride as VanishMode | undefined,
          });
          if (!sent.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: sent.code, message: sent.message },
            });
          }
          wsHub.notifyConversationMembers(String(body.conversationId ?? ''), {
            event: 'message:new',
            conversationId: String(body.conversationId ?? ''),
            messageId: sent.data.id,
            senderId: auth.userId,
          });
          return sendJson(res, 201, { ok: true, data: sent.data });
        }

        if (pathname === '/api/messages/mutate' && method === 'POST') {
          const body = await readJsonBody(req);
          const mut = frensDb.mutateMessage(
            auth.userId,
            String(body.messageId ?? ''),
            body.action as Parameters<FrensDatabase['mutateMessage']>[2],
          );
          if (!mut.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: mut.code, message: mut.message },
            });
          }
          wsHub.notifyConversationMembers(mut.data.conversationId, {
            event: 'message:updated',
            conversationId: mut.data.conversationId,
          });
          return sendJson(res, 200, { ok: true, data: mut.data });
        }

        // Drops, Moments & Memz
        if (pathname === '/api/drops' && method === 'POST') {
          const body = await readJsonBody(req);
          const d = frensDb.sendDrop(auth.userId, {
            conversationId: String(body.conversationId ?? ''),
            assetId: String(body.assetId ?? ''),
            viewPolicy: (body.viewPolicy as DropPolicy) ?? 'view_once',
            viewDurationSec: Number(body.viewDurationSec ?? 5),
            caption: String(body.caption ?? ''),
          });
          if (!d.ok) {
            return sendJson(res, 400, { ok: false, error: { code: d.code, message: d.message } });
          }
          wsHub.notifyConversationMembers(String(body.conversationId ?? ''), {
            event: 'message:new',
            conversationId: String(body.conversationId ?? ''),
          });
          return sendJson(res, 201, { ok: true, data: d.data });
        }

        if (pathname.startsWith('/api/drops/') && pathname.endsWith('/open') && method === 'POST') {
          const dropId = decodeURIComponent(
            pathname.slice('/api/drops/'.length, pathname.length - '/open'.length),
          );
          const opened = frensDb.openDrop(auth.userId, dropId);
          if (!opened.ok) {
            return sendJson(res, opened.code === 'DROP_EXPIRED' ? 410 : 403, {
              ok: false,
              error: { code: opened.code, message: opened.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: opened.data });
        }

        if (pathname === '/api/moments' && method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            data: { moments: frensDb.listAuthorizedMoments(auth.userId) },
          });
        }

        if (pathname === '/api/moments' && method === 'POST') {
          const body = await readJsonBody(req);
          const mo = frensDb.createMoment(auth.userId, {
            assetId: body.assetId ? String(body.assetId) : undefined,
            bgStyle: body.bgStyle ? String(body.bgStyle) : '#141414',
            caption: String(body.caption ?? ''),
            visibility: body.visibility as MomentVisibility | undefined,
            allowedViewerIds: Array.isArray(body.allowedViewerIds)
              ? (body.allowedViewerIds as string[])
              : undefined,
          });
          if (!mo.ok) {
            return sendJson(res, 400, { ok: false, error: { code: mo.code, message: mo.message } });
          }
          return sendJson(res, 201, { ok: true, data: mo.data });
        }

        if (
          pathname.startsWith('/api/moments/') &&
          pathname.endsWith('/interact') &&
          method === 'POST'
        ) {
          const momentId = decodeURIComponent(
            pathname.slice('/api/moments/'.length, pathname.length - '/interact'.length),
          );
          const body = await readJsonBody(req);
          const ir = frensDb.recordMomentInteraction(
            auth.userId,
            momentId,
            body.emoji ? String(body.emoji) : undefined,
          );
          if (!ir.ok) {
            return sendJson(res, 403, { ok: false, error: { code: ir.code, message: ir.message } });
          }
          return sendJson(res, 200, { ok: true, data: ir.data });
        }

        if (pathname === '/api/memz' && method === 'GET') {
          const q = urlObj.searchParams.get('q') ?? '';
          return sendJson(res, 200, {
            ok: true,
            data: { memories: frensDb.listMemz(auth.userId, q) },
          });
        }

        if (pathname === '/api/memz' && method === 'POST') {
          const body = await readJsonBody(req);
          const mem = frensDb.saveToMemz(auth.userId, {
            assetId: String(body.assetId ?? ''),
            caption: body.caption ? String(body.caption) : '',
            sourceType: (body.sourceType as 'frencam' | 'moment' | 'upload') ?? 'frencam',
            albumTitle: body.albumTitle ? String(body.albumTitle) : undefined,
          });
          if (!mem.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: mem.code, message: mem.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: mem.data });
        }

        if (pathname === '/api/notifications/read' && method === 'POST') {
          frensDb.markNotificationsRead(auth.userId);
          return sendJson(res, 200, { ok: true, data: { read: true } });
        }

        // Safety Reports
        if (pathname === '/api/safety/reports' && method === 'POST') {
          const rl = rateLimiter.check(`report:${auth.userId}`, 10, 3600_000);
          if (!rl.allowed) return sendRateLimited(res, rl.retryAfterSec);
          const body = await readJsonBody(req);
          const rep = frensDb.submitSafetyReport(auth.userId, {
            reportedUserId: body.reportedUserId ? String(body.reportedUserId) : undefined,
            targetType:
              (body.targetType as 'account' | 'message' | 'moment' | 'group') ?? 'account',
            targetId: String(body.targetId ?? ''),
            category: (body.category as ReportCategory) ?? 'other',
            description: String(body.description ?? ''),
            voluntaryEvidence: (body.voluntaryEvidence as Record<string, unknown>) ?? undefined,
          });
          if (!rep.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: rep.code, message: rep.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: rep.data });
        }

        // Restricted Administration Portal Endpoints
        if (pathname === '/api/admin/bootstrap-dev' && method === 'POST') {
          if (process.env.NEXT_PUBLIC_APP_ENV === 'production') {
            return sendJson(res, 404, {
              ok: false,
              error: { code: 'NOT_FOUND', message: 'Not found' },
            });
          }
          const body = await readJsonBody(req);
          if (body.bootstrapSecret !== ADMIN_BOOTSTRAP_SECRET) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: 'ADMIN_FORBIDDEN', message: 'Invalid bootstrap secret.' },
            });
          }
          frensDb.grantAdminRoleForBootstrap(auth.userId, (body.role as AdminRole) ?? 'moderator');
          return sendJson(res, 200, { ok: true, data: { granted: true } });
        }

        if (pathname === '/api/admin/dashboard' && method === 'GET') {
          const dash = frensDb.getAdminDashboard(auth.userId);
          if (!dash.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: dash.code, message: dash.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: dash.data });
        }

        if (pathname === '/api/admin/actions' && method === 'POST') {
          const body = await readJsonBody(req);
          const act = frensDb.executeAdminModerationAction(auth.userId, {
            caseId: String(body.caseId ?? ''),
            targetUserId: body.targetUserId ? String(body.targetUserId) : undefined,
            actionType: body.actionType as
              'dismiss' | 'content_remove' | 'restrict' | 'suspend' | 'terminate' | 'restore',
            reason: String(body.reason ?? ''),
          });
          if (!act.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: act.code, message: act.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: act.data });
        }

        // Iteration 6 — Social Feed & Discover Communities
        if (pathname === '/api/posts' && method === 'GET') {
          const filter = (urlObj.searchParams.get('filter') ?? 'friends') as
            'friends' | 'public' | 'saved' | 'community';
          const communityId = urlObj.searchParams.get('communityId') ?? undefined;
          return sendJson(res, 200, {
            ok: true,
            data: { posts: frensDb.listFeedPosts(auth.userId, { filter, communityId }) },
          });
        }

        if (pathname === '/api/posts' && method === 'POST') {
          const body = await readJsonBody(req);
          const created = frensDb.createPost(auth.userId, {
            body: String(body.body ?? ''),
            visibility: body.visibility as 'friends' | 'public' | 'only_me' | undefined,
            communityId: body.communityId ? String(body.communityId) : undefined,
            assetIds: Array.isArray(body.assetIds) ? (body.assetIds as string[]) : undefined,
          });
          if (!created.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: created.code, message: created.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: created.data });
        }

        if (pathname === '/api/posts/mutate' && method === 'POST') {
          const body = await readJsonBody(req);
          const mut = frensDb.mutatePost(
            auth.userId,
            String(body.postId ?? ''),
            body.action as Parameters<FrensDatabase['mutatePost']>[2],
          );
          if (!mut.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: mut.code, message: mut.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: mut.data });
        }

        if (pathname === '/api/communities' && method === 'GET') {
          const category = urlObj.searchParams.get('category') ?? undefined;
          return sendJson(res, 200, {
            ok: true,
            data: { communities: frensDb.listCommunities(auth.userId, category) },
          });
        }

        if (pathname === '/api/communities/join' && method === 'POST') {
          const body = await readJsonBody(req);
          const resJoin = frensDb.toggleCommunityMembership(
            auth.userId,
            String(body.communityId ?? ''),
            Boolean(body.join),
          );
          if (!resJoin.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: resJoin.code, message: resJoin.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: resJoin.data });
        }

        if (pathname === '/api/follows' && method === 'POST') {
          const body = await readJsonBody(req);
          const resFol = frensDb.toggleFollowCreator(
            auth.userId,
            String(body.creatorId ?? ''),
            Boolean(body.follow),
          );
          if (!resFol.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: resFol.code, message: resFol.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: resFol.data });
        }

        // Iteration 8 — Voice & Video Calls (WebRTC Signaling & History)
        if (pathname === '/api/calls' && method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            data: { calls: frensDb.listCallHistory(auth.userId) },
          });
        }

        if (pathname === '/api/calls/start' && method === 'POST') {
          const body = await readJsonBody(req);
          const callType = body.callType === 'video' ? 'video' : 'voice';
          const started = frensDb.startCallSession(
            auth.userId,
            String(body.conversationId ?? ''),
            callType,
          );
          if (!started.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: started.code, message: started.message },
            });
          }
          const callerProf = frensDb.getProfileForViewer(auth.userId, auth.userId);
          wsHub.sendToUser(started.data.calleeId, {
            event: 'call:incoming',
            callId: started.data.callId,
            conversationId: String(body.conversationId ?? ''),
            callerId: auth.userId,
            callerDisplayName: callerProf?.displayName ?? 'Fren',
            callType: started.data.callType,
          });
          return sendJson(res, 201, { ok: true, data: started.data });
        }

        if (pathname === '/api/calls/update' && method === 'POST') {
          const body = await readJsonBody(req);
          const updated = frensDb.updateCallSession(
            auth.userId,
            String(body.callId ?? ''),
            body.decision as 'accept' | 'decline' | 'end' | 'missed',
          );
          if (!updated.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: updated.code, message: updated.message },
            });
          }
          const peerId =
            updated.data.callerId === auth.userId
              ? String(updated.data.calleeId)
              : String(updated.data.callerId);
          wsHub.sendToUser(peerId, {
            event: 'call:updated',
            call: updated.data,
          });
          return sendJson(res, 200, { ok: true, data: updated.data });
        }

        // Section 34 — Global Authorized Search
        if (pathname === '/api/search' && method === 'GET') {
          const rl = rateLimiter.check(`gsearch:${auth.userId}`, 45, 60_000);
          if (!rl.allowed) return sendRateLimited(res, rl.retryAfterSec);
          const q = urlObj.searchParams.get('q') ?? '';
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.globalSearch(auth.userId, q),
          });
        }

        // Phase C — Prototype 1:1 E2EE Key Fingerprint Verification & Toggle
        if (pathname.startsWith('/api/conversations/') && pathname.endsWith('/e2ee')) {
          const convId = decodeURIComponent(
            pathname.slice('/api/conversations/'.length, -'/e2ee'.length),
          );
          if (method === 'GET') {
            const ver = frensDb.getConversationKeyVerification(auth.userId, convId);
            if (!ver.ok) {
              return sendJson(res, 403, {
                ok: false,
                error: { code: ver.code, message: ver.message },
              });
            }
            return sendJson(res, 200, { ok: true, data: ver.data });
          }
          if (method === 'POST') {
            const body = await readJsonBody(req);
            const toggled = frensDb.toggleConversationE2ee(
              auth.userId,
              convId,
              Boolean(body.enabled),
            );
            if (!toggled.ok) {
              return sendJson(res, 403, {
                ok: false,
                error: { code: toggled.code, message: toggled.message },
              });
            }
            for (const memberId of frensDb.getActiveConversationMemberIds(convId)) {
              wsHub.sendToUser(memberId, {
                event: 'conversation:updated',
                conversationId: convId,
              });
            }
            return sendJson(res, 200, { ok: true, data: toggled.data });
          }
        }

        /* ===================================================================
           PHASE 2 REST ENDPOINTS — PROFILE VIBES, CREWS, SIDEQUESTS,
           OP-CONTROLLED SHARING, THE LOOP, SPARKS, THREADS & VIBE CHECK
           =================================================================== */
        if (pathname.startsWith('/api/profile-vibes/') && method === 'GET') {
          const handle = decodeURIComponent(pathname.slice('/api/profile-vibes/'.length));
          const pv = frensDb.getProfileVibesForViewer(auth.userId, handle);
          if (!pv) {
            return sendJson(res, 404, {
              ok: false,
              error: { code: 'USER_NOT_FOUND', message: 'Profile Vibes not found.' },
            });
          }
          return sendJson(res, 200, { ok: true, data: pv });
        }

        // Crews (Main Social Communities)
        if (pathname === '/api/crews' && method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.listCrewsForUser(auth.userId),
          });
        }

        if (pathname === '/api/crews' && method === 'POST') {
          const body = await readJsonBody(req);
          const created = frensDb.createCrew(
            auth.userId,
            body as Parameters<FrensDatabase['createCrew']>[1],
          );
          if (!created.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: created.code, message: created.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: created.data });
        }

        if (pathname.startsWith('/api/crews/') && method === 'GET') {
          const crewId = decodeURIComponent(pathname.slice('/api/crews/'.length));
          const details = frensDb.getCrewDetails(auth.userId, crewId);
          if (!details.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: details.code, message: details.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: details.data });
        }

        if (
          pathname.startsWith('/api/crews/') &&
          pathname.endsWith('/membership') &&
          method === 'POST'
        ) {
          const crewId = decodeURIComponent(
            pathname.slice('/api/crews/'.length, -'/membership'.length),
          );
          const body = await readJsonBody(req);
          const act = frensDb.inviteOrJoinCrew(
            auth.userId,
            crewId,
            body as Parameters<FrensDatabase['inviteOrJoinCrew']>[2],
          );
          if (!act.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: act.code, message: act.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: act.data });
        }

        if (
          pathname.startsWith('/api/crews/') &&
          pathname.endsWith('/respond') &&
          method === 'POST'
        ) {
          const crewId = decodeURIComponent(
            pathname.slice('/api/crews/'.length, -'/respond'.length),
          );
          const body = await readJsonBody(req);
          const resp = frensDb.respondCrewMembership(
            auth.userId,
            crewId,
            String(body.targetUserId ?? auth.userId),
            body.decision as 'accept' | 'decline',
          );
          if (!resp.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: resp.code, message: resp.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: resp.data });
        }

        // SideQuests (Private Circles Within Circles)
        if (pathname === '/api/sidequests' && method === 'GET') {
          const parentCrewId = urlObj.searchParams.get('parentCrewId') ?? undefined;
          return sendJson(res, 200, {
            ok: true,
            data: { sidequests: frensDb.listSideQuestsForUser(auth.userId, parentCrewId) },
          });
        }

        if (pathname === '/api/sidequests' && method === 'POST') {
          const body = await readJsonBody(req);
          const sq = frensDb.createSideQuest(
            auth.userId,
            body as Parameters<FrensDatabase['createSideQuest']>[1],
          );
          if (!sq.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: sq.code, message: sq.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: sq.data });
        }

        if (pathname.startsWith('/api/sidequests/') && method === 'GET') {
          const sqId = decodeURIComponent(pathname.slice('/api/sidequests/'.length));
          const details = frensDb.getSideQuestDetails(auth.userId, sqId);
          if (!details.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: details.code, message: details.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: details.data });
        }

        if (
          pathname.startsWith('/api/sidequests/') &&
          pathname.endsWith('/invite') &&
          method === 'POST'
        ) {
          const sqId = decodeURIComponent(
            pathname.slice('/api/sidequests/'.length, -'/invite'.length),
          );
          const body = await readJsonBody(req);
          const inv = frensDb.inviteToSideQuest(
            auth.userId,
            sqId,
            String(body.targetUsernameOrId ?? ''),
          );
          if (!inv.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: inv.code, message: inv.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: inv.data });
        }

        if (
          pathname.startsWith('/api/sidequests/') &&
          pathname.endsWith('/respond') &&
          method === 'POST'
        ) {
          const sqId = decodeURIComponent(
            pathname.slice('/api/sidequests/'.length, -'/respond'.length),
          );
          const body = await readJsonBody(req);
          const resp = frensDb.respondSideQuestInvite(
            auth.userId,
            sqId,
            body.decision as 'accept' | 'decline',
          );
          if (!resp.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: resp.code, message: resp.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: resp.data });
        }

        // Scoped Posts & OP-Controlled Sharing
        if (pathname === '/api/scoped-posts' && method === 'POST') {
          const body = await readJsonBody(req);
          const post = frensDb.createScopedPost(
            auth.userId,
            body as Parameters<FrensDatabase['createScopedPost']>[1],
          );
          if (!post.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: post.code, message: post.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: post.data });
        }

        if (pathname.startsWith('/api/scoped-posts/') && method === 'GET') {
          const postId = decodeURIComponent(pathname.slice('/api/scoped-posts/'.length));
          const destType = urlObj.searchParams.get('destinationType') ?? '';
          const destId = urlObj.searchParams.get('destinationId') ?? '';
          const via =
            destType && destId ? { destinationType: destType, destinationId: destId } : undefined;
          const post = frensDb.getScopedPostForViewer(auth.userId, postId, via);
          if (!post.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: post.code, message: post.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: post.data });
        }

        if (pathname === '/api/sharing' && method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.listOpSharingDashboard(auth.userId),
          });
        }

        if (pathname === '/api/sharing/request' && method === 'POST') {
          const body = await readJsonBody(req);
          const reqShare = frensDb.requestPostShare(
            auth.userId,
            body as Parameters<FrensDatabase['requestPostShare']>[1],
          );
          if (!reqShare.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: reqShare.code, message: reqShare.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: reqShare.data });
        }

        if (pathname === '/api/sharing/respond' && method === 'POST') {
          const body = await readJsonBody(req);
          const resp = frensDb.respondSharingRequest(
            auth.userId,
            String(body.requestId ?? ''),
            body.decision as 'approve' | 'decline',
          );
          if (!resp.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: resp.code, message: resp.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: resp.data });
        }

        if (pathname === '/api/sharing/revoke' && method === 'POST') {
          const body = await readJsonBody(req);
          const rev = frensDb.revokeSharingGrant(auth.userId, String(body.grantId ?? ''));
          if (!rev.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: rev.code, message: rev.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: rev.data });
        }

        // The Loop (Intelligent Discovery Feed)
        if (pathname === '/api/loop' && method === 'GET') {
          const view = (urlObj.searchParams.get('view') ?? 'for_your_vibe') as Parameters<
            FrensDatabase['getLoopFeed']
          >[1];
          return sendJson(res, 200, {
            ok: true,
            data: { items: frensDb.getLoopFeed(auth.userId, view) },
          });
        }

        if (pathname === '/api/loop/preferences' && method === 'POST') {
          const body = await readJsonBody(req);
          return sendJson(res, 200, {
            ok: true,
            data: frensDb.setLoopTopicPreference(
              auth.userId,
              String(body.topicSlug ?? 'general'),
              body.preference as 'more' | 'less' | 'not_my_vibe' | 'muted',
            ),
          });
        }

        // Sparks (Turn Content Into Connection)
        if (pathname === '/api/sparks' && method === 'GET') {
          return sendJson(res, 200, {
            ok: true,
            data: { sparks: frensDb.listSparksForUser(auth.userId) },
          });
        }

        if (pathname === '/api/sparks' && method === 'POST') {
          const body = await readJsonBody(req);
          const created = frensDb.createSpark(
            auth.userId,
            body as Parameters<FrensDatabase['createSpark']>[1],
          );
          if (!created.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: created.code, message: created.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: created.data });
        }

        if (
          pathname.startsWith('/api/sparks/') &&
          pathname.endsWith('/join') &&
          method === 'POST'
        ) {
          const sparkId = decodeURIComponent(
            pathname.slice('/api/sparks/'.length, -'/join'.length),
          );
          const joinRes = frensDb.requestToJoinSpark(auth.userId, sparkId);
          if (!joinRes.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: joinRes.code, message: joinRes.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: joinRes.data });
        }

        if (
          pathname.startsWith('/api/sparks/') &&
          pathname.endsWith('/respond') &&
          method === 'POST'
        ) {
          const sparkId = decodeURIComponent(
            pathname.slice('/api/sparks/'.length, -'/respond'.length),
          );
          const body = await readJsonBody(req);
          const resp = frensDb.respondSparkJoinRequest(
            auth.userId,
            sparkId,
            String(body.targetUserId ?? ''),
            body.decision as 'approve' | 'decline',
          );
          if (!resp.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: resp.code, message: resp.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: resp.data });
        }

        if (
          pathname.startsWith('/api/sparks/') &&
          pathname.endsWith('/messages') &&
          method === 'POST'
        ) {
          const sparkId = decodeURIComponent(
            pathname.slice('/api/sparks/'.length, -'/messages'.length),
          );
          const body = await readJsonBody(req);
          const msg = frensDb.postSparkMessage(
            auth.userId,
            sparkId,
            String(body.body ?? ''),
            body.voteOption ? String(body.voteOption) : undefined,
          );
          if (!msg.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: msg.code, message: msg.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: msg.data });
        }

        if (pathname.startsWith('/api/sparks/') && method === 'GET') {
          const sparkId = decodeURIComponent(pathname.slice('/api/sparks/'.length));
          const details = frensDb.getSparkDetails(auth.userId, sparkId);
          if (!details.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: details.code, message: details.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: details.data });
        }

        // Focused Discussion Threads & SideQuest Graduation
        if (pathname === '/api/threads' && method === 'GET') {
          const scopeType = (urlObj.searchParams.get('scopeType') ?? 'crew') as
            'crew' | 'sidequest' | 'conversation';
          const scopeId = urlObj.searchParams.get('scopeId') ?? '';
          return sendJson(res, 200, {
            ok: true,
            data: { threads: frensDb.listDiscussionThreads(auth.userId, scopeType, scopeId) },
          });
        }

        if (pathname === '/api/threads' && method === 'POST') {
          const body = await readJsonBody(req);
          const created = frensDb.createDiscussionThread(
            auth.userId,
            body as Parameters<FrensDatabase['createDiscussionThread']>[1],
          );
          if (!created.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: created.code, message: created.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: created.data });
        }

        if (
          pathname.startsWith('/api/threads/') &&
          pathname.endsWith('/messages') &&
          method === 'POST'
        ) {
          const threadId = decodeURIComponent(
            pathname.slice('/api/threads/'.length, -'/messages'.length),
          );
          const body = await readJsonBody(req);
          const msg = frensDb.postThreadMessage(
            auth.userId,
            threadId,
            String(body.body ?? ''),
            body.replyToId ? String(body.replyToId) : undefined,
          );
          if (!msg.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: msg.code, message: msg.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: msg.data });
        }

        if (
          pathname.startsWith('/api/threads/') &&
          pathname.endsWith('/graduate-sidequest') &&
          method === 'POST'
        ) {
          const threadId = decodeURIComponent(
            pathname.slice('/api/threads/'.length, -'/graduate-sidequest'.length),
          );
          const body = await readJsonBody(req);
          const grad = frensDb.graduateThreadToSideQuest(
            auth.userId,
            threadId,
            String(body.name ?? ''),
            Array.isArray(body.inviteUsernamesOrIds)
              ? (body.inviteUsernamesOrIds as string[])
              : undefined,
          );
          if (!grad.ok) {
            return sendJson(res, 403, {
              ok: false,
              error: { code: grad.code, message: grad.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: grad.data });
        }

        // Vibe Check (Contextual Gen Z Language & Slang Assistant)
        if (pathname === '/api/vibe-check' && method === 'GET') {
          const q = urlObj.searchParams.get('q') ?? undefined;
          return sendJson(res, 200, {
            ok: true,
            data: { terms: frensDb.listVibeCheckTerms(auth.userId, q) },
          });
        }

        if (pathname === '/api/vibe-check/detect' && method === 'POST') {
          const body = await readJsonBody(req);
          return sendJson(res, 200, {
            ok: true,
            data: { matches: frensDb.detectVibeCheckInText(String(body.text ?? '')) },
          });
        }

        if (pathname === '/api/vibe-check/bookmark' && method === 'POST') {
          const body = await readJsonBody(req);
          const bm = frensDb.toggleVibeCheckBookmark(auth.userId, String(body.termSlug ?? ''));
          if (!bm.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: bm.code, message: bm.message },
            });
          }
          return sendJson(res, 200, { ok: true, data: bm.data });
        }

        if (pathname === '/api/vibe-check/suggest' && method === 'POST') {
          const body = await readJsonBody(req);
          const sug = frensDb.suggestVibeCheckTerm(
            auth.userId,
            body as Parameters<FrensDatabase['suggestVibeCheckTerm']>[1],
          );
          if (!sug.ok) {
            return sendJson(res, 400, {
              ok: false,
              error: { code: sug.code, message: sug.message },
            });
          }
          return sendJson(res, 201, { ok: true, data: sug.data });
        }

        return sendJson(res, 404, {
          ok: false,
          error: { code: 'NOT_FOUND', message: `Unknown endpoint ${pathname}` },
        });
      }

      // Static PWA Assets
      const staticFile = resolvePublicFile(pathname);
      if (staticFile) {
        const mime = getMimeType(staticFile);
        res.writeHead(200, {
          'Content-Type': mime,
          'Cache-Control': pathname.endsWith('.html') ? 'no-cache' : 'public, max-age=300',
        });
        res.end(fs.readFileSync(staticFile));
        return;
      }

      // SPA / App Router Fallback to index.html
      const indexFile = path.join(PUBLIC_DIR, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        res.end(fs.readFileSync(indexFile));
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
    } catch (err) {
      console.error('Server error:', err);
      sendJson(res, 500, {
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' },
      });
    }
  });

  server.on('upgrade', (req, socket) => {
    const host = req.headers.host ?? `localhost:${port}`;
    const urlObj = new URL(req.url ?? '/', `http://${host}`);
    if (urlObj.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE] ?? null;
    wsHub.handleUpgrade(req, socket, token);
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`frens. full-stack server listening on http://localhost:${port}`);
  });

  return { server, frensDb, wsHub };
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = decodeURIComponent(pair.slice(idx + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

function setSessionCookie(res: ServerResponse, token: string): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${14 * 86400}`,
  );
}

function clearSessionCookie(res: ServerResponse): void {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function sendRateLimited(res: ServerResponse, retryAfterSec: number): void {
  res.setHeader('Retry-After', String(retryAfterSec));
  sendJson(res, 429, {
    ok: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: `Too many requests. Please wait ${retryAfterSec}s.`,
      retryAfterSec,
    },
  });
}

function readJsonBody(
  req: IncomingMessage,
  maxBytes: number = 2 * 1024 * 1024,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>);
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

function resolvePublicFile(pathname: string): string | null {
  if (pathname === '/' || pathname.includes('..')) return null;
  const candidate = path.resolve(PUBLIC_DIR, `.${pathname}`);
  if (!candidate.startsWith(PUBLIC_DIR)) return null;
  if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    return candidate;
  }
  return null;
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.html':
      return 'text/html; charset=utf-8';
    case '.css':
      return 'text/css; charset=utf-8';
    case '.js':
    case '.mjs':
      return 'application/javascript; charset=utf-8';
    case '.json':
    case '.webmanifest':
      return 'application/manifest+json; charset=utf-8';
    case '.svg':
      return 'image/svg+xml';
    case '.png':
      return 'image/png';
    default:
      return 'application/octet-stream';
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startFrensServer();
}
