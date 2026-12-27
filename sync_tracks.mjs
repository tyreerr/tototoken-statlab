#!/usr/bin/env node
/**
 * Taiyan StatLab Cloud Auto-Sync Worker (Zero-dependency Node 22 script)
 * Deploy on GitHub Actions (cron 35 13 * * * = 21:35 Beijing Time) or any Node host
 * to automatically publish desensitized `statlab/tracks_latest.json` for Android clients.
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT_FILE = process.env.OUT_FILE || path.resolve('statlab/tracks_latest.json');

function loadExisting() {
  if (!fs.existsSync(OUT_FILE)) {
    return { version: '1.2.0', syncedAt: new Date().toISOString(), trackD: [], trackW: [] };
  }
  return JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
}

function mergeRecords(existing, incoming) {
  const map = new Map();
  for (const r of existing) map.set(r.issue, r);
  for (const r of incoming) {
    if (
      r &&
      r.issue &&
      r.date &&
      Array.isArray(r.nodes) &&
      r.nodes.length === 7 &&
      r.nodes.every((x) => Number.isInteger(x) && x >= 0 && x <= 48) &&
      new Set(r.nodes).size === 7
    ) {
      map.set(r.issue, r);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => a.date.localeCompare(b.date) || a.issue.localeCompare(b.issue)
  );
}

async function fetchJsonOrText(url) {
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'TaiyanStatLab-Sync/1.0' },
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  return resp.text();
}

async function main() {
  const current = loadExisting();
  const incomingD = [];
  const incomingW = [];

  // Optional custom JSON feed URLs via env vars (TRACK_D_FEED_URL / TRACK_W_FEED_URL)
  if (process.env.TRACK_D_FEED_URL) {
    try {
      const data = JSON.parse(await fetchJsonOrText(process.env.TRACK_D_FEED_URL));
      if (Array.isArray(data)) incomingD.push(...data);
    } catch (e) {
      console.error('[Track-D sync warn]', e.message);
    }
  }
  if (process.env.TRACK_W_FEED_URL) {
    try {
      const data = JSON.parse(await fetchJsonOrText(process.env.TRACK_W_FEED_URL));
      if (Array.isArray(data)) incomingW.push(...data);
    } catch (e) {
      console.error('[Track-W sync warn]', e.message);
    }
  }

  const next = {
    version: current.version || '1.2.0',
    syncedAt: new Date().toISOString(),
    trackD: mergeRecords(current.trackD || [], incomingD),
    trackW: mergeRecords(current.trackW || [], incomingW),
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(next, null, 2), 'utf8');
  console.log(
    `[TaiyanStatLab Sync] Saved ${OUT_FILE}: trackD=${next.trackD.length}, trackW=${next.trackW.length}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
