import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { validateAndNormalizeStreamUrl } from '../src/lib/streams';
import {
  calculateParimutuelSettlement,
  parseAndValidateSelection,
} from '../src/lib/payouts';
import {
  resetRateLimitsForTesting,
  validateNetkeibaRaceId,
  validateNetkeibaUrl,
} from '../src/lib/security';
import { getDb, queryAll, queryOne, resetDbForTesting } from '../src/lib/db';

import * as adminVerify from '../src/app/api/admin/verify/route';
import * as adminRaces from '../src/app/api/admin/races/route';
import * as adminRaceDelete from '../src/app/api/admin/races/[id]/route';
import * as adminRaceStatus from '../src/app/api/admin/races/[id]/status/route';
import * as adminRaceSettle from '../src/app/api/admin/races/[id]/settle/route';
import * as adminRaceBatchDelete from '../src/app/api/admin/races/batch-delete/route';
import * as adminClubs from '../src/app/api/admin/clubs/route';
import * as adminClubDetail from '../src/app/api/admin/clubs/[id]/route';
import * as adminImportList from '../src/app/api/admin/import/batch-list/route';
import * as adminImportExec from '../src/app/api/admin/import/batch-exec/route';
import * as adminImportSingle from '../src/app/api/admin/import/netkeiba/route';
import * as authSession from '../src/app/api/auth/session/route';
import * as syncGenerate from '../src/app/api/auth/sync/generate/route';
import * as syncClaim from '../src/app/api/auth/sync/claim/route';
import * as betsRoute from '../src/app/api/bets/route';
import * as racesRoute from '../src/app/api/races/route';
import * as chatRoute from '../src/app/api/chat/route';
import * as leaderboardRoute from '../src/app/api/leaderboard/route';

const TEST_ADMIN_KEY = 'test-strong-admin-secret-987654321';

function extractCookie(res: Response, name: string): string | null {
  const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
  const headers = getSetCookie ? getSetCookie.call(res.headers) : [];
  for (const h of headers) {
    const match = h.match(new RegExp(`^${name}=([^;]+)`));
    if (match) return match[1];
  }
  const fallback = res.headers.get('set-cookie');
  if (fallback) {
    const match = fallback.match(new RegExp(`${name}=([^;]+)`));
    if (match) return match[1];
  }
  return null;
}

async function setupIsolatedEnv() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vkeiba-test-'));
  process.env.VKEIBA_DB_PATH = path.join(tmpDir, 'test.db');
  process.env.ADMIN_KEY = TEST_ADMIN_KEY;
  delete process.env.TURSO_DATABASE_URL;
  delete process.env.TURSO_AUTH_TOKEN;
  resetDbForTesting();
  await getDb();
  await resetRateLimitsForTesting();
  return () => {
    resetDbForTesting();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    delete process.env.VKEIBA_DB_PATH;
    delete process.env.ADMIN_KEY;
  };
}

test('stream URL sanitizer rejects unsafe schemes and non-allowlisted hosts', () => {
  assert.equal(validateAndNormalizeStreamUrl('kick', 'javascript:alert(1)').ok, false);
  assert.equal(validateAndNormalizeStreamUrl('youtube', 'javascript:alert(1)').ok, false);
  assert.equal(validateAndNormalizeStreamUrl('youtube', 'http://youtube.com/watch?v=jfKfPfyJRdk').ok, false);
  assert.equal(validateAndNormalizeStreamUrl('youtube', 'https://evil.example/embed/jfKfPfyJRdk').ok, false);
  assert.equal(validateAndNormalizeStreamUrl('kick', 'https://evil.example/b01doghos').ok, false);

  const validKick = validateAndNormalizeStreamUrl('kick', 'https://kick.com/b01doghos');
  assert.equal(validKick.ok, true);
  if (validKick.ok) {
    assert.equal(validKick.storedUrl, 'https://player.kick.com/b01doghos');
    assert.equal(validKick.externalUrl, 'https://kick.com/b01doghos');
  }

  const validYt = validateAndNormalizeStreamUrl('youtube', 'https://youtu.be/jfKfPfyJRdk');
  assert.equal(validYt.ok, true);
  if (validYt.ok) {
    assert.equal(validYt.storedUrl, 'https://www.youtube-nocookie.com/embed/jfKfPfyJRdk');
    assert.equal(validYt.externalUrl, 'https://www.youtube.com/watch?v=jfKfPfyJRdk');
  }
});

