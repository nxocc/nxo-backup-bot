import { InteractionContextType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import * as storage from '../backup/storage.js';
import { Colors, card, message, timestamp } from '../utils/ui.js';

const INTERVALS = [
  { name: 'Every 6 hours', value: 6 },
  { name: 'Every 12 hours', value: 12 },
  { name: 'Daily', value: 24 },
  { name: 'Every 2 days', value: 48 },
  { name: 'Weekly', value: 168 },
];

export const data = new SlashCommandBuilder()
  .setName('autobackup')
  .setDescription('Back up this server automatically.')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((sub) =>
    sub
      .setName('enable')
      .setDescription('Turn on automatic backups.')
      .addIntegerOption((o) =>
        o.setName('interval').setDescription('How often').setRequired(true).addChoices(...INTERVALS),
      )
      .addIntegerOption((o) =>
        o.setName('keep').setDescription('How many auto backups to keep (default: 5)').setMinValue(1).setMaxValue(20),
      ),
  )
  .addSubcommand((sub) => sub.setName('disable').setDescription('Turn off automatic backups.'))
  .addSubcommand((sub) => sub.setName('status').setDescription('Show the auto backup settings.'));

const intervalName = (hours) => INTERVALS.find((i) => i.value === hours)?.name ?? `Every ${hours} hours`;

export async function execute(interaction) {
  const { guild, user } = interaction;
  const sub = interaction.options.getSubcommand();

  if (sub === 'enable') {
    const intervalHours = interaction.options.getInteger('interval', true);
    const keep = interaction.options.getInteger('keep') ?? 5;

    await storage.setAuto(guild.id, { intervalHours, keep, userId: user.id, lastRun: 0 });

    return interaction.reply(
      message(
        card({
          title: 'Auto backup enabled',
          body: [
            `**Interval:** ${intervalName(intervalHours)}`,
            `**Keeping:** last ${keep} backups`,
            '',
            'The first backup runs within the next few minutes.',
            'Auto backups belong to you and show up in `/backup list`.',
          ].join('\n'),
          color: Colors.success,
        }),
        { ephemeral: true },
      ),
    );
  }

  if (sub === 'disable') {
    await storage.removeAuto(guild.id);
    return interaction.reply(
      message(card({ title: 'Auto backup disabled', body: 'Existing backups are kept.' }), { ephemeral: true }),
    );
  }

  // status
  const settings = storage.getAuto(guild.id);
  if (!settings) {
    return interaction.reply(
      message(card({ title: 'Auto backup', body: 'Auto backup is **off**. Turn it on with `/autobackup enable`.' }), {
        ephemeral: true,
      }),
    );
  }

  const latest = storage.listAutoByGuild(guild.id)[0];
  await interaction.reply(
    message(
      card({
        title: 'Auto backup',
        body: [
          `**Status:** on`,
          `**Interval:** ${intervalName(settings.intervalHours)}`,
          `**Keeping:** last ${settings.keep} backups`,
          `**Set up by:** <@${settings.userId}>`,
          `**Last backup:** ${latest ? `\`${latest.id}\` · ${timestamp(latest.createdAt)}` : 'none yet'}`,
        ].join('\n'),
      }),
      { ephemeral: true },
    ),
  );
}
