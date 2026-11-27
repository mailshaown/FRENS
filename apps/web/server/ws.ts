/**
 * Zero-Dependency RFC 6455 WebSocket Realtime Hub for Frens
 * Authenticates via HttpOnly session cookie on HTTP Upgrade and handles:
 * - Conversation Broadcast (Typing indicators)
 * - Opt-in Presence (Online status)
 * - Instant Server-to-Client Events (Messages, Drops, Receipts, Reactions, Friend Requests)
 */
import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import type { FrensDatabase } from './db.ts';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

interface ConnectedPeer {
  socket: Duplex;
  userId: string;
}

export class FrensRealtimeHub {
  private peersByUser: Map<string, Set<ConnectedPeer>> = new Map();
  private db: FrensDatabase;

  constructor(db: FrensDatabase) {
    this.db = db;
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, sessionToken: string | null): void {
    const auth = this.db.authenticateSession(sessionToken);
    const key = req.headers['sec-websocket-key'];
    if (!auth || typeof key !== 'string') {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(key + WS_GUID)
      .digest('base64');
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n'),
    );

    const peer: ConnectedPeer = { socket, userId: auth.userId };
    let set = this.peersByUser.get(auth.userId);
    if (!set) {
      set = new Set();
      this.peersByUser.set(auth.userId, set);
    }
    set.add(peer);

    this.broadcastPresenceUpdate(auth.userId, true);

    let buffer = Buffer.alloc(0);
    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 2) {
        const parsed = decodeWsFrame(buffer);
        if (!parsed) break;
        buffer = buffer.subarray(parsed.bytesConsumed);
        if (parsed.opcode === 0x8) {
          // Close frame
          this.cleanupPeer(peer);
          socket.end();
          return;
        }
        if (parsed.opcode === 0x9) {
          // Ping -> Pong
          this.sendRawFrame(socket, 0x0a, parsed.payload);
          continue;
        }
        if (parsed.opcode === 0x1) {
          this.handleClientJson(peer, parsed.payload.toString('utf8'));
        }
      }
    });

    socket.on('close', () => this.cleanupPeer(peer));
    socket.on('error', () => this.cleanupPeer(peer));

    this.sendToPeer(peer, {
      event: 'connected',
      userId: auth.userId,
      onlineFriendIds: this.getVisibleOnlineFriendIds(auth.userId),
    });
  }

  private cleanupPeer(peer: ConnectedPeer): void {
    const set = this.peersByUser.get(peer.userId);
    if (!set) return;
    set.delete(peer);
    if (set.size === 0) {
      this.peersByUser.delete(peer.userId);
      this.broadcastPresenceUpdate(peer.userId, false);
    }
  }

  private handleClientJson(peer: ConnectedPeer, text: string): void {
    try {
      const msg = JSON.parse(text) as {
        type?: string;
        conversationId?: string;
        isTyping?: boolean;
        targetUserId?: string;
        callId?: string;
        signal?: Record<string, unknown>;
      };
      if (msg.type === 'typing' && typeof msg.conversationId === 'string') {
        const senderPriv = this.db.getSettingsBundle(peer.userId).privacySettings;
        if (!senderPriv.sendTypingIndicators) return;
        const memberIds = this.db.getActiveConversationMemberIds(msg.conversationId);
        if (!memberIds.includes(peer.userId)) return;
        const prof = this.db.getProfileForViewer(peer.userId, peer.userId);
        for (const targetId of memberIds) {
          if (targetId !== peer.userId && !this.db.isBlockedEitherWay(peer.userId, targetId)) {
            this.sendToUser(targetId, {
              event: 'typing',
              conversationId: msg.conversationId,
              userId: peer.userId,
              displayName: prof?.displayName ?? 'Fren',
              isTyping: Boolean(msg.isTyping),
            });
          }
        }
      } else if (
        msg.type === 'webrtc:signal' &&
        typeof msg.targetUserId === 'string' &&
        typeof msg.callId === 'string' &&
        this.db.areFriends(peer.userId, msg.targetUserId)
      ) {
        this.sendToUser(msg.targetUserId, {
          event: 'webrtc:signal',
          callId: msg.callId,
          fromUserId: peer.userId,
          signal: msg.signal ?? {},
        });
      }
    } catch {
      // Ignore malformed client frames
    }
  }

  private getVisibleOnlineFriendIds(viewerId: string): string[] {
    const myPriv = this.db.getSettingsBundle(viewerId).privacySettings;
    if (!myPriv.showOnlineStatus) return [];
    const rels = this.db.listRelationships(viewerId);
    return rels.friends
      .filter((f) => Boolean(f.showOnlineStatus) && this.peersByUser.has(String(f.id)))
      .map((f) => String(f.id));
  }

  private broadcastPresenceUpdate(userId: string, online: boolean): void {
    const myPriv = this.db.getSettingsBundle(userId).privacySettings;
    if (!myPriv.showOnlineStatus) return;
    const rels = this.db.listRelationships(userId);
    for (const f of rels.friends) {
      const fid = String(f.id);
      const fPriv = this.db.getSettingsBundle(fid).privacySettings;
      if (fPriv.showOnlineStatus) {
        this.sendToUser(fid, { event: 'presence', userId, online });
      }
    }
  }

  sendToUser(userId: string, payload: Record<string, unknown>): void {
    const set = this.peersByUser.get(userId);
    if (!set) return;
    for (const peer of set) {
      this.sendToPeer(peer, payload);
    }
  }

  notifyConversationMembers(conversationId: string, payload: Record<string, unknown>): void {
    const members = this.db.getActiveConversationMemberIds(conversationId);
    for (const uid of members) {
      this.sendToUser(uid, payload);
    }
  }

  private sendToPeer(peer: ConnectedPeer, payload: Record<string, unknown>): void {
    const buf = Buffer.from(JSON.stringify(payload), 'utf8');
    this.sendRawFrame(peer.socket, 0x01, buf);
  }

  private sendRawFrame(socket: Duplex, opcode: number, payload: Buffer): void {
    const len = payload.length;
    let header: Buffer;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | opcode;
      header[1] = len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(len), 2);
    }
    try {
      socket.write(Buffer.concat([header, payload]));
    } catch {
      // Ignore write to closed socket
    }
  }
}

