import {
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { config } from '../config.js';
import { createBackup } from '../backup/create.js';
import { restoreBackup } from '../backup/restore.js';
import * as storage from '../backup/storage.js';
import { Colors, card, edit, errorCard, formatBytes, message, timestamp } from '../utils/ui.js';
import { log } from '../utils/logger.js';

const CREATE_COOLDOWN = 2 * 60 * 1000; // per server
const createCooldowns = new Map();
const runningRestores = new Set();

export const data = new SlashCommandBuilder()
  .setName('backup')
  .setDescription('Create, list and restore server backups.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((sub) =>
    sub
      .setName('create')
      .setDescription('Create a backup of this server.')
      .addBooleanOption((o) => o.setName('emojis').setDescription('Include custom emojis (default: on)'))
      .addBooleanOption((o) => o.setName('bans').setDescription('Include the ban list (default: off)')),
  )
  .addSubcommand((sub) => sub.setName('list').setDescription('Show all your backups.'))
  .addSubcommand((sub) =>
    sub
      .setName('info')
      .setDescription('Show details of a backup.')
      .addStringOption((o) => o.setName('id').setDescription('Backup ID').setRequired(true).setAutocomplete(true)),
  )
  .addSubcommand((sub) =>
    sub
      .setName('load')
      .setDescription('Restore a backup on this server (server owner only).')
      .addStringOption((o) => o.setName('id').setDescription('Backup ID').setRequired(true).setAutocomplete(true))
      .addBooleanOption((o) =>
        o.setName('clear').setDescription('Delete existing channels and roles first (default: on)'),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('delete')
      .setDescription('Delete one of your backups.')
      .addStringOption((o) => o.setName('id').setDescription('Backup ID').setRequired(true).setAutocomplete(true)),
  );

// ---------- Helpers ----------

function countsText(counts) {
  return [
    `**Roles:** ${counts.roles}`,
    `**Categories:** ${counts.categories}`,
    `**Channels:** ${counts.channels}`,
    `**Emojis:** ${counts.emojis}`,
    `**Bans:** ${counts.bans}`,
  ].join('\n');
}

/** Returns the backup meta if it exists and belongs to the user. */
function ownBackup(interaction) {
  const id = interaction.options.getString('id', true).trim();
  const meta = storage.getMeta(id);
  return meta && meta.creatorId === interaction.user.id ? meta : null;
}

// ---------- Subcommands ----------

async function handleCreate(interaction) {
  const { guild, user } = interaction;

  const last = createCooldowns.get(guild.id) ?? 0;
  if (Date.now() - last < CREATE_COOLDOWN) {
    const wait = Math.ceil((CREATE_COOLDOWN - (Date.now() - last)) / 1000);
    return interaction.reply(message(errorCard(`A backup was just created. Try again in **${wait}s**.`), { ephemeral: true }));
  }

  if (storage.countManualByUser(user.id) >= config.maxBackupsPerUser) {
    return interaction.reply(
      message(
        errorCard(`You reached the limit of **${config.maxBackupsPerUser}** backups. Delete an old one with \`/backup delete\`.`),
        { ephemeral: true },
      ),
    );
  }

  const includeBans = interaction.options.getBoolean('bans') ?? false;
  const includeEmojis = interaction.options.getBoolean('emojis') ?? true;

  createCooldowns.set(guild.id, Date.now());
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const backup = await createBackup(guild, { creatorId: user.id, includeBans, includeEmojis });
  const meta = storage.getMeta(backup.id);
  log.info(`Backup ${backup.id} created for ${guild.name} by ${user.tag}`);

  await interaction.editReply(
    edit(
      card({
        title: 'Backup created',
        body: [
          `Your backup ID: \`${backup.id}\``,
          '',
          countsText(backup.counts),
          `**Size:** ${formatBytes(meta.size)}`,
          '',
          `Restore it on any server you own with \`/backup load id:${backup.id}\`.`,
        ].join('\n'),
        footer: 'Keep your backup ID private.',
        color: Colors.success,
      }),
    ),
  );
}

async function handleList(interaction) {
  const backups = storage.listByUser(interaction.user.id);

  if (!backups.length) {
    return interaction.reply(
      message(card({ title: 'Your backups', body: 'You have no backups yet. Create one with `/backup create`.' }), {
        ephemeral: true,
      }),
    );
  }

  const lines = backups
    .slice(0, 15)
    .map((b) => `\`${b.id}\` · **${b.guildName}** · ${timestamp(b.createdAt)}${b.auto ? ' · auto' : ''}`);
  if (backups.length > 15) lines.push(`-# …and ${backups.length - 15} more`);

  await interaction.reply(
    message(
      card({
        title: 'Your backups',
        body: lines.join('\n'),
        footer: `${storage.countManualByUser(interaction.user.id)}/${config.maxBackupsPerUser} manual backups used`,
      }),
      { ephemeral: true },
    ),
  );
}

async function handleInfo(interaction) {
  const meta = ownBackup(interaction);
  if (!meta) return interaction.reply(message(errorCard('Backup not found.'), { ephemeral: true }));

  await interaction.reply(
    message(
      card({
        title: `Backup ${meta.id}`,
        body: [
          `**Server:** ${meta.guildName}`,
          `**Created:** ${timestamp(meta.createdAt, 'f')} (${timestamp(meta.createdAt)})`,
          `**Type:** ${meta.auto ? 'Auto backup' : 'Manual backup'}`,
          `**Size:** ${formatBytes(meta.size)}`,
          '',
          countsText(meta.counts),
        ].join('\n'),
      }),
      { ephemeral: true },
    ),
  );
}

async function handleDelete(interaction) {
  const meta = ownBackup(interaction);
  if (!meta) return interaction.reply(message(errorCard('Backup not found.'), { ephemeral: true }));

  await storage.deleteBackup(meta.id);
  await interaction.reply(
    message(card({ title: 'Backup deleted', body: `Backup \`${meta.id}\` was deleted.`, color: Colors.success }), {
      ephemeral: true,
    }),
  );
}

async function handleLoad(interaction) {
  const { guild, user } = interaction;

  if (guild.ownerId !== user.id) {
    return interaction.reply(message(errorCard('Only the **server owner** can restore a backup.'), { ephemeral: true }));
  }

  const meta = ownBackup(interaction);
  if (!meta) return interaction.reply(message(errorCard('Backup not found.'), { ephemeral: true }));

  const me = await guild.members.fetchMe();
  if (!me.permissions.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply(
      message(
        errorCard('I need the **Administrator** permission to restore a backup. Also move my role to the very top.'),
        { ephemeral: true },
      ),
    );
  }

  if (runningRestores.has(guild.id)) {
    return interaction.reply(message(errorCard('A restore is already running on this server.'), { ephemeral: true }));
  }

  const clear = interaction.options.getBoolean('clear') ?? true;

  const confirm = new ButtonBuilder().setCustomId('restore:confirm').setLabel('Restore').setStyle(ButtonStyle.Danger);
  const cancel = new ButtonBuilder().setCustomId('restore:cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary);

  const response = await interaction.reply(
    message(
      card({
        title: 'Restore backup?',
        body: [
          `You are about to restore \`${meta.id}\` from **${meta.guildName}** onto this server.`,
          '',
          clear
            ? '**All current channels, roles and emojis will be deleted.** This can\'t be undone.'
            : 'The backup will be added on top of the current server.',
          '',
          countsText(meta.counts),
        ].join('\n'),
        footer: 'Tip: make sure my role is at the very top of the role list.',
        buttons: [confirm, cancel],
        color: Colors.warning,
      }),
      { ephemeral: true },
    ),
  );

  let click;
  try {
    click = await response.awaitMessageComponent({
      componentType: ComponentType.Button,
      filter: (i) => i.user.id === user.id,
      time: 60_000,
    });
  } catch {
    return interaction.editReply(edit(card({ title: 'Restore cancelled', body: 'No answer within 60 seconds.' })));
  }

  if (click.customId === 'restore:cancel') {
    return click.update(edit(card({ title: 'Restore cancelled', body: 'Nothing was changed.' })));
  }

  const progressCard = (step) =>
    card({
      title: 'Restoring…',
      body: `${step}\n\nThis channel might disappear – you'll get the result via DM.`,
      color: Colors.warning,
    });

  await click.update(edit(progressCard('Starting')));

  runningRestores.add(guild.id);
  log.info(`Restore of ${meta.id} started on ${guild.name} by ${user.tag}`);

  let result;
  try {
    const backup = await storage.loadBackup(meta.id);
    result = await restoreBackup(guild, backup, {
      clear,
      onProgress: (step) => interaction.editReply(edit(progressCard(step))).catch(() => {}),
    });
  } finally {
    runningRestores.delete(guild.id);
  }

  log.info(`Restore of ${meta.id} finished on ${guild.name} with ${result.errors.length} error(s)`);

  const errorLines = result.errors.slice(0, 8).map((e) => `- ${e}`);
  if (result.errors.length > 8) errorLines.push(`- …and ${result.errors.length - 8} more`);

  const summary = card({
    title: 'Restore finished',
    body: [
      `Backup \`${meta.id}\` was restored on **${guild.name}** in ${Math.round(result.durationMs / 1000)}s.`,
      '',
      `**Roles:** ${result.stats.roles}`,
      `**Channels:** ${result.stats.channels}`,
      `**Emojis:** ${result.stats.emojis}`,
      `**Bans:** ${result.stats.bans}`,
      ...(errorLines.length ? ['', `**${result.errors.length} item(s) could not be restored:**`, ...errorLines] : []),
    ].join('\n'),
    color: result.errors.length ? Colors.warning : Colors.success,
  });

  // The original channel is probably gone – send the result via DM,
  // or in the first restored text channel if DMs are closed.
  const sent = await user.send(message(summary)).catch(() => null);
  if (!sent && result.firstTextChannelId) {
    const channel = guild.channels.cache.get(result.firstTextChannelId);
    await channel?.send(message(summary)).catch(() => {});
  }
  await interaction.editReply(edit(summary)).catch(() => {});
}

// ---------- Entry points ----------

export async function execute(interaction) {
  switch (interaction.options.getSubcommand()) {
    case 'create':
      return handleCreate(interaction);
    case 'list':
      return handleList(interaction);
    case 'info':
      return handleInfo(interaction);
    case 'load':
      return handleLoad(interaction);
    case 'delete':
      return handleDelete(interaction);
  }
}

export async function autocomplete(interaction) {
  const query = interaction.options.getFocused().toLowerCase();
  const choices = storage
    .listByUser(interaction.user.id)
    .filter((b) => b.id.toLowerCase().includes(query) || b.guildName.toLowerCase().includes(query))
    .slice(0, 25)
    .map((b) => {
      const date = new Date(b.createdAt).toISOString().slice(0, 16).replace('T', ' ');
      return { name: `${b.guildName.slice(0, 50)} · ${date}${b.auto ? ' · auto' : ''} · ${b.id}`, value: b.id };
    });

  await interaction.respond(choices);
}
