import { ChannelType, OverwriteType } from 'discord.js';

const REASON = 'nxo.cc backup restore';

const TEXT_LIKE = new Set([
  ChannelType.GuildText,
  ChannelType.GuildAnnouncement,
  ChannelType.GuildForum,
  ChannelType.GuildMedia,
]);
const VOICE_LIKE = new Set([ChannelType.GuildVoice, ChannelType.GuildStageVoice]);

/** Some channel types need a Community server – fall back to the closest normal type. */
function resolveType(type, isCommunity) {
  if (isCommunity) return type;
  if (type === ChannelType.GuildAnnouncement || type === ChannelType.GuildForum || type === ChannelType.GuildMedia) {
    return ChannelType.GuildText;
  }
  if (type === ChannelType.GuildStageVoice) return ChannelType.GuildVoice;
  return type;
}

function dataUriToBuffer(uri) {
  if (!uri) return null;
  const base64 = uri.split(',')[1];
  return base64 ? Buffer.from(base64, 'base64') : null;
}

/**
 * Restores a backup onto a server.
 *
 * @param {import('discord.js').Guild} guild
 * @param {object} backup
 * @param {{ clear?: boolean, onProgress?: (step: string) => void }} options
 */
export async function restoreBackup(guild, backup, { clear = true, onProgress = () => {} } = {}) {
  const started = Date.now();
  const errors = [];
  const stats = { roles: 0, channels: 0, emojis: 0, bans: 0 };

  const safe = async (label, task) => {
    try {
      return await task();
    } catch (err) {
      errors.push(`${label}: ${err.message}`);
      return null;
    }
  };

  await guild.fetch();
  const isCommunity = guild.features.includes('COMMUNITY');

  // ---------- 1. Clean up ----------
  if (clear) {
    onProgress('Deleting old channels');
    const channels = await guild.channels.fetch();
    for (const channel of channels.values()) {
      if (channel?.deletable) await safe(`Delete #${channel.name}`, () => channel.delete(REASON));
    }

    onProgress('Deleting old roles');
    const roles = await guild.roles.fetch();
    for (const role of roles.values()) {
      if (role.id !== guild.id && !role.managed && role.editable) {
        await safe(`Delete role ${role.name}`, () => role.delete(REASON));
      }
    }

    if (backup.emojis.length) {
      onProgress('Deleting old emojis');
      const emojis = await guild.emojis.fetch();
      for (const emoji of emojis.values()) {
        await safe(`Delete emoji ${emoji.name}`, () => emoji.delete(REASON));
      }
    }
  }

  // ---------- 2. Server settings ----------
  onProgress('Restoring server settings');
  const s = backup.settings;
  await safe('Server settings', () =>
    guild.edit({
      name: s.name,
      icon: dataUriToBuffer(s.icon) ?? undefined,
      verificationLevel: s.verificationLevel,
      explicitContentFilter: s.explicitContentFilter,
      defaultMessageNotifications: s.defaultMessageNotifications,
      afkTimeout: s.afkTimeout,
      reason: REASON,
    }),
  );
  await safe('@everyone permissions', () => guild.roles.everyone.setPermissions(BigInt(backup.everyone.permissions), REASON));

  // ---------- 3. Roles ----------
  // Every new role lands right above @everyone, so creating them from the top
  // down keeps the original order.
  onProgress(`Creating ${backup.roles.length} roles`);
  const roleMap = new Map([[backup.guild.id, guild.id]]);

  for (const role of backup.roles) {
    const base = {
      name: role.name,
      hoist: role.hoist,
      mentionable: role.mentionable,
      permissions: BigInt(role.permissions),
      reason: REASON,
    };

    const created = await safe(`Role ${role.name}`, async () => {
      try {
        return await guild.roles.create({ ...base, colors: role.colors, unicodeEmoji: role.unicodeEmoji ?? undefined });
      } catch {
        // Gradient colours and role emojis need boosts – retry with the basics.
        return guild.roles.create({ ...base, colors: { primaryColor: role.colors.primaryColor } });
      }
    });

    if (created) {
      roleMap.set(role.id, created.id);
      stats.roles++;
    }
  }

  // ---------- 4. Channels ----------
  const mapOverwrites = (overwrites, { rolesOnly = false } = {}) =>
    overwrites
      .map((o) => {
        if (o.type === OverwriteType.Role) {
          const id = roleMap.get(o.id);
          return id ? { id, type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) } : null;
        }
        return rolesOnly ? null : { id: o.id, type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) };
      })
      .filter(Boolean);

  const buildOptions = (channel, parent, rolesOnly) => {
    const type = resolveType(channel.type, isCommunity);
    const options = {
      name: channel.name,
      type,
      permissionOverwrites: mapOverwrites(channel.overwrites, { rolesOnly }),
      reason: REASON,
    };
    if (parent) options.parent = parent;

    if (TEXT_LIKE.has(type)) {
      if (channel.topic) options.topic = channel.topic;
      options.nsfw = Boolean(channel.nsfw);
      if (channel.rateLimitPerUser && type !== ChannelType.GuildAnnouncement) {
        options.rateLimitPerUser = channel.rateLimitPerUser;
      }
    }
    if (VOICE_LIKE.has(type)) {
      options.bitrate = Math.min(channel.bitrate ?? 64000, guild.maximumBitrate);
      if (channel.userLimit) options.userLimit = channel.userLimit;
      if (channel.rtcRegion) options.rtcRegion = channel.rtcRegion;
    }
    if ((type === ChannelType.GuildForum || type === ChannelType.GuildMedia) && channel.availableTags?.length) {
      options.availableTags = channel.availableTags;
    }
    return options;
  };

  const channelMap = new Map();
  const createChannel = async (channel, parent) => {
    const created = await safe(`Channel #${channel.name}`, async () => {
      try {
        return await guild.channels.create(buildOptions(channel, parent, false));
      } catch {
        // Member overwrites fail if that person left the server – retry with roles only.
        return guild.channels.create(buildOptions(channel, parent, true));
      }
    });
    if (created) {
      channelMap.set(channel.id, created.id);
      stats.channels++;
    }
  };

  const categories = backup.channels
    .filter((c) => c.type === ChannelType.GuildCategory)
    .sort((a, b) => a.position - b.position);
  const others = backup.channels
    .filter((c) => c.type !== ChannelType.GuildCategory)
    .sort((a, b) => a.position - b.position);

  onProgress(`Creating ${categories.length} categories`);
  for (const category of categories) await createChannel(category, null);

  onProgress(`Creating ${others.length} channels`);
  for (const channel of others) {
    const parent = channel.parentId ? channelMap.get(channel.parentId) ?? null : null;
    await createChannel(channel, parent);
  }

  // ---------- 5. Channel-based settings ----------
  await safe('AFK / system channel', () =>
    guild.edit({
      afkChannel: channelMap.get(s.afkChannelId) ?? null,
      systemChannel: channelMap.get(s.systemChannelId) ?? null,
      systemChannelFlags: s.systemChannelFlags,
      reason: REASON,
    }),
  );

  // ---------- 6. Emojis ----------
  if (backup.emojis.length) {
    onProgress(`Uploading ${backup.emojis.length} emojis`);
    for (const emoji of backup.emojis) {
      const created = await safe(`Emoji ${emoji.name}`, () =>
        guild.emojis.create({ attachment: dataUriToBuffer(emoji.image), name: emoji.name, reason: REASON }),
      );
      if (created) stats.emojis++;
    }
  }

  // ---------- 7. Bans ----------
  if (backup.bans.length) {
    onProgress(`Restoring ${backup.bans.length} bans`);
    for (const ban of backup.bans) {
      const done = await safe(`Ban ${ban.id}`, () =>
        guild.bans.create(ban.id, { reason: ban.reason ?? REASON }),
      );
      if (done !== null) stats.bans++;
    }
  }

  return {
    stats,
    errors,
    durationMs: Date.now() - started,
    firstTextChannelId:
      [...channelMap.values()].find((id) => guild.channels.cache.get(id)?.type === ChannelType.GuildText) ?? null,
  };
}
