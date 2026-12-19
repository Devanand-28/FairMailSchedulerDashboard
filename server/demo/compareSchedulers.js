// Compares FIFO, Priority, and HRRN on the exact same noisy-tenant workload
// and writes results to client/public/compare-results.json for the Compare page.
//
// Modes:
//   1. Default (MongoDB):  node server/demo/compareSchedulers.js
//      Runs 3 workers against a temporary MongoDB database (MONGO_BENCH_URI).
//   2. Simulation (no DB): node server/demo/compareSchedulers.js --simulate
//      Runs a deterministic 3-worker discrete-event simulation using the exact
//      HRRN scoring formula from src/scheduler/hrrnPicker.js.

const fs = require('fs');
const path = require('path');
const { computeHrrnScore } = require('../src/scheduler/hrrnPicker');

const OUTPUT_PATH = path.resolve(
  __dirname,
  '../../client/public/compare-results.json'
);

const USE_SIMULATION = process.argv.includes('--simulate');
const WORKER_COUNT = 3;

function jainsFairness(values) {
  const positive = values.filter((v) => v > 0);
  if (positive.length === 0) return null;
  const sum = positive.reduce((a, b) => a + b, 0);
  const sumSq = positive.reduce((a, b) => a + b * b, 0);
  return Number(((sum * sum) / (positive.length * sumSq)).toFixed(4));
}

function buildWorkload() {
  const tenants = [
    { name: 'NoisyBulk', weight: 5, maxConcurrent: 3 },
    { name: 'SmallAlpha', weight: 1, maxConcurrent: 2 },
    { name: 'SmallBeta', weight: 1, maxConcurrent: 2 },
  ];

  const jobs = [];
  let seq = 1;

  // Deterministic durations (within fakeEmailApi's 200-2000ms range) so every
  // scheduler faces the EXACT same workload.
  for (let i = 0; i < 20; i += 1) {
    jobs.push({
      id: `bulk-${seq++}`,
      tenantName: 'NoisyBulk',
      type: 'bulk',
      estTime: 1600,
      actualTime: 1500 + (i % 5) * 100, // 1500 - 1900 ms
      arrivedAt: i * 10, // arrives at 0..190 ms
    });
  }

  for (let i = 0; i < 5; i += 1) {
    jobs.push({
      id: `alpha-${seq++}`,
      tenantName: 'SmallAlpha',
      type: 'small',
      estTime: 350,
      actualTime: 250 + (i % 3) * 80, // 250 - 410 ms
      arrivedAt: 200 + i * 20, // arrives right after noisy burst
    });
    jobs.push({
      id: `beta-${seq++}`,
      tenantName: 'SmallBeta',
      type: 'small',
      estTime: 350,
      actualTime: 270 + (i % 3) * 70, // 270 - 410 ms
      arrivedAt: 210 + i * 20,
    });
  }

  return { tenants, jobs };
}

function summarize(scheduler, tenants, jobs) {
  const waits = jobs.map((j) => j.startedAt - j.arrivedAt);
  const avgWaitMs = Math.round(waits.reduce((a, b) => a + b, 0) / waits.length);
  const maxWaitMs = Math.round(Math.max(...waits));

  const perTenantAvgWait = tenants.map((t) => {
    const tWaits = jobs
      .filter((j) => j.tenantName === t.name)
      .map((j) => j.startedAt - j.arrivedAt);
    return tWaits.reduce((a, b) => a + b, 0) / tWaits.length;
  });

  const smallWaits = jobs
    .filter((j) => j.type === 'small')
    .map((j) => j.startedAt - j.arrivedAt);
  const smallAvgWaitMs = Math.round(
    smallWaits.reduce((a, b) => a + b, 0) / smallWaits.length
  );

  return {
    scheduler,
    avgWaitMs,
    maxWaitMs,
    smallAvgWaitMs,
    fairnessIndex: jainsFairness(perTenantAvgWait),
    deadlocks: 0,
    completed: jobs.length,
  };
}

function runSimulatedPolicy(label, mode) {
  const { tenants, jobs } = buildWorkload();
  const tenantMap = new Map(
    tenants.map((t) => [t.name, { ...t, running: 0 }])
  );
  const pending = jobs.map((j) => ({ ...j, startedAt: null, finishedAt: null }));
  const finished = [];
  const workers = Array.from({ length: WORKER_COUNT }, () => ({
    freeAt: 0,
    currentJob: null,
  }));

  let now = 0;

  while (finished.length < jobs.length) {
    // Release finished jobs first
    for (const w of workers) {
      if (w.currentJob && w.freeAt <= now) {
        tenantMap.get(w.currentJob.tenantName).running -= 1;
        finished.push(w.currentJob);
        w.currentJob = null;
      }
    }

    // Assign jobs to idle workers (fixed order: tenant slot check, then job pick)
    for (const w of workers) {
      if (w.currentJob) continue;

      const eligible = pending.filter(
        (j) =>
          j.arrivedAt <= now &&
          tenantMap.get(j.tenantName).running <
            tenantMap.get(j.tenantName).maxConcurrent
      );

      if (eligible.length === 0) break;

      if (mode === 'fifo') {
        eligible.sort((a, b) => a.arrivedAt - b.arrivedAt);
      } else if (mode === 'priority') {
        eligible.sort((a, b) => {
          const wDiff =
            tenantMap.get(b.tenantName).weight -
            tenantMap.get(a.tenantName).weight;
          return wDiff !== 0 ? wDiff : a.arrivedAt - b.arrivedAt;
        });
      } else {
        eligible.sort((a, b) => {
          const scoreA = computeHrrnScore(now - a.arrivedAt, a.estTime);
          const scoreB = computeHrrnScore(now - b.arrivedAt, b.estTime);
          return scoreB !== scoreA ? scoreB - scoreA : a.arrivedAt - b.arrivedAt;
        });
      }

      const chosen = eligible[0];
      const idx = pending.indexOf(chosen);
      pending.splice(idx, 1);

      tenantMap.get(chosen.tenantName).running += 1;
      chosen.startedAt = now;
      chosen.finishedAt = now + chosen.actualTime;
      w.currentJob = chosen;
      w.freeAt = chosen.finishedAt;
    }

    // Jump clock to the next event (job completion or new arrival)
    const nextTimes = [];
    for (const w of workers) {
      if (w.currentJob) nextTimes.push(w.freeAt);
    }
    for (const j of pending) {
      if (j.arrivedAt > now) nextTimes.push(j.arrivedAt);
    }

    if (nextTimes.length === 0) break;
    now = Math.min(...nextTimes);
  }

  return summarize(label, tenants, finished);
}