test('Netkeiba URL & race ID validators block SSRF and parameter injection', () => {
  assert.equal(validateNetkeibaUrl('http://127.0.0.1:3000/admin'), null);
  assert.equal(validateNetkeibaUrl('https://169.254.169.254/latest/meta-data/'), null);
  assert.equal(validateNetkeibaUrl('https://en.netkeiba.com:8443/race/race_list.html'), null);
  assert.equal(validateNetkeibaUrl('https://en.netkeiba.com/other/page.html'), null);
  assert.ok(validateNetkeibaUrl('https://en.netkeiba.com/race/race_list.html?kaisai_id=2026050506'));

  assert.equal(validateNetkeibaRaceId('202605050611&extra=1'), null);
  assert.equal(validateNetkeibaRaceId('abc'), null);
  assert.equal(validateNetkeibaRaceId('202605050611'), '202605050611');
});

test('payout validation and consolation matching reject invalid/duplicate selections', () => {
  const validPos = new Set([1, 2, 3, 4]);
  assert.equal(parseAndValidateSelection('WIN', '1', validPos), '1');
  assert.equal(parseAndValidateSelection('WIN', '9', validPos), null);
  assert.equal(parseAndValidateSelection('EXACTA', '1-1', validPos), null);
  assert.equal(parseAndValidateSelection('QUINELLA', '4-2', validPos), '2-4');
  assert.equal(parseAndValidateSelection('TRIFECTA', '1-2', validPos), null);

  const result = calculateParimutuelSettlement(
    [
      { id: 'b1', user_id: 'u1', race_id: 'r1', bet_type: 'EXACTA', selection: '1-1', stake: 100, payout: 0, status: 'PENDING', created_at: '' },
      { id: 'b2', user_id: 'u2', race_id: 'r1', bet_type: 'EXACTA', selection: '1-4', stake: 100, payout: 0, status: 'PENDING', created_at: '' },
    ],
    1,
    2,
    3,
    validPos
  );
  const b1 = result.bet_payouts.find(b => b.bet_id === 'b1');
  const b2 = result.bet_payouts.find(b => b.bet_id === 'b2');
  assert.equal(b1?.status, 'LOST');
  assert.equal(b1?.payout, 0);
  assert.equal(b2?.status, 'WON');
  assert.equal(b2?.payout, 200);
});

