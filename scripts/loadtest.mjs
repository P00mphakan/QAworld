#!/usr/bin/env node
import crypto from 'node:crypto';
import process from 'node:process';

function parseArgs(argv) {
  const args = {
    url: process.env.LOADTEST_URL || 'http://127.0.0.1:3000',
    participants: 200,
    concurrency: 64,
    pin: process.env.ADMIN_PIN || '',
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--url' && v) {
      args.url = v.replace(/\/+$/, '');
      i++;
    } else if (k === '--participants' && v) {
      args.participants = Math.max(1, Number(v) || 200);
      i++;
    } else if (k === '--concurrency' && v) {
      args.concurrency = Math.max(1, Number(v) || 64);
      i++;
    } else if (k === '--pin' && v) {
      args.pin = v;
      i++;
    }
  }
  return args;
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  const results = new Array(items.length);
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const current = idx++;
      if (current >= items.length) break;
      results[current] = await fn(items[current], current);
    }
  });
  await Promise.all(workers);
  return results;
}

async function apiJson(baseUrl, path, opts = {}) {
  const res = await fetch(`${baseUrl}${path}`, opts);
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, headers: res.headers, json, text };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const i = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[i];
}

async function main() {
  const opts = parseArgs(process.argv);
  const baseUrl = opts.url;
  const nParticipants = opts.participants;
  let adminCookie = '';

  console.log(`DEN TLIVE loadtest against ${baseUrl} (${nParticipants} participants)`);

  // 1. Health check & unauthenticated access guard check
  const health = await apiJson(baseUrl, '/api/health');
  if (health.status !== 200 || !health.json?.ok) {
    throw new Error(`Health check failed: ${health.status} ${health.text}`);
  }
  console.log(
    `Health OK: storage=${health.json.storageMode}, persistent=${health.json.persistent}`,
  );

  const unauthDecks = await apiJson(baseUrl, '/api/decks');
  if (unauthDecks.status !== 401) {
    throw new Error(`Expected 401 for unauthenticated /api/decks, got ${unauthDecks.status}`);
  }

  // 2. Sign up temporary test user & obtain dl_user session cookie
  const suffix = crypto.randomBytes(4).toString('hex');
  const signup = await apiJson(baseUrl, '/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `loadtest-${suffix}@example.com`,
      username: `loadtest_${suffix}`,
      displayName: `Loadtest ${suffix}`,
      password: 'loadtest-password-123',
    }),
  });
  if (signup.status !== 201 || !signup.json?.user) {
    throw new Error(`Auth signup failed: ${signup.status} ${signup.text}`);
  }
  const setCookie = signup.headers.get('set-cookie');
  if (setCookie) {
    adminCookie = setCookie.split(';')[0];
  }
  if (!adminCookie) {
    throw new Error('Auth signup did not return dl_user cookie');
  }

  const adminHeaders = {
    'Content-Type': 'application/json',
    Cookie: adminCookie,
  };

  // List starter deck created on signup so we can clean it up too
  const initialDecksRes = await apiJson(baseUrl, '/api/decks', { headers: adminHeaders });
  const starterDeckIds = (initialDecksRes.json?.decks || []).map((d) => d.id);

  let deckId = null;
  try {
    // 3. Create temporary deck
    const created = await apiJson(baseUrl, '/api/decks', {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ title: `Loadtest ${Date.now()}` }),
    });
    if (created.status !== 201 || !created.json?.deck) {
      throw new Error(`Create deck failed: ${created.status} ${created.text}`);
    }
    let deck = created.json.deck;
    deckId = deck.id;
    const roomCode = deck.roomCode;

    // Add Slide 1: Word Cloud (wordsPerSubmission=3, allowMultipleSubmissions=true)
    const addWc = await apiJson(baseUrl, `/api/decks/${deckId}/slides`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        version: deck.version,
        type: 'wordcloud',
        question: 'คำตอบทดสอบ Loadtest?',
      }),
    });
    deck = addWc.json.deck;
    const wcSlideId = addWc.json.slideId;
    const patchWc = await apiJson(baseUrl, `/api/decks/${deckId}/slides/${wcSlideId}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        version: deck.version,
        settings: {
          wordsPerSubmission: 3,
          allowMultipleSubmissions: true,
          maxSubmissionsPerParticipant: 10,
        },
      }),
    });
    deck = patchWc.json.deck;

    // Add Slide 2: Multiple Choice (4 options, 1 marked correct)
    const addMc = await apiJson(baseUrl, `/api/decks/${deckId}/slides`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        version: deck.version,
        type: 'multiple_choice',
        question: 'ตัวเลือกไหนถูก?',
      }),
    });
    deck = addMc.json.deck;
    const mcSlideId = addMc.json.slideId;
    const mcOptions = [
      { id: 'opt1', label: 'ตัวเลือก A', isCorrect: true },
      { id: 'opt2', label: 'ตัวเลือก B', isCorrect: false },
      { id: 'opt3', label: 'ตัวเลือก C', isCorrect: false },
      { id: 'opt4', label: 'ตัวเลือก D', isCorrect: false },
    ];
    const patchMc = await apiJson(baseUrl, `/api/decks/${deckId}/slides/${mcSlideId}`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({
        version: deck.version,
        options: mcOptions,
      }),
    });
    deck = patchMc.json.deck;

    // Start live on WC slide
    await apiJson(baseUrl, `/api/decks/${deckId}/live/start`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ slideId: wcSlideId }),
    });

    // 4. Join 200 simulated participants concurrently
    const thaiNames = ['สมชาย', 'น้องมินท์', 'ข้าวปั้น', 'ฟ้าใส', 'พี่ต้น', 'Alice', 'Bob', 'Ken'];
    const joinStart = performance.now();
    const participants = await runPool(
      Array.from({ length: nParticipants }, (_, i) => i),
      opts.concurrency,
      async (i) => {
        const name = `${thaiNames[i % thaiNames.length]} ${i + 1}`;
        const r = await apiJson(baseUrl, `/api/sessions/${roomCode}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        if (r.status !== 201 || !r.json?.token) {
          throw new Error(`Join failed (${i}): ${r.status} ${r.text}`);
        }
        return { idx: i, pid: r.json.participantId, token: r.json.token, name };
      },
    );
    const joinMs = performance.now() - joinStart;
    console.log(`Joined ${participants.length} participants in ${joinMs.toFixed(1)} ms`);

    // 5. Fire concurrent WC submissions (4 per participant = 800 WC POSTs) + state polls
    const wcTasks = [];
    const wcPerP = 4;
    const wordCorpus = [
      ['สนุกมาก', 'อบอุ่น'],
      ['ประทับใจ', 'Awesome'],
      ['ความรู้แน่น'],
      ['รุ่นพี่ใจดี', 'Creative', 'Friendly'],
    ];
    for (const p of participants) {
      for (let k = 0; k < wcPerP; k++) {
        wcTasks.push({
          p,
          words: wordCorpus[k % wordCorpus.length].map((w, wi) =>
            k === 3 && wi === 2 ? `${w}-${p.idx}` : w,
          ),
        });
      }
    }

    const latencies = [];
    let expectedWcEntries = 0;
    let wcAccepted = 0;
    let pollOk = 0;

    const wcStart = performance.now();
    await Promise.all([
      runPool(wcTasks, opts.concurrency, async (task) => {
        const t0 = performance.now();
        const r = await apiJson(baseUrl, `/api/sessions/${roomCode}/responses`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${task.p.token}`,
          },
          body: JSON.stringify({
            slideId: wcSlideId,
            clientSubmissionId: crypto.randomUUID(),
            words: task.words,
          }),
        });
        latencies.push(performance.now() - t0);
        if (r.status !== 201 && r.status !== 200) {
          throw new Error(`WC submit failed: ${r.status} ${r.text}`);
        }
        wcAccepted += 1;
        expectedWcEntries += r.json.accepted.length;
      }),
      runPool(
        Array.from({ length: 100 }, (_, i) => i),
        20,
        async () => {
          const r = await apiJson(baseUrl, `/api/sessions/${roomCode}/state`);
          if (r.status === 200 && r.json?.ok) pollOk += 1;
        },
      ),
    ]);
    const wcMs = performance.now() - wcStart;
    console.log(
      `WC storm: ${wcAccepted} submissions (${expectedWcEntries} words) + ${pollOk} state polls in ${wcMs.toFixed(1)} ms`,
    );

    // 6. Switch live slide to Multiple Choice (start quiz out of lobby) & fire 200 concurrent MC votes
    await apiJson(baseUrl, `/api/decks/${deckId}/live/state`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ activeSlideId: mcSlideId, quizAction: 'start' }),
    });

    const expectedCounts = { opt1: 0, opt2: 0, opt3: 0, opt4: 0 };
    let mcAccepted = 0;
    const mcStart = performance.now();
    await Promise.all([
      runPool(participants, opts.concurrency, async (p) => {
        const optId = mcOptions[p.idx % mcOptions.length].id;
        const t0 = performance.now();
        const r = await apiJson(baseUrl, `/api/sessions/${roomCode}/responses`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${p.token}`,
          },
          body: JSON.stringify({
            slideId: mcSlideId,
            clientSubmissionId: crypto.randomUUID(),
            choiceIds: [optId],
          }),
        });
        latencies.push(performance.now() - t0);
        if (r.status !== 201 && r.status !== 200) {
          throw new Error(`MC submit failed: ${r.status} ${r.text}`);
        }
        mcAccepted += 1;
        expectedCounts[optId] += 1;
      }),
      runPool(
        Array.from({ length: 100 }, (_, i) => i),
        20,
        async () => {
          const r = await apiJson(baseUrl, `/api/sessions/${roomCode}/state`);
          if (r.status === 200 && r.json?.ok) pollOk += 1;
        },
      ),
    ]);
    const mcMs = performance.now() - mcStart;
    console.log(`MC storm: ${mcAccepted} submissions in ${mcMs.toFixed(1)} ms`);

    // 7. Poll /api/decks/:id/live?slides=all and verify 100% exact totals
    const liveRes = await apiJson(baseUrl, `/api/decks/${deckId}/live?slides=all`, {
      headers: adminHeaders,
    });
    if (liveRes.status !== 200 || !liveRes.json?.changed) {
      throw new Error(`Live poll failed: ${liveRes.status} ${liveRes.text}`);
    }

    const wcAgg = liveRes.json.aggregates[wcSlideId];
    const mcAgg = liveRes.json.aggregates[mcSlideId];

    if (liveRes.json.participants !== nParticipants) {
      throw new Error(
        `Participant count mismatch: got ${liveRes.json.participants}, expected ${nParticipants}`,
      );
    }
    if (wcAgg.totalEntries !== expectedWcEntries || wcAgg.respondents !== nParticipants) {
      throw new Error(
        `WC aggregate mismatch: got entries=${wcAgg.totalEntries}, respondents=${wcAgg.respondents}; expected entries=${expectedWcEntries}, respondents=${nParticipants}`,
      );
    }
    if (mcAgg.totalSelections !== mcAccepted || mcAgg.respondents !== nParticipants) {
      throw new Error(
        `MC aggregate mismatch: got selections=${mcAgg.totalSelections}, respondents=${mcAgg.respondents}; expected ${mcAccepted}`,
      );
    }
    for (const [optId, expCount] of Object.entries(expectedCounts)) {
      if ((mcAgg.counts[optId] ?? 0) !== expCount) {
        throw new Error(
          `MC option ${optId} mismatch: got ${mcAgg.counts[optId]}, expected ${expCount}`,
        );
      }
    }

    // 8. Verify Results Summary endpoint
    const summaryRes = await apiJson(baseUrl, `/api/decks/${deckId}/results/summary`, {
      headers: adminHeaders,
    });
    if (summaryRes.status !== 200 || !summaryRes.json?.ok) {
      throw new Error(`Results summary failed: ${summaryRes.status} ${summaryRes.text}`);
    }
    if (summaryRes.json.leaderboard.length !== nParticipants) {
      throw new Error(
        `Leaderboard length mismatch: ${summaryRes.json.leaderboard.length} !== ${nParticipants}`,
      );
    }

    latencies.sort((a, b) => a - b);
    console.log('');
    console.log('ALL ASSERTIONS PASSED (100% exact aggregate match)');
    console.log(
      `  Total submissions: ${wcAccepted + mcAccepted} (${wcAccepted} WC + ${mcAccepted} MC)`,
    );
    console.log(`  State polls OK:    ${pollOk}`);
    console.log(
      `  Submit latency:    p50=${percentile(latencies, 50).toFixed(1)}ms, p95=${percentile(latencies, 95).toFixed(1)}ms, p99=${percentile(latencies, 99).toFixed(1)}ms`,
    );
  } finally {
    const toDelete = [...(deckId ? [deckId] : []), ...starterDeckIds];
    for (const id of toDelete) {
      const del = await apiJson(baseUrl, `/api/decks/${id}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      if (del.status === 200) {
        console.log(`Cleaned up temporary deck ${id}`);
      } else {
        console.warn(`Failed to clean up deck ${id}: ${del.status}`);
      }
    }
  }
}

main().catch((err) => {
  console.error('Loadtest failed:', err);
  process.exit(1);
});