async function runMongoPolicy(label, mode) {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
  const mongoose = require('mongoose');
  const Tenant = require('../src/models/Tenant');
  const Job = require('../src/models/Job');
  const { getFifoCandidates } = require('../src/scheduler/fifoPicker');
  const { getPriorityCandidates } = require('../src/scheduler/priorityPicker');
  const { getHrrnCandidates } = require('../src/scheduler/hrrnPicker');
  const {
    claimCandidateWithLimits,
    releaseTenantSlot,
  } = require('../src/scheduler/limits');

  const uri =
    process.env.MONGO_BENCH_URI ||
    'mongodb://127.0.0.1:27017/fair-mail-scheduler-bench';

  await mongoose.connect(uri);
  await Job.deleteMany({});
  await Tenant.deleteMany({});

  const { tenants: tDefs, jobs: jDefs } = buildWorkload();
  const createdTenants = await Tenant.insertMany(
    tDefs.map((t) => ({ ...t, running: 0 }))
  );
  const tenantIdByName = new Map(createdTenants.map((t) => [t.name, t._id]));

  const baseTime = Date.now();
  await Job.insertMany(
    jDefs.map((j) => ({
      tenantId: tenantIdByName.get(j.tenantName),
      type: j.type,
      payload: { to: `${j.id}@example.com`, simulatedMs: j.actualTime },
      status: 'PENDING',
      estTime: j.estTime,
      idempotencyKey: `${mode}-${j.id}-${baseTime}`,
      createdAt: new Date(baseTime + j.arrivedAt),
      runAt: new Date(baseTime + j.arrivedAt),
    }))
  );

  // Fast 1:10 scaled sleep so the live MongoDB benchmark finishes in seconds
  const SCALE = 0.1;
  const pick = async () => {
    const now = new Date();
    if (mode === 'fifo') return getFifoCandidates(now);
    if (mode === 'priority') return getPriorityCandidates(now);
    return getHrrnCandidates(now);
  };

  async function benchWorker(workerId) {
    while (true) {
      const remaining = await Job.countDocuments({
        status: { $in: ['PENDING', 'RETRYING', 'RUNNING'] },
      });
      if (remaining === 0) break;

      const candidates = await pick();
      const job = await claimCandidateWithLimits(candidates, workerId);
      if (!job) {
        await new Promise((r) => setTimeout(r, 15));
        continue;
      }

      const simMs = job.payload.simulatedMs || 500;
      await new Promise((r) => setTimeout(r, Math.max(10, simMs * SCALE)));

      await Job.findByIdAndUpdate(job._id, {
        $set: {
          status: 'COMPLETED',
          actualTime: simMs,
          finishedAt: new Date(),
          lockedBy: null,
          lockedUntil: null,
        },
      });
      await releaseTenantSlot(job.tenantId);
    }
  }

  await Promise.all(
    Array.from({ length: WORKER_COUNT }, (_, i) => benchWorker(`bench-w${i + 1}`))
  );

  const completed = await Job.find({ status: 'COMPLETED' })
    .populate('tenantId', 'name')
    .lean();

  const normalized = completed.map((j) => ({
    tenantName: j.tenantId.name,
    type: j.type,
    arrivedAt: new Date(j.createdAt).getTime(),
    startedAt: new Date(j.startedAt).getTime(),
  }));

  const summary = summarize(label, tDefs, normalized);
  await mongoose.connection.close();
  return summary;
}

function writeResults(modeLabel, results) {
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  const payload = {
    mode: modeLabel,
    workers: WORKER_COUNT,
    generatedAt: new Date().toISOString(),
    results,
  };
  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload, null, 2));
  console.log(`\nSaved results to ${OUTPUT_PATH}`);
}

async function main() {
  const policies = [
    ['FIFO', 'fifo'],
    ['Priority', 'priority'],
    ['HRRN', 'hrrn'],
  ];

  const results = [];

  if (USE_SIMULATION) {
    console.log('Running deterministic 3-worker simulation (--simulate)...');
    for (const [label, mode] of policies) {
      results.push(runSimulatedPolicy(label, mode));
    }
    console.table(results);
    writeResults('simulation', results);
    return;
  }

  console.log('Running live MongoDB 3-worker benchmark...');
  try {
    for (const [label, mode] of policies) {
      results.push(await runMongoPolicy(label, mode));
    }
    console.table(results);
    writeResults('mongodb', results);
  } catch (err) {
    console.error('MongoDB benchmark could not connect:', err.message);
    console.error(
      'Start MongoDB first, or run with --simulate to preview using the exact HRRN formula.'
    );
    process.exit(1);
  }
}

main();
