/**
 * nxo.cc Backup Bot
 * https://nxoc.de  |  https://discord.gg/noxcc
 */

import { Client, Collection, Events, GatewayIntentBits } from 'discord.js';
import { config } from './config.js';
import * as storage from './backup/storage.js';
import { startScheduler } from './backup/scheduler.js';
import { errorCard, message } from './utils/ui.js';
import { log } from './utils/logger.js';

import * as backup from './commands/backup.js';
import * as autobackup from './commands/autobackup.js';
import * as help from './commands/help.js';

if (!config.token) {
  log.error('DISCORD_TOKEN is missing. Copy .env.example to .env and add your bot token.');
  process.exit(1);
}

const commands = new Collection();
for (const command of [backup, autobackup, help]) commands.set(command.data.name, command);

const client = new Client({
  // Only the Guilds intent – no message content, no member list needed.
  intents: [GatewayIntentBits.Guilds],
  // Never ping @everyone, roles or users by accident.
  allowedMentions: { parse: [] },
});

client.once(Events.ClientReady, async (ready) => {
  log.info(`Logged in as ${ready.user.tag} – serving ${ready.guilds.cache.size} server(s)`);

  const body = commands.map((c) => c.data.toJSON());
  if (config.guildId) {
    await ready.application.commands.set(body, config.guildId);
    log.info(`Registered ${body.length} commands on test server ${config.guildId}`);
  } else {
    await ready.application.commands.set(body);
    log.info(`Registered ${body.length} global commands`);
  }

  startScheduler(ready);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() && !interaction.isAutocomplete()) return;

  const command = commands.get(interaction.commandName);
  if (!command) return;

  if (interaction.isAutocomplete()) {
    await command.autocomplete?.(interaction).catch(() => {});
    return;
  }

  try {
    await command.execute(interaction);
  } catch (err) {
    log.error(`Error in /${interaction.commandName}:`, err);
    const payload = message(errorCard('Something went wrong. Please try again later.'), { ephemeral: true });
    if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => {});
    else await interaction.reply(payload).catch(() => {});
  }
});

process.on('unhandledRejection', (err) => log.error('Unhandled rejection:', err));

await storage.init();
await client.login(config.token);
