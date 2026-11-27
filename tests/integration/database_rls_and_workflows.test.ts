import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FrensDatabase, stripJpegExifSegments } from '../../apps/web/server/db.ts';

describe('Integration & RLS Security Suite — FrensDatabase', () => {
  let tmpDir = '';
  let frensDb: FrensDatabase;

  before(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frens-int-test-'));
    frensDb = new FrensDatabase({
      dataDir: tmpDir,
      signingSecret: 'integration-test-hmac-secret-key-2026',
    });
  });

  after(() => {
    try {
      frensDb.db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  });

  it('INT-AUTH-01 & INT-RLS-01: registers 18+ users, verifies email, hides PII (DOB/email), and enforces FrenCode rotation', () => {
    const underage = frensDb.registerUser(
      {
        firstName: 'Kid',
        lastName: 'User',
        dateOfBirth: '2012-01-01',
        displayName: 'Kid',
        username: 'kid_user',
        email: 'kid@example.com',
        password: 'ValidPassword123!',
        acceptedTerms: true,
        acknowledgedPrivacy: true,
      },
      new Date('2026-11-27T00:00:00Z'),
    );
    assert.equal(underage.ok, false);
    if (!underage.ok) assert.equal(underage.code, 'AUTH_AGE_INELIGIBLE');

    const mayaReg = frensDb.registerUser({
      firstName: 'Maya',
      lastName: 'Chen',
      dateOfBirth: '2003-04-12',
      displayName: 'Maya Chen',
      username: 'maya.chen',
      email: 'maya@example.edu',
      password: 'MayaStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    assert.equal(mayaReg.ok, true);
    if (!mayaReg.ok) return;

    // Verify email via dev mailbox token
    const mailbox = frensDb.getDevMailboxTokens('maya@example.edu');
    assert.equal(mailbox.length, 1);
    const verified = frensDb.verifyEmailToken(mailbox[0]!.token);
    assert.equal(verified.ok, true);

    const authCtx = frensDb.authenticateSession(mayaReg.data.sessionToken);
    assert.ok(authCtx);
    assert.equal(authCtx.emailVerified, true);

    // Public/Stranger view must NOT contain email or date_of_birth or restricted bio
    frensDb.updateProfile(mayaReg.data.userId, { bio: 'Friends-only private bio' });
    const strangerView = frensDb.getProfileForViewer('stranger_uuid', 'maya.chen');
    assert.ok(strangerView);
    assert.equal('email' in strangerView, false);
    assert.equal('dateOfBirth' in strangerView, false);
    assert.equal(strangerView.bio, '', 'Private friends-only bio hidden from non-friends');

    // FrenCode rotation invalidates old code immediately
    const selfView = frensDb.getProfileForViewer(mayaReg.data.userId, mayaReg.data.userId);
    const oldCode = String(selfView?.frenCode);
    const newCode = frensDb.rotateProfileInvite(mayaReg.data.userId);
    assert.notEqual(oldCode, newCode);
    assert.equal(frensDb.resolveProfileInvite(null, oldCode).ok, false);
    assert.equal(frensDb.resolveProfileInvite(null, newCode).ok, true);
  });

  it('INT-CHAT-01 & INT-EXP-01: enforces friendships, idempotent FrenChat, View-Once Drops, Vanish expiry, and Memz ownership', () => {
    const alice = frensDb.registerUser({
      firstName: 'Alice',
      lastName: 'Park',
      dateOfBirth: '2001-08-20',
      displayName: 'Alice Park',
      username: 'alice.p',
      email: 'alice@example.edu',
      password: 'AliceStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    const bob = frensDb.registerUser({
      firstName: 'Bob',
      lastName: 'Kim',
      dateOfBirth: '2002-02-10',
      displayName: 'Bob Kim',
      username: 'bob.k',
      email: 'bob@example.edu',
      password: 'BobStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    assert.ok(alice.ok && bob.ok);
    const aliceId = alice.data.userId;
    const bobId = bob.data.userId;

    // Non-friends cannot start a private FrenChat by default
    assert.equal(frensDb.getOrCreateDirectConversation(aliceId, bobId).ok, false);

    // Send & accept friend request (duplicate pending blocked)
    const req1 = frensDb.sendFriendRequest(aliceId, 'bob.k');
    assert.equal(req1.ok, true);
    assert.equal(
      frensDb.sendFriendRequest(bobId, 'alice.p').ok,
      false,
      'Symmetric duplicate blocked',
    );
    if (!req1.ok) return;
    assert.equal(frensDb.respondFriendRequest(bobId, req1.data.requestId, 'accept').ok, true);
    assert.equal(frensDb.areFriends(aliceId, bobId), true);

    // Start 1:1 FrenChat & verify idempotent client_msg_id submission
    const conv = frensDb.getOrCreateDirectConversation(aliceId, bobId);
    assert.ok(conv.ok);
    const convId = conv.data.conversationId;

    const msgA = frensDb.sendMessage(aliceId, {
      conversationId: convId,
      clientMsgId: '11111111-1111-4111-8111-111111111111',
      body: 'Hey Bob!',
    });
    const msgRetry = frensDb.sendMessage(aliceId, {
      conversationId: convId,
      clientMsgId: '11111111-1111-4111-8111-111111111111',
      body: 'Hey Bob!',
    });
    assert.ok(msgA.ok && msgRetry.ok);
    assert.equal(msgA.data.id, msgRetry.data.id, 'Idempotent retry returns same message row');

    // Upload JPEG with APP1 EXIF segment -> verify EXIF stripped & View-Once Drop works once
    const jpegWithExif = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0xff, 0xda, 0x01,
      0x02, 0xff, 0xd9,
    ]);
    const stripped = stripJpegExifSegments(jpegWithExif);
    assert.equal(stripped.includes(0xe1), false, 'APP1 EXIF segment stripped');

    const up = frensDb.uploadMediaAsset(aliceId, 'drops', jpegWithExif, 'image/jpeg');
    assert.ok(up.ok);
    const assetId = up.data.assetId;

    // Bob CANNOT save Alice's asset to his Memz
    assert.equal(
      frensDb.saveToMemz(bobId, { assetId, sourceType: 'frencam', caption: 'Sneaky save' }).ok,
      false,
    );
    // Alice CAN save her own capture to Memz
    assert.equal(
      frensDb.saveToMemz(aliceId, { assetId, sourceType: 'frencam', caption: 'My capture' }).ok,
      true,
    );

    const dropMsg = frensDb.sendDrop(aliceId, {
      conversationId: convId,
      assetId,
      viewPolicy: 'view_once',
      caption: 'View once sunset',
    });
    assert.ok(dropMsg.ok);
    const dropId = String((dropMsg.data.drop as { id: string }).id);

    const firstOpen = frensDb.openDrop(bobId, dropId);
    assert.equal(firstOpen.ok, true, 'First open of View-Once Drop succeeds');
    const secondOpen = frensDb.openDrop(bobId, dropId);
    assert.equal(secondOpen.ok, false, 'Second open of View-Once Drop rejected');
    if (!secondOpen.ok) assert.equal(secondOpen.code, 'DROP_EXPIRED');

    // Vanish message expiration: synchronous read cutoff + hard purge
    const t0 = Date.now();
    const vanishMsg = frensDb.sendMessage(
      aliceId,
      {
        conversationId: convId,
        clientMsgId: '22222222-2222-4222-8222-222222222222',
        body: 'Top secret 30s vanish note',
        vanishModeOverride: '30s',
      },
      t0 - 31_000, // Created 31s ago -> already expired!
    );
    assert.ok(vanishMsg.ok);
    const bobFeed = frensDb.listMessages(bobId, convId);
    assert.ok(bobFeed.ok);
    assert.equal(
      bobFeed.data.messages.some((m) => m.body === 'Top secret 30s vanish note'),
      false,
      'Expired Vanish message immediately blocked from read query',
    );
  });

  it('INT-GRP-01, INT-RLS-09 & INT-ADM-01: enforces Frenzy removal cutoff, silent Inner Circle, blocking, and immutable admin_audit_logs', () => {
    const u1 = frensDb.registerUser({
      firstName: 'Zoe',
      lastName: 'Lin',
      dateOfBirth: '2000-01-15',
      displayName: 'Zoe Lin',
      username: 'zoe.lin',
      email: 'zoe@example.edu',
      password: 'ZoeStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    const u2 = frensDb.registerUser({
      firstName: 'Liam',
      lastName: 'K',
      dateOfBirth: '2000-06-15',
      displayName: 'Liam K',
      username: 'liam.k',
      email: 'liam@example.edu',
      password: 'LiamStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    const u3 = frensDb.registerUser({
      firstName: 'Noah',
      lastName: 'P',
      dateOfBirth: '2000-09-15',
      displayName: 'Noah P',
      username: 'noah.p',
      email: 'noah@example.edu',
      password: 'NoahStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    assert.ok(u1.ok && u2.ok && u3.ok);
    const zoeId = u1.data.userId;
    const liamId = u2.data.userId;
    const noahId = u3.data.userId;

    // Connect Zoe <-> Liam and Zoe <-> Noah
    const r1 = frensDb.sendFriendRequest(zoeId, 'liam.k');
    const r2 = frensDb.sendFriendRequest(zoeId, 'noah.p');
    if (r1.ok) frensDb.respondFriendRequest(liamId, r1.data.requestId, 'accept');
    if (r2.ok) frensDb.respondFriendRequest(noahId, r2.data.requestId, 'accept');

    // Inner Circle Moment: visible to Liam (in Inner Circle), hidden from Noah (regular friend)
    frensDb.setInnerCircleMembership(zoeId, liamId, true);
    frensDb.createMoment(zoeId, {
      caption: 'Inner Circle secret rooftop',
      visibility: 'inner_circle',
    });
    assert.equal(frensDb.listAuthorizedMoments(liamId).length, 1);
    assert.equal(frensDb.listAuthorizedMoments(noahId).length, 0);

    // Silent removal from Inner Circle emits ZERO notifications to Liam
    const notifsBefore = frensDb.listNotifications(liamId).length;
    frensDb.setInnerCircleMembership(zoeId, liamId, false);
    assert.equal(
      frensDb.listNotifications(liamId).length,
      notifsBefore,
      'Zero notification on Inner Circle removal',
    );
    assert.equal(frensDb.listAuthorizedMoments(liamId).length, 0);

    // Frenzy group: remove Noah -> Noah cannot send or read subsequent messages
    const grp = frensDb.createFrenzyGroup(zoeId, 'Film Crew', [liamId, noahId]);
    assert.ok(grp.ok);
    const grpId = grp.data.conversationId;
    frensDb.sendMessage(zoeId, {
      conversationId: grpId,
      clientMsgId: 'g-before',
      body: 'Before removal',
    });
    frensDb.manageFrenzyMember(zoeId, grpId, noahId, 'remove');

    // Advance 5ms so future message timestamp > removed_at
    const afterMs = Date.now() + 20;
    frensDb.sendMessage(
      zoeId,
      { conversationId: grpId, clientMsgId: 'g-after', body: 'After removal' },
      afterMs,
    );
    assert.equal(
      frensDb.sendMessage(noahId, {
        conversationId: grpId,
        clientMsgId: 'g-noah',
        body: 'Let me in',
      }).ok,
      false,
      'Removed member cannot send messages',
    );
    const noahHistory = frensDb.listMessages(noahId, grpId);
    assert.ok(noahHistory.ok);
    assert.equal(
      noahHistory.data.messages.some((m) => m.body === 'After removal'),
      false,
      'Removed member cannot retrieve future group messages',
    );

    // Blocking Noah hides Zoe completely
    frensDb.blockUser(zoeId, noahId, 'Unwanted messages');
    assert.equal(frensDb.getProfileForViewer(noahId, 'zoe.lin'), null);

    // Safety Report + Admin RBAC + Immutable Audit Log
    assert.equal(frensDb.getAdminDashboard(liamId).ok, false, 'Regular user rejected from /admin');
    const rep = frensDb.submitSafetyReport(zoeId, {
      reportedUserId: noahId,
      targetType: 'account',
      targetId: noahId,
      category: 'harassment',
      description: 'Repeated unwanted group spam',
    });
    assert.ok(rep.ok);

    frensDb.grantAdminRoleForBootstrap(zoeId, 'super_admin');
    const modRes = frensDb.executeAdminModerationAction(zoeId, {
      caseId: rep.data.caseId,
      targetUserId: noahId,
      actionType: 'suspend',
      reason: 'Confirmed harassment violation per community guidelines',
    });
    assert.equal(modRes.ok, true);
    assert.equal(
      frensDb.authenticateSession(u3.data.sessionToken),
      null,
      'Suspended user sessions revoked',
    );

    // Attempt to tamper with or delete admin_audit_logs must throw ABORT!
    assert.throws(() => {
      frensDb.db.exec(`DELETE FROM admin_audit_logs`);
    }, /append-only/);
    assert.throws(() => {
      frensDb.db.exec(`UPDATE admin_audit_logs SET reason = 'forged'`);
    }, /append-only/);
  });

  it('INT-FEED-CALL-SEARCH-01: enforces Social Feed visibility, 10 Discover Communities, Voice/Video Call sessions, and Global Search privacy', () => {
    const c1 = frensDb.registerUser({
      firstName: 'Kai',
      lastName: 'Vance',
      dateOfBirth: '2001-03-11',
      displayName: 'Kai Vance',
      username: 'kai.vance',
      email: 'kai@example.edu',
      password: 'KaiStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    const c2 = frensDb.registerUser({
      firstName: 'Sora',
      lastName: 'Takahashi',
      dateOfBirth: '2002-07-19',
      displayName: 'Sora Takahashi',
      username: 'sora.t',
      email: 'sora@example.edu',
      password: 'SoraStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    const stranger = frensDb.registerUser({
      firstName: 'Stranger',
      lastName: 'User',
      dateOfBirth: '2000-11-05',
      displayName: 'Stranger User',
      username: 'stranger.u',
      email: 'stranger@example.edu',
      password: 'StrangerPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    assert.ok(c1.ok && c2.ok && stranger.ok);
    const kaiId = c1.data.userId;
    const soraId = c2.data.userId;
    const strangerId = stranger.data.userId;

    // Connect Kai <-> Sora as friends
    const fr = frensDb.sendFriendRequest(kaiId, 'sora.t');
    assert.ok(fr.ok);
    frensDb.respondFriendRequest(soraId, fr.data.requestId, 'accept');

    // Verify 10 seeded Discover Communities
    const comms = frensDb.listCommunities(kaiId);
    assert.equal(comms.length, 10, 'All 10 approved Discover community categories seeded');
    const techComm = comms.find((c) => c.category === 'Technology');
    assert.ok(techComm);
    const joinRes = frensDb.toggleCommunityMembership(kaiId, String(techComm.id), true);
    assert.ok(joinRes.ok && joinRes.data.isJoined === true);

    // Create Friends-only post and Public Community post
    const friendsPost = frensDb.createPost(kaiId, {
      body: 'Private friends-only synthesis patch notes',
      visibility: 'friends',
    });
    const publicPost = frensDb.createPost(kaiId, {
      body: 'Open source WebRTC synth architecture in #Technology',
      visibility: 'public',
      communityId: String(techComm.id),
    });
    assert.ok(friendsPost.ok && publicPost.ok);
    const friendsPostId = String(friendsPost.data.id);
    const publicPostId = String(publicPost.data.id);

    // Friend (Sora) sees both posts; Stranger sees only the public post
    const soraFeed = frensDb.listFeedPosts(soraId, { filter: 'public' });
    const strangerFeed = frensDb.listFeedPosts(strangerId, { filter: 'public' });
    assert.equal(
      soraFeed.some((p) => p.id === friendsPostId),
      true,
      'Friend sees friends-only post',
    );
    assert.equal(
      strangerFeed.some((p) => p.id === friendsPostId),
      false,
      'Non-friend cannot see friends-only post',
    );
    assert.equal(
      strangerFeed.some((p) => p.id === publicPostId),
      true,
      'Non-friend sees public community post',
    );

    // React, Comment, and Save post
    assert.equal(
      frensDb.mutatePost(soraId, friendsPostId, {
        type: 'react',
        emoji: '⚡',
      }).ok,
      true,
    );
    assert.equal(
      frensDb.mutatePost(soraId, friendsPostId, {
        type: 'comment',
        body: 'Love the warm analog filter!',
      }).ok,
      true,
    );
    assert.equal(
      frensDb.mutatePost(soraId, friendsPostId, {
        type: 'save',
      }).ok,
      true,
    );
    const savedFeed = frensDb.listFeedPosts(soraId, { filter: 'saved' });
    assert.equal(savedFeed.length, 1);
    assert.equal((savedFeed[0]!.comments as unknown[]).length, 1);

    // Voice/Video Call Session between friends
    const conv = frensDb.getOrCreateDirectConversation(kaiId, soraId);
    assert.ok(conv.ok);
    const callStart = frensDb.startCallSession(kaiId, conv.data.conversationId, 'video');
    assert.ok(callStart.ok);
    const callUpdate = frensDb.updateCallSession(soraId, callStart.data.callId, 'missed');
    assert.ok(callUpdate.ok);
    assert.equal(
      frensDb.listNotifications(soraId).some((n) => n.kind === 'missed_call'),
      true,
      'Missed call emits real-time notification',
    );

    // Global Search returns authorized users, communities, posts, and messages
    const searchRes = frensDb.globalSearch(soraId, 'synth');
    assert.equal(searchRes.publicPosts.length >= 2, true);
    const strangerSearch = frensDb.globalSearch(strangerId, 'Private friends-only synthesis');
    assert.equal(
      strangerSearch.publicPosts.length,
      0,
      'Global search never leaks friends-only posts to non-friends',
    );
  });

  it('INT-PHASE-C-SEC-01: enforces TOTP 2FA enrollment, active device session revocation, notification category persistence, and 1:1 E2EE key verification', () => {
    const uA = frensDb.registerUser({
      firstName: 'Elena',
      lastName: 'Rostova',
      dateOfBirth: '2000-04-10',
      displayName: 'Elena Rostova',
      username: 'elena.r',
      email: 'elena@example.edu',
      password: 'ElenaStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    const uB = frensDb.registerUser({
      firstName: 'Devon',
      lastName: 'Miles',
      dateOfBirth: '2001-12-01',
      displayName: 'Devon Miles',
      username: 'devon.m',
      email: 'devon@example.edu',
      password: 'DevonStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    assert.ok(uA.ok && uB.ok);
    const elenaId = uA.data.userId;
    const devonId = uB.data.userId;

    // 1. TOTP 2FA enrollment & verification
    assert.equal(frensDb.getTotpStatus(elenaId).enabled, false);
    const enroll = frensDb.beginTotpEnrollment(elenaId);
    assert.equal(
      frensDb.confirmTotpEnrollment(elenaId, '999999').ok && enroll.currentCodePreview !== '999999',
      false,
    );
    const confirm = frensDb.confirmTotpEnrollment(elenaId, enroll.currentCodePreview);
    assert.equal(confirm.ok, true);
    assert.equal(frensDb.getTotpStatus(elenaId).enabled, true);
    assert.equal(frensDb.getTotpStatus(elenaId).backupCodesCount, 6);

    // 2. Active Device Sessions & Revocation
    const secondLogin = frensDb.loginWithPassword(
      'elena.r',
      'ElenaStrongPassword!26',
      'iOS Expo Companion',
    );
    assert.ok(secondLogin.ok);
    const auth1 = frensDb.authenticateSession(uA.data.sessionToken);
    assert.ok(auth1);
    const sessionsBefore = frensDb.listActiveSessions(elenaId, auth1.sessionId);
    assert.equal(sessionsBefore.length, 2);
    frensDb.revokeUserSession(elenaId, 'others', auth1.sessionId);
    assert.equal(frensDb.listActiveSessions(elenaId, auth1.sessionId).length, 1);
    assert.equal(
      frensDb.authenticateSession(secondLogin.data.sessionToken),
      null,
      'Revoked secondary device session cannot authenticate',
    );

    // 3. Notification Category Controls
    const notifUpdated = frensDb.updateNotificationSettings(elenaId, {
      pushEnabled: true,
      momentsEnabled: false,
      dropsEnabled: true,
    });
    assert.equal(notifUpdated.pushEnabled, true);
    assert.equal(notifUpdated.momentsEnabled, false);

    // 4. 1:1 Prototype E2EE Key Fingerprint & Safety Number Verification
    const req = frensDb.sendFriendRequest(elenaId, 'devon.m');
    assert.ok(req.ok);
    frensDb.respondFriendRequest(devonId, req.data.requestId, 'accept');
    const conv = frensDb.getOrCreateDirectConversation(elenaId, devonId);
    assert.ok(conv.ok);
    const verA = frensDb.getConversationKeyVerification(elenaId, conv.data.conversationId);
    const verB = frensDb.getConversationKeyVerification(devonId, conv.data.conversationId);
    assert.ok(verA.ok && verB.ok);
    assert.equal(
      verA.data.safetyNumber,
      verB.data.safetyNumber,
      'Both participants see the exact same 12-group E2EE safety number',
    );
    assert.equal(verA.data.myFingerprint, verB.data.peerFingerprint);
    const toggled = frensDb.toggleConversationE2ee(elenaId, conv.data.conversationId, true);
    assert.ok(toggled.ok && toggled.data.isE2ee === true);
  });
});
