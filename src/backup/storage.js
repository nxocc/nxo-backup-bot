/**
 * Simple file storage – no database needed.
 *
 * data/
 * ├── backups/<id>.json   one file per backup
 * ├── index.json          small metadata list (fast lookups)
 * └── autobackup.json     auto-backup settings per server
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

const BACKUP_DIR = path.join(config.dataDir, 'backups');
const INDEX_FILE = path.join(config.dataDir, 'index.json');
const AUTO_FILE = path.join(config.dataDir, 'autobackup.json');

const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
const ID_PATTERN = /^[A-Za-z0-9]{10}$/;

let index = {};
let auto = {};

// All writes run one after another, so two saves can never break a file.
let queue = Promise.resolve();
function enqueue(task) {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

async function writeJson(file, data) {
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data));
  await fs.rename(tmp, file);
}

export async function init() {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  index = await readJson(INDEX_FILE, {});
  auto = await readJson(AUTO_FILE, {});
}

export function newId() {
  const bytes = crypto.randomBytes(10);
  return Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join('');
}

/** Only allow real IDs – this also blocks path tricks like "../../". */
export function isValidId(id) {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

const fileFor = (id) => path.join(BACKUP_DIR, `${id}.json`);

export function saveBackup(backup) {
  return enqueue(async () => {
    const json = JSON.stringify(backup);
    await writeJson(fileFor(backup.id), backup);
    index[backup.id] = {
      id: backup.id,
      creatorId: backup.creatorId,
      guildId: backup.guild.id,
      guildName: backup.guild.name,
      createdAt: backup.createdAt,
      auto: backup.auto,
      size: Buffer.byteLength(json),
      counts: backup.counts,
    };
    await writeJson(INDEX_FILE, index);
  });
}

export async function loadBackup(id) {
  if (!isValidId(id) || !index[id]) return null;
  return readJson(fileFor(id), null);
}

export function getMeta(id) {
  return isValidId(id) ? index[id] ?? null : null;
}

export function listByUser(userId) {
  return Object.values(index)
    .filter((b) => b.creatorId === userId)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function countManualByUser(userId) {
  return Object.values(index).filter((b) => b.creatorId === userId && !b.auto).length;
}

export function listAutoByGuild(guildId) {
  return Object.values(index)
    .filter((b) => b.guildId === guildId && b.auto)
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function deleteBackup(id) {
  return enqueue(async () => {
    if (!isValidId(id) || !index[id]) return false;
    await fs.rm(fileFor(id), { force: true });
    delete index[id];
    await writeJson(INDEX_FILE, index);
    return true;
  });
}

// ---------- Auto backup settings ----------

export const getAuto = (guildId) => auto[guildId] ?? null;
export const allAuto = () => ({ ...auto });

export function setAuto(guildId, settings) {
  return enqueue(async () => {
    auto[guildId] = { ...auto[guildId], ...settings };
    await writeJson(AUTO_FILE, auto);
  });
}

export function removeAuto(guildId) {
  return enqueue(async () => {
    delete auto[guildId];
    await writeJson(AUTO_FILE, auto);
  });
}
