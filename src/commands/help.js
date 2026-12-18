import { SlashCommandBuilder } from 'discord.js';
import { config } from '../config.js';
import { card, message } from '../utils/ui.js';

export const data = new SlashCommandBuilder().setName('help').setDescription('How to use the backup bot.');

export async function execute(interaction) {
  await interaction.reply(
    message(
      card({
        title: 'nxo.cc Backup Bot',
        body: [
          'Save your whole server – roles, channels, permissions, settings, emojis and bans – and bring it back with one command.',
          '',
          '**Backups**',
          '`/backup create` – save this server',
          '`/backup list` – all your backups',
          '`/backup info` – details of a backup',
          '`/backup load` – restore a backup (server owner)',
          '`/backup delete` – delete a backup',
          '',
          '**Automatic**',
          '`/autobackup enable` – back up on a schedule',
          '`/autobackup status` – current settings',
          '`/autobackup disable` – turn it off',
        ].join('\n'),
        footer: 'nxoc.de',
        buttons: [
          { label: 'Website', url: config.links.website },
          { label: 'Discord', url: config.links.discord },
          { label: 'GitHub', url: config.links.github },
        ],
      }),
      { ephemeral: true },
    ),
  );
}
