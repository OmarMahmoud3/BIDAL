import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

// Transpile exact production TypeScript modules into temp dir for genuine regression testing
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bidal-chat-rt-test-'));

function transpileToTemp(relPath) {
  const source = fs.readFileSync(path.resolve(relPath), 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: relPath,
  });
  const dest = path.join(outDir, relPath.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, transpiled.outputText, 'utf8');
  return dest;
}

/**
 * Faithful mirror of @supabase/realtime-js RealtimeClient + RealtimeChannel:
 * - Reuses existing channel with identical `realtime:<topic>` while present in `this.channels`
 * - Throws exact error if `.on('postgres_changes', ...)` is called while joining/joined
 * - `removeChannel()` unsubscribes asynchronously (simulating WebSocket round-trip)
 *   before removing the channel from `this.channels`
 */
function createStrictRealtimeClientMock(unsubscribeDelayMs = 25) {
  const channels = [];
  let subscribeCalls = 0;
  let removeChannelCalls = 0;

  const client = {
    channels,
    getStats: () => ({
      activeChannelCount: channels.length,
      subscribeCalls,
      removeChannelCalls,
    }),
    channel(topic) {
      const realtimeTopic = `realtime:${topic}`;
      const existing = channels.find((c) => c.topic === realtimeTopic);
      if (existing) {
        return existing;
      }

      const listeners = [];
      let state = 'closed';
      let statusCb = null;

      const chan = {
        topic: realtimeTopic,
        getState: () => state,
        getListeners: () => listeners,
        on(type, filter, cb) {
          if (
            (state === 'joining' || state === 'joined') &&
            (type === 'postgres_changes' || type === 'presence')
          ) {
            throw new Error(
              `cannot add \`${type}\` callbacks for ${realtimeTopic} after \`subscribe()\`.`
            );
          }
          listeners.push({ type, filter, cb });
          return chan;
        },
        subscribe(cb) {
          subscribeCalls += 1;
          state = 'joining';
          statusCb = cb ?? null;
          return chan;
        },
        emitStatus(nextStatus) {
          if (nextStatus === 'SUBSCRIBED') state = 'joined';
          if (nextStatus === 'CLOSED') state = 'closed';
          statusCb?.(nextStatus);
        },
        emitPostgresEvent(event, payload) {
          for (const l of listeners) {
            if (l.type === 'postgres_changes' && l.filter.event === event) {
              l.cb(payload);
            }
          }
        },
        async unsubscribe() {
          await new Promise((r) => setTimeout(r, unsubscribeDelayMs));
          state = 'closed';
          statusCb?.('CLOSED');
          return 'ok';
        },
        teardown() {
          const idx = channels.indexOf(chan);
          if (idx >= 0) channels.splice(idx, 1);
        },
      };

      channels.push(chan);
      return chan;
    },
    async removeChannel(chan) {
      removeChannelCalls += 1;
      const status = await chan.unsubscribe();
      if (status === 'ok') {
        chan.teardown();
      }
      return status;
    },
  };

  return client;
}

