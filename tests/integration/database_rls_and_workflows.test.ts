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

  it('INT-PHASE2-01: enforces Profile Vibes field-level privacy, Crew & SideQuest parent-lead isolation, OP-Controlled Sharing grants/revocation, The Loop, Sparks containment, Threads graduation, and Vibe Check', () => {
    const uMaya = frensDb.registerUser({
      firstName: 'Maya',
      lastName: 'Chen',
      dateOfBirth: '1999-05-14',
      displayName: 'Maya Chen',
      username: 'maya.p2',
      email: 'maya.p2@example.edu',
      password: 'MayaStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    const uLiam = frensDb.registerUser({
      firstName: 'Liam',
      lastName: 'K',
      dateOfBirth: '2000-08-21',
      displayName: 'Liam K',
      username: 'liam.p2',
      email: 'liam.p2@example.edu',
      password: 'LiamStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    const uNoah = frensDb.registerUser({
      firstName: 'Noah',
      lastName: 'P',
      dateOfBirth: '2001-01-19',
      displayName: 'Noah P',
      username: 'noah.p2',
      email: 'noah.p2@example.edu',
      password: 'NoahStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    const uOutsider = frensDb.registerUser({
      firstName: 'Aria',
      lastName: 'Guest',
      dateOfBirth: '2002-04-03',
      displayName: 'Aria Guest',
      username: 'aria.guest',
      email: 'aria.guest@example.edu',
      password: 'AriaStrongPassword!26',
      acceptedTerms: true,
      acknowledgedPrivacy: true,
    });
    assert.ok(uMaya.ok && uLiam.ok && uNoah.ok && uOutsider.ok);
    const mayaId = uMaya.data.userId;
    const liamId = uLiam.data.userId;
    const noahId = uNoah.data.userId;
    const ariaId = uOutsider.data.userId;

    // 1. Create a Private Crew (default) and a Public Crew
    const privateCrewRes = frensDb.createCrew(mayaId, {
      name: "University Class of '98",
      description: 'Alumni memories and milestones',
      category: 'Lifestyle',
    });
    const publicCrewRes = frensDb.createCrew(mayaId, {
      name: 'Synth & Photography Collective',
      description: 'Open creative community',
      category: 'Photography',
      visibility: 'public',
    });
    assert.ok(privateCrewRes.ok && publicCrewRes.ok);
    assert.equal(privateCrewRes.data.visibility, 'private', 'Crew visibility defaults to private');
    const privCrewId = String(privateCrewRes.data.id);
    const pubCrewId = String(publicCrewRes.data.id);

    // Invite Liam and Noah to the Private Crew and accept
    assert.equal(
      frensDb.inviteOrJoinCrew(mayaId, privCrewId, {
        action: 'invite',
        targetUsernameOrId: liamId,
      }).ok,
      true,
    );
    assert.equal(
      frensDb.inviteOrJoinCrew(mayaId, privCrewId, {
        action: 'invite',
        targetUsernameOrId: noahId,
      }).ok,
      true,
    );
    assert.equal(frensDb.respondCrewMembership(liamId, privCrewId, liamId, 'accept').ok, true);
    assert.equal(frensDb.respondCrewMembership(noahId, privCrewId, noahId, 'accept').ok, true);

    // 2. SideQuest Creation & Strict Parent Crew Lead Exclusion
    // Liam (a regular member) creates a SideQuest inside Maya's Crew WITHOUT Maya's approval
    const sqRes = frensDb.createSideQuest(liamId, {
      parentCrewId: privCrewId,
      name: 'Reunion Planning — SideQuest',
      purpose: 'Surprise rooftop planning circle',
    });
    assert.ok(sqRes.ok, 'Any active Crew member can create a SideQuest without Crew Lead approval');
    const sqId = String(sqRes.data.id);

    // Liam invites Noah (and NOT Maya, the Parent Crew Lead)
    assert.equal(frensDb.inviteToSideQuest(liamId, sqId, noahId).ok, true);
    assert.equal(frensDb.respondSideQuestInvite(noahId, sqId, 'accept').ok, true);

    // CRITICAL SECURITY CHECK: Maya (Parent Crew Lead!) must NOT see or access the SideQuest
    const mayaSideQuests = frensDb.listSideQuestsForUser(mayaId, privCrewId);
    assert.equal(
      mayaSideQuests.length,
      0,
      'Parent Crew Lead cannot discover uninvited SideQuests branching from their Crew',
    );
    const mayaSqAccess = frensDb.getSideQuestDetails(mayaId, sqId);
    assert.equal(mayaSqAccess.ok, false);
    if (!mayaSqAccess.ok) {
      assert.equal(mayaSqAccess.code, 'SIDEQUEST_PRIVATE_BOUNDARY');
    }

    // 3. Profile Vibes Field-Level Privacy & Zero Private Crew / SideQuest Leakage
    frensDb.updateProfileVibes(mayaId, {
      vibePreset: 'Locked In',
      interests: ['Photography', 'Technology', 'Music'],
      favoriteMusic: 'Boards of Canada — Music Has the Right to Children',
      hobbies: '35mm Film & Modular Synths',
      favoriteGames: 'Outer Wilds',
      profileEmoji: '⚡',
      fieldPrivacy: {
        bio: 'friends',
        interests: 'public',
        music: 'friends',
        crews: 'public',
      },
    });
    const ariaViewsMaya = frensDb.getProfileVibesForViewer(ariaId, 'maya.p2');
    assert.ok(ariaViewsMaya);
    assert.equal(
      ariaViewsMaya.favoriteMusic,
      '',
      'Non-friend cannot view friends-only favoriteMusic field',
    );
    const visibleCrewIds = (ariaViewsMaya.publicCrews as Array<{ id: string }>).map((c) => c.id);
    assert.equal(
      visibleCrewIds.includes(pubCrewId),
      true,
      'Public Crew is visible when authorized',
    );
    assert.equal(
      visibleCrewIds.includes(privCrewId),
      false,
      'Private Crew membership is NEVER exposed on Profile Vibes',
    );

    // 4. OP-Controlled Sharing Across Group Boundaries (SideQuest -> Parent Crew)
    const sqPostRes = frensDb.createScopedPost(liamId, {
      body: 'Booked the analog photo booth for the Class of 98 rooftop reunion!',
      scopeType: 'sidequest',
      scopeId: sqId,
      visibility: 'sidequest',
      topicSlug: 'Photography',
    });
    assert.ok(sqPostRes.ok);
    const sqPostId = String(sqPostRes.data.id);

    // Maya (Parent Crew Lead) cannot view the SideQuest post
    assert.equal(frensDb.canUserViewScopedPost(mayaId, sqPostId), false);

    // Noah requests to share Liam's post from the SideQuest to the Parent Crew
    const shareReq = frensDb.requestPostShare(noahId, {
      postId: sqPostId,
      destinationType: 'crew',
      destinationId: privCrewId,
      note: 'Share photo booth update with the whole Class of 98 Crew',
    });
    assert.ok(shareReq.ok);
    assert.equal(shareReq.data.status, 'pending_op_approval');

    // Pending share request does NOT expose the content to Maya
    assert.equal(
      frensDb.canUserViewScopedPost(mayaId, sqPostId),
      false,
      'Pending sharing request must not expose content before OP approval',
    );

    // Maya (Parent Crew Lead) attempts to approve the share request -> rejected! Only OP (Liam) can approve
    const illegalLeadApprove = frensDb.respondSharingRequest(
      mayaId,
      shareReq.data.requestId,
      'approve',
    );
    assert.equal(illegalLeadApprove.ok, false);
    if (!illegalLeadApprove.ok) {
      assert.equal(
        illegalLeadApprove.code,
        'OP_AUTHORITY_ONLY',
        'Crew Leads cannot override OP content-sharing permissions',
      );
    }

    // Liam (the OP) approves the share request -> creates destination-specific SharingGrant
    const opApprove = frensDb.respondSharingRequest(liamId, shareReq.data.requestId, 'approve');
    assert.ok(opApprove.ok);
    assert.ok(opApprove.data.grantId);

    // Now Maya (in the Parent Crew) can view the authorized reference, while Aria (outsider) still cannot!
    assert.equal(frensDb.canUserViewScopedPost(mayaId, sqPostId), true);
    assert.equal(frensDb.canUserViewScopedPost(ariaId, sqPostId), false);
    const crewFeedWithRef = frensDb.listDestinationPostsAndReferences(mayaId, 'crew', privCrewId);
    assert.equal(
      crewFeedWithRef.some((p) => p.id === sqPostId && p.isSharedReference === true),
      true,
      'Approved SharingGrant renders as a traceable shared reference in the target Crew',
    );

    // Liam (the OP) revokes the SharingGrant -> Maya immediately loses access!
    const revokeRes = frensDb.revokeSharingGrant(liamId, String(opApprove.data.grantId));
    assert.equal(revokeRes.ok, true);
    assert.equal(
      frensDb.canUserViewScopedPost(mayaId, sqPostId),
      false,
      'OP revocation immediately invalidates access in the destination Crew',
    );

    // Declined sharing request keeps content inaccessible
    const shareReq2 = frensDb.requestPostShare(noahId, {
      postId: sqPostId,
      destinationType: 'crew',
      destinationId: privCrewId,
    });
    assert.ok(shareReq2.ok);
    const opDecline = frensDb.respondSharingRequest(liamId, shareReq2.data.requestId, 'decline');
    assert.ok(opDecline.ok && opDecline.data.status === 'declined');
    assert.equal(frensDb.canUserViewScopedPost(mayaId, sqPostId), false);

    // 5. The Loop Intelligent Discovery Feed & Controls
    frensDb.createScopedPost(mayaId, {
      body: 'Exploring Tokyo neon street photography on 35mm Cinestill 800T',
      scopeType: 'loop',
      visibility: 'public',
      topicSlug: 'Photography',
    });
    frensDb.createScopedPost(mayaId, {
      body: 'Late night Valorant ranked queue warmup',
      scopeType: 'loop',
      visibility: 'public',
      topicSlug: 'Gaming',
    });
    frensDb.setLoopTopicPreference(ariaId, 'Gaming', 'muted');
    const ariaLoop = frensDb.getLoopFeed(ariaId, 'for_your_vibe');
    assert.equal(
      ariaLoop.some((p) => String(p.topic_slug).toLowerCase() === 'gaming'),
      false,
      'Muted topic is excluded from The Loop',
    );
    assert.equal(
      ariaLoop.some((p) => p.id === sqPostId),
      false,
      'Private SideQuest post never leaks into The Loop',
    );
    assert.ok(
      ariaLoop[0]?.whySeeingThis,
      'Every Loop post includes a Why Am I Seeing This explanation',
    );

    // 6. Sparks & External Participant Boundary Containment
    const crewPostRes = frensDb.createScopedPost(mayaId, {
      body: 'Should we host an analog darkroom workshop this Saturday?',
      scopeType: 'crew',
      scopeId: privCrewId,
      visibility: 'crew',
      topicSlug: 'Photography',
    });
    assert.ok(crewPostRes.ok);
    const sparkRes = frensDb.createSpark(liamId, {
      originPostId: String(crewPostRes.data.id),
      crewId: privCrewId,
      title: 'Saturday Darkroom Workshop Spark',
      prompt: 'Planning gear, chemicals, and paper for the darkroom session',
      activityType: 'hangout',
      visibility: 'request_to_join',
      pollOptions: ['Saturday 2PM', 'Sunday 4PM'],
    });
    assert.ok(sparkRes.ok);
    const sparkId = String(sparkRes.data.id);

    // External user (Aria) requests to join the request_to_join Spark
    const joinSparkReq = frensDb.requestToJoinSpark(ariaId, sparkId);
    assert.ok(joinSparkReq.ok && joinSparkReq.data.status === 'pending_op');
    assert.equal(frensDb.canAccessSpark(ariaId, sparkId), false);

    // Because the Spark is based on Maya's post (OP) and hosted by Liam, both approve
    const hostApprove = frensDb.respondSparkJoinRequest(liamId, sparkId, ariaId, 'approve');
    assert.ok(hostApprove.ok && hostApprove.data.status === 'pending_remaining_approval');
    const opSparkApprove = frensDb.respondSparkJoinRequest(mayaId, sparkId, ariaId, 'approve');
    assert.ok(opSparkApprove.ok && opSparkApprove.data.status === 'active');

    // Aria can now participate in the Spark discussion ONLY — still ZERO access to the originating Private Crew!
    assert.equal(frensDb.canAccessSpark(ariaId, sparkId), true);
    assert.equal(
      frensDb.postSparkMessage(
        ariaId,
        sparkId,
        'Excited to bring Ilford HP5 rolls!',
        'Saturday 2PM',
      ).ok,
      true,
    );
    const ariaCrewProbe = frensDb.getCrewDetails(ariaId, privCrewId);
    assert.equal(
      ariaCrewProbe.ok,
      false,
      'External Spark participant must NOT gain access to the originating private Crew',
    );

    // 7. Focused Threads & Explicit Graduation to SideQuest (No Auto-Migration of Prior Messages)
    const threadRes = frensDb.createDiscussionThread(mayaId, {
      scopeType: 'crew',
      scopeId: privCrewId,
      title: 'Film scanner recommendations',
      initialMessage: 'Looking for a dedicated 35mm Plustek or Nikon Coolscan.',
    });
    assert.ok(threadRes.ok);
    const gradRes = frensDb.graduateThreadToSideQuest(
      mayaId,
      String(threadRes.data.id),
      'Scanner Collective SideQuest',
      [liamId],
    );
    assert.ok(gradRes.ok);
    const graduatedSq = frensDb.getSideQuestDetails(mayaId, String(gradRes.data.id));
    assert.ok(graduatedSq.ok);
    assert.equal(
      (graduatedSq.data.posts as unknown[]).length,
      0,
      'Graduating a Thread to a SideQuest must not automatically copy previous thread messages',
    );

    // 8. Vibe Check Contextual Gen Z Language Assistant
    const terms = frensDb.listVibeCheckTerms(mayaId);
    assert.equal(terms.length >= 14, true, 'All 14 required Gen Z slang expressions are seeded');
    const detected = frensDb.detectVibeCheckInText(
      'No cap that analog synth patch ate, bet we run it back!',
    );
    const detectedNames = detected.map((d) => d.term);
    assert.equal(detectedNames.includes('No Cap'), true);
    assert.equal(detectedNames.includes('Ate'), true);
    assert.equal(detectedNames.includes('Bet'), true);
  });
});