function decodeWsFrame(
  buf: Buffer,
): { opcode: number; payload: Buffer; bytesConsumed: number } | null {
  if (buf.length < 2) return null;
  const byte0 = buf[0] ?? 0;
  const byte1 = buf[1] ?? 0;
  const opcode = byte0 & 0x0f;
  const masked = (byte1 & 0x80) !== 0;
  let payloadLen = byte1 & 0x7f;
  let offset = 2;

  if (payloadLen === 126) {
    if (buf.length < 4) return null;
    payloadLen = buf.readUInt16BE(2);
    offset = 4;
  } else if (payloadLen === 127) {
    if (buf.length < 10) return null;
    const big = buf.readBigUInt64BE(2);
    if (big > BigInt(2 * 1024 * 1024)) return null;
    payloadLen = Number(big);
    offset = 10;
  }

  const maskLen = masked ? 4 : 0;
  if (buf.length < offset + maskLen + payloadLen) return null;

  let maskKey: Buffer | null = null;
  if (masked) {
    maskKey = buf.subarray(offset, offset + 4);
    offset += 4;
  }

  const payload = Buffer.from(buf.subarray(offset, offset + payloadLen));
  if (masked && maskKey) {
    for (let i = 0; i < payload.length; i++) {
      payload[i] = (payload[i] ?? 0) ^ (maskKey[i % 4] ?? 0);
    }
  }

  return { opcode, payload, bytesConsumed: offset + payloadLen };
}