try {
  transpileToTemp('src/features/chat/constants.ts');
  const helpersJs = transpileToTemp('src/features/chat/utils/chatHelpers.ts');
  const subJs = transpileToTemp(
    'src/features/chat/utils/chatRealtimeSubscription.ts'
  );

  const helpersMod = await import(pathToFileURL(helpersJs).href);
  const subMod = await import(pathToFileURL(subJs).href);

  const { sortAndDedupeMessages } = helpersMod.default ?? helpersMod;
  const { createChatRealtimeSubscription } = subMod.default ?? subMod;

  const CONV_A = '11111111-1111-4111-8111-111111111111';
  const CONV_B = '22222222-2222-4222-8222-222222222222';
  const USER_ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const USER_OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

  let passed = 0;
  const test = async (name, fn) => {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  };

  // Scenario 1: Open conversation for the first time
  await test('1. First-time open registers INSERT & UPDATE before subscribe and marks connected', async () => {
    const client = createStrictRealtimeClientMock();
    const states = [];
    const sub = createChatRealtimeSubscription({
      client,
      conversationId: CONV_A,
      userId: USER_ME,
      onMessageInsert: () => {},
      onMessageReadUpdate: () => {},
      onConnectionStateChange: (s) => states.push(s),
    });

    assert.equal(sub.channel.getListeners().length, 2);
    assert.equal(sub.channel.getState(), 'joining');
    sub.channel.emitStatus('SUBSCRIBED');
    assert.deepEqual(states, ['connected']);

    await sub.cleanup();
    assert.equal(client.getStats().activeChannelCount, 0);
  });

  // Scenario 2: Receive incoming message without reopening
  await test('2. Receives incoming realtime INSERT message without reopening', async () => {
    const client = createStrictRealtimeClientMock();
    const received = [];
    const sub = createChatRealtimeSubscription({
      client,
      conversationId: CONV_A,
      userId: USER_ME,
      onMessageInsert: (m) => received.push(m),
      onMessageReadUpdate: () => {},
      onConnectionStateChange: () => {},
    });

    sub.channel.emitStatus('SUBSCRIBED');
    sub.channel.emitPostgresEvent('INSERT', {
      new: {
        id: 'm-1',
        conversation_id: CONV_A,
        sender_id: USER_OTHER,
        body: 'السلام عليكم، الكتاب متاح؟',
        read_at: null,
        created_at: '2026-12-25T10:00:00Z',
      },
    });

    assert.equal(received.length, 1);
    assert.equal(received[0].isMine, false);
    assert.equal(received[0].body, 'السلام عليكم، الكتاب متاح؟');
    await sub.cleanup();
  });

  // Scenario 3: Send message from current user & dedupe realtime echo
  await test('3. Handles current user message echo and deduplicates without duplicates', async () => {
    const client = createStrictRealtimeClientMock();
    let list = [
      {
        id: 'm-2',
        conversationId: CONV_A,
        senderId: USER_ME,
        body: 'نعم متاح اليوم',
        readAt: null,
        createdAt: '2026-12-25T10:01:00Z',
        isMine: true,
        deliveryStatus: 'sent',
      },
    ];

    const sub = createChatRealtimeSubscription({
      client,
      conversationId: CONV_A,
      userId: USER_ME,
      onMessageInsert: (m) => {
        list = sortAndDedupeMessages([...list, m]);
      },
      onMessageReadUpdate: () => {},
      onConnectionStateChange: () => {},
    });

    sub.channel.emitPostgresEvent('INSERT', {
      new: {
        id: 'm-2',
        conversation_id: CONV_A,
        sender_id: USER_ME,
        body: 'نعم متاح اليوم',
        read_at: null,
        created_at: '2026-12-25T10:01:00Z',
      },
    });

    assert.equal(list.length, 1);
    assert.equal(list[0].isMine, true);
    await sub.cleanup();
  });

  // Scenario 4: Switch from conversation A to B while A cleanup is still pending
  await test('4. Switching conversation A -> B isolates events and prevents stale cleanup interference', async () => {
    const client = createStrictRealtimeClientMock(30);
    const states = [];
    const receivedB = [];

    const subA = createChatRealtimeSubscription({
      client,
      conversationId: CONV_A,
      userId: USER_ME,
      onMessageInsert: (m) => receivedB.push(m),
      onMessageReadUpdate: () => {},
      onConnectionStateChange: (s) => states.push(s),
    });
    subA.channel.emitStatus('SUBSCRIBED');

    // Start async cleanup of A, immediately subscribe to B
    const cleanupA = subA.cleanup();
    const subB = createChatRealtimeSubscription({
      client,
      conversationId: CONV_B,
      userId: USER_ME,
      onMessageInsert: (m) => receivedB.push(m),
      onMessageReadUpdate: () => {},
      onConnectionStateChange: (s) => states.push(s),
    });
    subB.channel.emitStatus('SUBSCRIBED');

    // Stale event arriving on A must be ignored
    subA.channel.emitPostgresEvent('INSERT', {
      new: {
        id: 'stale-a',
        conversation_id: CONV_A,
        sender_id: USER_OTHER,
        body: 'رسالة قديمة',
        read_at: null,
        created_at: '2026-12-25T10:02:00Z',
      },
    });

    await cleanupA;
    // B must still be active and connected (A's CLOSED status must NOT have overwritten states!)
    assert.equal(client.getStats().activeChannelCount, 1);
    assert.equal(receivedB.length, 0);
    assert.deepEqual(states, ['connected', 'connected']);

    await subB.cleanup();
    assert.equal(client.getStats().activeChannelCount, 0);
  });

  // Scenario 5: Leave conversation A and immediately return to A (exact root-cause repro!)
  await test('5. Leaving and immediately re-entering SAME conversation never throws after subscribe()', async () => {
    const client = createStrictRealtimeClientMock(40);

    const sub1 = createChatRealtimeSubscription({
      client,
      conversationId: CONV_A,
      userId: USER_ME,
      onMessageInsert: () => {},
      onMessageReadUpdate: () => {},
      onConnectionStateChange: () => {},
    });
    sub1.channel.emitStatus('SUBSCRIBED');

    const cleanup1 = sub1.cleanup(); // async: sub1.channel is STILL in client.channels!
    // Immediately re-enter CONV_A before cleanup1 resolves:
    const sub2 = createChatRealtimeSubscription({
      client,
      conversationId: CONV_A,
      userId: USER_ME,
      onMessageInsert: () => {},
      onMessageReadUpdate: () => {},
      onConnectionStateChange: () => {},
    });

    assert.notEqual(sub1.topic, sub2.topic);
    sub2.channel.emitStatus('SUBSCRIBED');
    await cleanup1;

    // sub2 must remain intact & joined!
    assert.equal(sub2.channel.getState(), 'joined');
    assert.equal(client.getStats().activeChannelCount, 1);
    await sub2.cleanup();
    assert.equal(client.getStats().activeChannelCount, 0);
  });

  // Scenario 6 & 7: React Strict Mode double-mount + 5x rapid remount stress test
  await test('6 & 7. React Strict Mode double-effect and rapid remounts never throw or leak', async () => {
    const client = createStrictRealtimeClientMock(20);
    const cleanups = [];

    let lastSub = null;
    for (let i = 0; i < 5; i += 1) {
      const s = createChatRealtimeSubscription({
        client,
        conversationId: CONV_A,
        userId: USER_ME,
        onMessageInsert: () => {},
        onMessageReadUpdate: () => {},
        onConnectionStateChange: () => {},
      });
      if (i < 4) {
        cleanups.push(s.cleanup());
      } else {
        lastSub = s;
      }
    }

    await Promise.all(cleanups);
    assert.equal(client.getStats().activeChannelCount, 1);
    lastSub.channel.emitStatus('SUBSCRIBED');
    assert.equal(lastSub.channel.getState(), 'joined');

    await lastSub.cleanup();
    assert.equal(client.getStats().activeChannelCount, 0);
  });

  // Scenario 8 & 9: No duplicate listeners and zero leaked channels after leave
  await test('8 & 9. No duplicate listeners after remount and zero channels after unmount', async () => {
    const client = createStrictRealtimeClientMock(10);
    let hitCount = 0;

    const s1 = createChatRealtimeSubscription({
      client,
      conversationId: CONV_A,
      userId: USER_ME,
      onMessageInsert: () => {
        hitCount += 1;
      },
      onMessageReadUpdate: () => {},
      onConnectionStateChange: () => {},
    });
    const c1 = s1.cleanup();

    const s2 = createChatRealtimeSubscription({
      client,
      conversationId: CONV_A,
      userId: USER_ME,
      onMessageInsert: () => {
        hitCount += 1;
      },
      onMessageReadUpdate: () => {},
      onConnectionStateChange: () => {},
    });
    await c1;

    s2.channel.emitPostgresEvent('INSERT', {
      new: {
        id: 'm-unique',
        conversation_id: CONV_A,
        sender_id: USER_OTHER,
        body: 'رسالة واحدة فقط',
        read_at: null,
        created_at: '2026-12-25T10:05:00Z',
      },
    });

    assert.equal(hitCount, 1);
    await s2.cleanup();
    assert.equal(client.getStats().activeChannelCount, 0);
  });

  // Scenario 10: Read receipt UPDATE & degraded connection states without infinite loops
  await test('10. Read receipt UPDATE and CHANNEL_ERROR/TIMED_OUT/CLOSED states handled cleanly', async () => {
    const client = createStrictRealtimeClientMock(10);
    const states = [];
    const readUpdates = [];

    const sub = createChatRealtimeSubscription({
      client,
      conversationId: CONV_A,
      userId: USER_ME,
      onMessageInsert: () => {},
      onMessageReadUpdate: (id, readAt) => readUpdates.push({ id, readAt }),
      onConnectionStateChange: (s) => states.push(s),
    });

    sub.channel.emitStatus('SUBSCRIBED');
    sub.channel.emitPostgresEvent('UPDATE', {
      new: { id: 'm-10', read_at: '2026-12-25T10:10:00Z' },
    });
    sub.channel.emitStatus('CHANNEL_ERROR');
    sub.channel.emitStatus('TIMED_OUT');
    sub.channel.emitStatus('SUBSCRIBED');

    assert.deepEqual(readUpdates, [
      { id: 'm-10', readAt: '2026-12-25T10:10:00Z' },
    ]);
    assert.deepEqual(states, [
      'connected',
      'reconnecting',
      'reconnecting',
      'connected',
    ]);
    // Must never manually re-call subscribe() inside status handler (no infinite loop)
    assert.equal(client.getStats().subscribeCalls, 1);

    // Intentional cleanup CLOSED must NOT emit 'reconnecting'
    await sub.cleanup();
    assert.deepEqual(states, [
      'connected',
      'reconnecting',
      'reconnecting',
      'connected',
    ]);
  });

  console.log(`\nALL_CHAT_REALTIME_REGRESSION_TESTS_PASSED (${passed}/${passed})`);
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
