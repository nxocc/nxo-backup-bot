import { ChannelType } from 'discord.js';
import * as storage from './storage.js';

export const BACKUP_VERSION = 1;

// Channel types we can back up and restore. Threads are skipped.
const SUPPORTED_TYPES = new Set([
  ChannelType.GuildCategory,
  ChannelType.GuildText,
  ChannelType.GuildVoice,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildStageVoice,
  ChannelType.GuildForum,
  ChannelType.GuildMedia,
]);

async function downloadAsDataUri(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || 'image/png';
    const buffer = Buffer.from(await res.arrayBuffer());
    return `data:${type};base64,${buffer.toString('base64')}`;
  } catch {
    return null;
  }
}

function serializeOverwrites(channel) {
  return [...(channel.permissionOverwrites?.cache.values() ?? [])].map((o) => ({
    id: o.id,
    type: o.type,
    allow: o.allow.bitfield.toString(),
    deny: o.deny.bitfield.toString(),
  }));
}

function serializeChannel(channel) {
  const data = {
    id: channel.id,
    name: channel.name,
    type: channel.type,
    parentId: channel.parentId ?? null,
    position: channel.rawPosition,
    overwrites: serializeOverwrites(channel),
  };

  if ('topic' in channel) data.topic = channel.topic ?? null;
  if ('nsfw' in channel) data.nsfw = Boolean(channel.nsfw);
  if ('rateLimitPerUser' in channel) data.rateLimitPerUser = channel.rateLimitPerUser ?? 0;
  if ('bitrate' in channel) data.bitrate = channel.bitrate;
  if ('userLimit' in channel) data.userLimit = channel.userLimit;
  if ('rtcRegion' in channel) data.rtcRegion = channel.rtcRegion ?? null;
  if ('availableTags' in channel) {
    data.availableTags = channel.availableTags.map((tag) => ({
      name: tag.name,
      moderated: tag.moderated,
      // Only unicode emojis – custom emojis get new IDs after a restore.
      emoji: tag.emoji && !tag.emoji.id ? { id: null, name: tag.emoji.name } : null,
    }));
  }

  return data;
}

async function fetchAllBans(guild) {
  const bans = [];
  let after;
  for (;;) {
    const page = await guild.bans.fetch({ limit: 1000, after });
    for (const ban of page.values()) bans.push({ id: ban.user.id, reason: ban.reason ?? null });
    if (page.size < 1000) break;
    after = page.lastKey();
  }
  return bans;
}

/**
 * Creates a full snapshot of a server and saves it.
 *
 * @param {import('discord.js').Guild} guild
 * @param {{ creatorId: string, includeBans?: boolean, includeEmojis?: boolean, auto?: boolean }} options
 */
export async function createBackup(guild, { creatorId, includeBans = false, includeEmojis = true, auto = false }) {
  await guild.fetch();
  const [roles, channels] = await Promise.all([guild.roles.fetch(), guild.channels.fetch()]);

  const backup = {
    id: storage.newId(),
    version: BACKUP_VERSION,
    createdAt: Date.now(),
    creatorId,
    auto,
    guild: { id: guild.id, name: guild.name },

    settings: {
      name: guild.name,
      icon: await downloadAsDataUri(guild.iconURL({ extension: 'png', size: 1024 })),
      verificationLevel: guild.verificationLevel,
      explicitContentFilter: guild.explicitContentFilter,
      defaultMessageNotifications: guild.defaultMessageNotifications,
      afkTimeout: guild.afkTimeout,
      afkChannelId: guild.afkChannelId,
      systemChannelId: guild.systemChannelId,
      systemChannelFlags: guild.systemChannelFlags.bitfield,
    },

    everyone: { permissions: guild.roles.everyone.permissions.bitfield.toString() },

    // Highest role first – that's also the order they get recreated in.
    roles: [...roles.values()]
      .filter((role) => role.id !== guild.id && !role.managed)
      .sort((a, b) => b.position - a.position)
      .map((role) => ({
        id: role.id,
        name: role.name,
        colors: {
          primaryColor: role.colors?.primaryColor ?? role.color,
          secondaryColor: role.colors?.secondaryColor ?? null,
          tertiaryColor: role.colors?.tertiaryColor ?? null,
        },
        hoist: role.hoist,
        mentionable: role.mentionable,
        permissions: role.permissions.bitfield.toString(),
        unicodeEmoji: role.unicodeEmoji ?? null,
      })),

    channels: [...channels.values()]
      .filter((channel) => channel && SUPPORTED_TYPES.has(channel.type))
      .map(serializeChannel),

    emojis: [],
    bans: [],
  };

  if (includeEmojis) {
    const emojis = await guild.emojis.fetch();
    for (const emoji of emojis.values()) {
      const image = await downloadAsDataUri(emoji.imageURL({ extension: emoji.animated ? 'gif' : 'png' }));
      if (image) backup.emojis.push({ name: emoji.name, image });
    }
  }

  if (includeBans) backup.bans = await fetchAllBans(guild);

  backup.counts = {
    roles: backup.roles.length,
    categories: backup.channels.filter((c) => c.type === ChannelType.GuildCategory).length,
    channels: backup.channels.filter((c) => c.type !== ChannelType.GuildCategory).length,
    emojis: backup.emojis.length,
    bans: backup.bans.length,
  };

  await storage.saveBackup(backup);
  return backup;
}