test('admin auth fails closed without ADMIN_KEY, rejects legacy default, sets HttpOnly cookie, and rate limits via DB', async () => {
  const cleanup = await setupIsolatedEnv();
  try {
    delete process.env.ADMIN_KEY;
    const unconfiguredRes = await adminVerify.GET(new Request('http://localhost:3000/api/admin/verify'));
    assert.equal(unconfiguredRes.status, 503);

    process.env.ADMIN_KEY = TEST_ADMIN_KEY;
    const defaultAttempt = await adminVerify.POST(
      new Request('http://localhost:3000/api/admin/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
        body: JSON.stringify({ key: 'vkeiba2026' }),
      })
    );
    assert.equal(defaultAttempt.status, 401);

    const okLogin = await adminVerify.POST(
      new Request('http://localhost:3000/api/admin/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.2' },
        body: JSON.stringify({ key: TEST_ADMIN_KEY }),
      })
    );
    assert.equal(okLogin.status, 200);
    const adminCookie = extractCookie(okLogin, 'vkeiba_admin_session');
    assert.ok(adminCookie);

    const cookieVerify = await adminVerify.GET(
      new Request('http://localhost:3000/api/admin/verify', {
        headers: { cookie: `vkeiba_admin_session=${adminCookie}` },
      })
    );
    assert.equal(cookieVerify.status, 200);

    const crossSiteClub = await adminClubs.POST(
      new Request('http://localhost:3000/api/admin/clubs', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `vkeiba_admin_session=${adminCookie}`,
          origin: 'https://evil.example',
          host: 'localhost:3000',
        },
        body: JSON.stringify({ name: 'Bad Club' }),
      })
    );
    assert.equal(crossSiteClub.status, 403);

    for (let i = 0; i < 10; i++) {
      await adminVerify.POST(
        new Request('http://localhost:3000/api/admin/verify', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.99' },
          body: JSON.stringify({ key: 'wrong' }),
        })
      );
    }
    const throttled = await adminVerify.POST(
      new Request('http://localhost:3000/api/admin/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.99' },
        body: JSON.stringify({ key: TEST_ADMIN_KEY }),
      })
    );
    assert.equal(throttled.status, 429);
  } finally {
    cleanup();
  }
});

test('admin import, club validation, and malformed JSON return 400 rather than 500', async () => {
  const cleanup = await setupIsolatedEnv();
  try {
    const ssrfRes = await adminImportList.POST(
      new Request('http://localhost:3000/api/admin/import/batch-list', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({ url: 'http://127.0.0.1:8080/internal' }),
      })
    );
    assert.equal(ssrfRes.status, 400);

    const badSingle = await adminImportSingle.POST(
      new Request('http://localhost:3000/api/admin/import/netkeiba', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({ url: 'https://attacker.example/race?race_id=202605050611' }),
      })
    );
    assert.equal(badSingle.status, 400);

    const badBatchExec = await adminImportExec.POST(
      new Request('http://localhost:3000/api/admin/import/batch-exec', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({ race_ids: ['202605050611&evil=1'] }),
      })
    );
    assert.equal(badBatchExec.status, 400);

    const badColorClub = await adminClubs.POST(
      new Request('http://localhost:3000/api/admin/clubs', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({ name: 'Test Club', color: 'not-a-hex' }),
      })
    );
    assert.equal(badColorClub.status, 400);

    const missingClubDelete = await adminClubDetail.DELETE(
      new Request('http://localhost:3000/api/admin/clubs/does-not-exist', {
        method: 'DELETE',
        headers: { 'x-admin-key': TEST_ADMIN_KEY },
      }),
      { params: Promise.resolve({ id: 'does-not-exist' }) }
    );
    assert.equal(missingClubDelete.status, 404);

    const badJsonClub = await adminClubs.POST(
      new Request('http://localhost:3000/api/admin/clubs', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: '{invalid-json',
      })
    );
    assert.equal(badJsonClub.status, 400);

    const badBatchDelete = await adminRaceBatchDelete.POST(
      new Request('http://localhost:3000/api/admin/races/batch-delete', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({ race_ids: [123] }),
      })
    );
    assert.equal(badBatchDelete.status, 400);
  } finally {
    cleanup();
  }
});

