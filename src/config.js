import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config({ quiet: true });

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const config = {
  // Your bot token – NEVER put it directly in the code or push it to GitHub.
  token: process.env.DISCORD_TOKEN,

  // Optional: test server ID. Slash commands register instantly there.
  guildId: process.env.GUILD_ID?.trim() || null,

  // Accent colour of the message containers.
  accentColor: parseInt(process.env.ACCENT_COLOR || '7C5CFF', 16),

  // How many manual backups one user can keep (auto backups don't count).
  maxBackupsPerUser: Number(process.env.MAX_BACKUPS_PER_USER) || 25,

  // Where backups are stored on disk.
  dataDir: path.resolve(root, process.env.DATA_DIR || 'data'),

  links: {
    website: 'https://nxoc.de',
    discord: 'https://discord.gg/noxcc',
    github: 'https://github.com/nxocc/nxo-backup-bot',
  },
};
