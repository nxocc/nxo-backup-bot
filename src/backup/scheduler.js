import { createBackup } from './create.js';
import * as storage from './storage.js';
import { log } from '../utils/logger.js';

const CHECK_EVERY = 5 * 60 * 1000; // 5 minutes
let running = false;

async function tick(client) {
  if (running) return;
  running = true;

  try {
    for (const [guildId, settings] of Object.entries(storage.allAuto())) {
      const due = Date.now() - (settings.lastRun ?? 0) >= settings.intervalHours * 3_600_000;
      if (!due) continue;

      const guild = client.guilds.cache.get(guildId);
      if (!guild) continue;

      try {
        const backup = await createBackup(guild, { creatorId: settings.userId, auto: true });
        await storage.setAuto(guildId, { lastRun: Date.now() });

        // Keep only the newest X auto backups for this server.
        const old = storage.listAutoByGuild(guildId).slice(settings.keep);
        for (const meta of old) await storage.deleteBackup(meta.id);

        log.info(`Auto backup ${backup.id} created for ${guild.name}`);
      } catch (err) {
        log.error(`Auto backup failed for ${guild.name}:`, err.message);
      }
    }
  } finally {
    running = false;
  }
}

export function startScheduler(client) {
  setTimeout(() => tick(client), 30_000);
  setInterval(() => tick(client), CHECK_EVERY);
}