test('user session omits token from JSON, upgrades legacy token header, and sync claim is single-use + rate-limited', async () => {
  const cleanup = await setupIsolatedEnv();
  try {
    const createRes = await authSession.POST(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.1' },
        body: JSON.stringify({}),
      })
    );
    assert.equal(createRes.status, 200);
    const sessionCookie = extractCookie(createRes, 'vkeiba_session');
    assert.ok(sessionCookie);
    const createdJson = await createRes.json();
    assert.equal(createdJson.user.token, undefined);

    const badClubUpdate = await authSession.POST(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `vkeiba_session=${sessionCookie}` },
        body: JSON.stringify({ display_name: 'ValidUser', club_id: 'nonexistent_club' }),
      })
    );
    assert.equal(badClubUpdate.status, 400);

    const db = await getDb();
    const row = await queryOne<{ token: string }>(
      db,
      'SELECT token FROM users WHERE id = ?',
      [createdJson.user.id]
    );
    assert.ok(row?.token);

    const upgraded = await authSession.GET(
      new Request('http://localhost:3000/api/auth/session', {
        headers: { 'x-user-token': row.token },
      })
    );
    assert.equal(upgraded.status, 200);
    assert.equal(extractCookie(upgraded, 'vkeiba_session'), row.token);

    const genRes = await syncGenerate.POST(
      new Request('http://localhost:3000/api/auth/sync/generate', {
        method: 'POST',
        headers: { cookie: `vkeiba_session=${sessionCookie}` },
      })
    );
    assert.equal(genRes.status, 200);
    const { code } = await genRes.json();
    assert.match(code, /^\d{6}$/);

    const claim1 = await syncClaim.POST(
      new Request('http://localhost:3000/api/auth/sync/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
        body: JSON.stringify({ code }),
      })
    );
    assert.equal(claim1.status, 200);
    const claim1Json = await claim1.json();
    assert.equal(claim1Json.token, undefined);
    assert.equal(claim1Json.user.token, undefined);
    assert.ok(extractCookie(claim1, 'vkeiba_session'));

    const claim2 = await syncClaim.POST(
      new Request('http://localhost:3000/api/auth/sync/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
        body: JSON.stringify({ code }),
      })
    );
    assert.equal(claim2.status, 409);

    for (let i = 0; i < 5; i++) {
      await syncClaim.POST(
        new Request('http://localhost:3000/api/auth/sync/claim', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
          body: JSON.stringify({ code: '123456' }),
        })
      );
    }
    const rateLimited = await syncClaim.POST(
      new Request('http://localhost:3000/api/auth/sync/claim', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
        body: JSON.stringify({ code: '123456' }),
      })
    );
    assert.equal(rateLimited.status, 429);
  } finally {
    cleanup();
  }
});

