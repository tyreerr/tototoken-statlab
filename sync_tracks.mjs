#!/usr/bin/env node
/**
 * Taiyan StatLab Cloud Auto-Sync Worker (Zero-dependency Node 22 script)
 * Deploy on GitHub Actions (21:35 Beijing Time daily) or any Node host
 * to automatically publish desensitized `statlab/tracks_latest.json` for Android clients.
 *
 * Default public feeds (CC BY 4.0, updated nightly after 21:30 BJT draws):
 * - Track-D (Macau Mark Six): https://raw.githubusercontent.com/marksixdata/marksix-draws-dataset/main/data/macau.json
 * - Track-W (Hong Kong Mark Six): https://raw.githubusercontent.com/marksixdata/marksix-draws-dataset/main/data/hkjc.json
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT_FILE = process.env.OUT_FILE || path.resolve('statlab/tracks_latest.json');
const DEFAULT_TRACK_D_URL =
  'https://raw.githubusercontent.com/marksixdata/marksix-draws-dataset/main/data/macau.json';
const DEFAULT_TRACK_W_URL =
  'https://raw.githubusercontent.com/marksixdata/marksix-draws-dataset/main/data/hkjc.json';

function loadExisting() {
  if (!fs.existsSync(OUT_FILE)) {
    return { version: '1.2.0', syncedAt: new Date().toISOString(), trackD: [], trackW: [] };
  }
  return JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
}

function formatIssue(rawIssue) {
  const s = String(rawIssue || '').trim();
  if (/^\d{4}-\d+$/.test(s)) return s;
  if (/^\d{7,}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4)}`;
  return s;
}

function normalizeRecord(r) {
  if (!r || typeof r !== 'object') return null;
  const issue = formatIssue(r.issue);
  const date = String(r.date || '').trim().slice(0, 10);
  if (!issue || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  let rawNodes = null;
  if (Array.isArray(r.nodes) && r.nodes.length === 7) {
    rawNodes = r.nodes.map(Number);
  } else if (Array.isArray(r.numbers) && r.numbers.length === 6 && r.special != null) {
    rawNodes = [...r.numbers.map(Number), Number(r.special)];
  }
  if (!rawNodes || rawNodes.length !== 7 || !rawNodes.every(Number.isInteger)) return null;

  // Normalize 1..49 -> 0..48 if needed (0..48 stays as-is)
  const isOneBased = rawNodes.every((x) => x >= 1 && x <= 49) && rawNodes.some((x) => x === 49 || !rawNodes.includes(0));
  const nodes = Array.isArray(r.numbers)
    ? rawNodes.map((x) => x - 1)
    : isOneBased && !Array.isArray(r.nodes)
      ? rawNodes.map((x) => x - 1)
      : rawNodes.every((x) => x >= 0 && x <= 48)
        ? rawNodes
        : rawNodes.every((x) => x >= 1 && x <= 49)
          ? rawNodes.map((x) => x - 1)
          : null;

  if (!nodes || !nodes.every((x) => Number.isInteger(x) && x >= 0 && x <= 48)) return null;
  if (new Set(nodes).size !== 7) return null;

  return { issue, date, nodes };
}

function mergeRecords(existing, incoming) {
  const map = new Map();
  for (const r of existing) {
    const norm = normalizeRecord(r);
    if (norm) map.set(norm.issue, norm);
  }

  const minDate = existing.length > 0 ? existing[0].date : null;
  let added = 0;

  for (const raw of incoming) {
    const norm = normalizeRecord(raw);
    if (!norm) continue;
    if (minDate && norm.date < minDate) continue;
    if (!map.has(norm.issue)) {
      map.set(norm.issue, norm);
      added++;
    }
  }

  const merged = Array.from(map.values()).sort(
    (a, b) => a.date.localeCompare(b.date) || a.issue.localeCompare(b.issue)
  );
  return { merged, added };
}

async function fetchJson(url) {
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'TaiyanStatLab-Sync/1.2' },
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status} for ${url}`);
  return resp.json();
}

async function main() {
  const current = loadExisting();
  const trackDUrl = process.env.TRACK_D_FEED_URL || DEFAULT_TRACK_D_URL;
  const trackWUrl = process.env.TRACK_W_FEED_URL || DEFAULT_TRACK_W_URL;

  const incomingD = [];
  const incomingW = [];

  try {
    const data = await fetchJson(trackDUrl);
    if (Array.isArray(data)) incomingD.push(...data);
  } catch (e) {
    console.error('[Track-D sync warn]', e.message);
  }

  try {
    const data = await fetchJson(trackWUrl);
    if (Array.isArray(data)) incomingW.push(...data);
  } catch (e) {
    console.error('[Track-W sync warn]', e.message);
  }

  const resD = mergeRecords(current.trackD || [], incomingD);
  const resW = mergeRecords(current.trackW || [], incomingW);

  if (resD.added === 0 && resW.added === 0 && fs.existsSync(OUT_FILE)) {
    console.log(
      `[TaiyanStatLab Sync] No new draws (trackD=${resD.merged.length}, trackW=${resW.merged.length})`
    );
    return;
  }

  const next = {
    version: current.version || '1.2.0',
    syncedAt: new Date().toISOString(),
    trackD: resD.merged,
    trackW: resW.merged,
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(next, null, 2) + '\n', 'utf8');
  console.log(
    `[TaiyanStatLab Sync] Saved ${OUT_FILE}: trackD=${next.trackD.length} (+${resD.added}), trackW=${next.trackW.length} (+${resW.added})`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