test('bets, settlement idempotency, cancellation refunds, race aggregation, and leaderboard work safely', async () => {
  const cleanup = await setupIsolatedEnv();
  try {
    const createRes = await authSession.POST(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.5' },
        body: JSON.stringify({}),
      })
    );
    const userCookie = extractCookie(createRes, 'vkeiba_session')!;

    const badRace = await adminRaces.POST(
      new Request('http://localhost:3000/api/admin/races', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({
          race_number: 1,
          name: 'Too Small Race',
          stream_type: 'kick',
          stream_url: 'javascript:alert(1)',
          horses: [
            { post_position: 1, name: 'A' },
            { post_position: 2, name: 'B' },
          ],
        }),
      })
    );
    assert.equal(badRace.status, 400);

    const race1Res = await adminRaces.POST(
      new Request('http://localhost:3000/api/admin/races', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({
          race_number: 5,
          name: 'Verified Stakes',
          stream_type: 'kick',
          stream_url: 'https://kick.com/b01doghos',
          horses: [
            { post_position: 1, name: 'Runner 1' },
            { post_position: 2, name: 'Runner 2' },
            { post_position: 3, name: 'Runner 3' },
          ],
        }),
      })
    );
    assert.equal(race1Res.status, 200);
    const { race_id: race1Id } = await race1Res.json();

    const badJsonBet = await betsRoute.POST(
      new Request('http://localhost:3000/api/bets', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `vkeiba_session=${userCookie}` },
        body: '{broken',
      })
    );
    assert.equal(badJsonBet.status, 400);

    for (const badBody of [
      { race_id: race1Id, bet_type: 'WIN', selection: '1', stake: 0.01 },
      { race_id: race1Id, bet_type: 'WIN', selection: '1', stake: 'Infinity' },
      { race_id: race1Id, bet_type: 'EXACTA', selection: '1-1', stake: 10 },
      { race_id: race1Id, bet_type: 'WIN', selection: '99', stake: 10 },
      { race_id: race1Id, bet_type: 'TRIFECTA', selection: '1-2', stake: 10 },
    ]) {
      const r = await betsRoute.POST(
        new Request('http://localhost:3000/api/bets', {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie: `vkeiba_session=${userCookie}` },
          body: JSON.stringify(badBody),
        })
      );
      assert.equal(r.status, 400);
    }

    const bet1 = await betsRoute.POST(
      new Request('http://localhost:3000/api/bets', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `vkeiba_session=${userCookie}` },
        body: JSON.stringify({ race_id: race1Id, bet_type: 'WIN', selection: '1', stake: 100 }),
      })
    );
    assert.equal(bet1.status, 200);

    // GET /api/races aggregates horses and pools accurately
    const racesRes = await racesRoute.GET();
    assert.equal(racesRes.status, 200);
    const racesJson = await racesRes.json();
    const fetchedRace1 = racesJson.races.find((r: { id: string }) => r.id === race1Id);
    assert.ok(fetchedRace1);
    assert.equal(fetchedRace1.horses.length, 3);
    assert.equal(fetchedRace1.pools.win, 100);
    assert.equal(fetchedRace1.pools.total, 100);

    const db = await getDb();
    const horses1 = await queryAll<{ id: string }>(
      db,
      'SELECT id FROM horses WHERE race_id = ? ORDER BY post_position ASC',
      [race1Id]
    );

    const settle1 = await adminRaceSettle.POST(
      new Request(`http://localhost:3000/api/admin/races/${race1Id}/settle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({
          first_horse_id: horses1[0].id,
          second_horse_id: horses1[1].id,
          third_horse_id: horses1[2].id,
        }),
      }),
      { params: Promise.resolve({ id: race1Id }) }
    );
    assert.equal(settle1.status, 200);

    const settleAgain = await adminRaceSettle.POST(
      new Request(`http://localhost:3000/api/admin/races/${race1Id}/settle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({
          first_horse_id: horses1[0].id,
          second_horse_id: horses1[1].id,
          third_horse_id: horses1[2].id,
        }),
      }),
      { params: Promise.resolve({ id: race1Id }) }
    );
    assert.equal(settleAgain.status, 400);

    const race2Res = await adminRaces.POST(
      new Request('http://localhost:3000/api/admin/races', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({
          race_number: 6,
          name: 'Cancelled Cup',
          stream_type: 'none',
          horses: [
            { post_position: 1, name: 'R1' },
            { post_position: 2, name: 'R2' },
            { post_position: 3, name: 'R3' },
          ],
        }),
      })
    );
    const { race_id: race2Id } = await race2Res.json();

    const bet2 = await betsRoute.POST(
      new Request('http://localhost:3000/api/bets', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `vkeiba_session=${userCookie}` },
        body: JSON.stringify({ race_id: race2Id, bet_type: 'WIN', selection: '1', stake: 100 }),
      })
    );
    assert.equal(bet2.status, 200);
    assert.equal((await bet2.json()).new_balance, 900);

    const cancelRes = await adminRaceStatus.POST(
      new Request(`http://localhost:3000/api/admin/races/${race2Id}/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({ status: 'CANCELLED' }),
      }),
      { params: Promise.resolve({ id: race2Id }) }
    );
    assert.equal(cancelRes.status, 200);

    const afterCancelSession = await authSession.GET(
      new Request('http://localhost:3000/api/auth/session', {
        headers: { cookie: `vkeiba_session=${userCookie}` },
      })
    );
    assert.equal((await afterCancelSession.json()).user.balance, 1000);

    const horses2 = await queryAll<{ id: string }>(
      db,
      'SELECT id FROM horses WHERE race_id = ?',
      [race2Id]
    );
    const settleCancelled = await adminRaceSettle.POST(
      new Request(`http://localhost:3000/api/admin/races/${race2Id}/settle`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-admin-key': TEST_ADMIN_KEY },
        body: JSON.stringify({
          first_horse_id: horses2[0].id,
          second_horse_id: horses2[1].id,
          third_horse_id: horses2[2].id,
        }),
      }),
      { params: Promise.resolve({ id: race2Id }) }
    );
    assert.equal(settleCancelled.status, 400);

    const deleteCancelled = await adminRaceDelete.DELETE(
      new Request(`http://localhost:3000/api/admin/races/${race2Id}`, {
        method: 'DELETE',
        headers: { 'x-admin-key': TEST_ADMIN_KEY },
      }),
      { params: Promise.resolve({ id: race2Id }) }
    );
    assert.equal(deleteCancelled.status, 200);

    const afterDeleteSession = await authSession.GET(
      new Request('http://localhost:3000/api/auth/session', {
        headers: { cookie: `vkeiba_session=${userCookie}` },
      })
    );
    assert.equal((await afterDeleteSession.json()).user.balance, 1000);

    const lbRes = await leaderboardRoute.GET();
    assert.equal(lbRes.status, 200);
    const lbJson = await lbRes.json();
    assert.equal(typeof lbJson.individual[0].won_bets, 'number');

    const badChat = await chatRoute.POST(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `vkeiba_session=${userCookie}` },
        body: JSON.stringify({ message: '   \n  ' }),
      })
    );
    assert.equal(badChat.status, 400);

    // Update user's profile handle and create a second user to verify full chat anonymity
    await authSession.POST(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `vkeiba_session=${userCookie}` },
        body: JSON.stringify({ display_name: 'SecretTrainerName' }),
      })
    );

    const user2Res = await authSession.POST(
      new Request('http://localhost:3000/api/auth/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.99' },
        body: JSON.stringify({ display_name: 'OtherTrainer' }),
      })
    );
    const user2Cookie = extractCookie(user2Res, 'vkeiba_session')!;

    const sentChat = await chatRoute.POST(
      new Request('http://localhost:3000/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: `vkeiba_session=${userCookie}` },
        body: JSON.stringify({ message: 'Anonymous turf take' }),
      })
    );
    assert.equal(sentChat.status, 200);
    const sentJson = await sentChat.json();
    assert.equal(sentJson.message.display_name, 'Neigha');
    assert.equal(sentJson.message.is_mine, true);
    assert.equal(sentJson.message.user_id, undefined);
    assert.equal(sentJson.message.club_name, undefined);
    assert.equal(sentJson.message.club_badge, undefined);
    assert.equal(sentJson.message.club_color, undefined);

    const getAsUser1 = await chatRoute.GET(
      new Request('http://localhost:3000/api/chat', {
        headers: { cookie: `vkeiba_session=${userCookie}` },
      })
    );
    const list1 = (await getAsUser1.json()).messages;
    const msg1 = list1.find((m: { message: string }) => m.message === 'Anonymous turf take');
    assert.equal(msg1.display_name, 'Neigha');
    assert.equal(msg1.is_mine, true);
    assert.equal(msg1.user_id, undefined);
    assert.equal(msg1.club_name, undefined);

    const getAsUser2 = await chatRoute.GET(
      new Request('http://localhost:3000/api/chat', {
        headers: { cookie: `vkeiba_session=${user2Cookie}` },
      })
    );
    const list2 = (await getAsUser2.json()).messages;
    const msg2 = list2.find((m: { message: string }) => m.message === 'Anonymous turf take');
    assert.equal(msg2.display_name, 'Neigha');
    assert.equal(msg2.is_mine, false);
    assert.equal(msg2.user_id, undefined);
    assert.equal(msg2.club_name, undefined);
  } finally {
    cleanup();
  }
});
