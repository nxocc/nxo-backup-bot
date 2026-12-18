<div align="center">

# nxo.cc – Backup Bot

Back up your whole Discord server and bring it back with one command.
Roles, channels, permissions, settings, emojis and bans – saved in seconds, restored on any server you own.

[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![discord.js](https://img.shields.io/badge/discord.js-14.28-5865F2?style=flat-square&logo=discord&logoColor=white)](https://discord.js.org/)
[![License](https://img.shields.io/badge/License-MIT-7C5CFF?style=flat-square)](LICENSE)

[Website](https://nxoc.de) · [Discord](https://discord.gg/noxcc)

</div>

---

## Why?

Servers get nuked, admins go rogue, someone deletes the wrong category – or you just want to copy your setup to a new server.
This bot takes a full snapshot of your server's structure and can rebuild it from scratch, in the right order, with all permissions intact.

## Features

- **Full server backups** – roles, categories, channels, permission overwrites, server settings, icon, emojis and bans
- **One-command restore** – rebuild a server or copy its layout to a new one
- **Automatic backups** – every 6 h, 12 h, daily, every 2 days or weekly, old ones are cleaned up automatically
- **Smart restore** – keeps the role order, maps every permission to the new roles, falls back gracefully when a feature isn't available (e.g. forum channels on non-community servers)
- **Autocomplete** – pick your backups straight from the command, no copying IDs
- **Components V2** – clean container messages, no embeds
- **No database** – everything is stored as JSON files, zero setup
- **Secure by default** – only admins can back up, only the server owner can restore, backups are private to their creator

## What gets saved

| Saved | Details |
| --- | --- |
| Server settings | Name, icon, verification level, content filter, notifications, AFK channel & timeout, system channel |
| Roles | Name, colours (incl. gradients), permissions, hoist, mentionable, role emoji, order |
| Categories & channels | Text, voice, announcement, stage, forum and media channels with topic, slowmode, NSFW, bitrate, user limit, region and forum tags |
| Permissions | Every role and member overwrite on every channel |
| Emojis | All custom emojis (optional, on by default) |
| Bans | The full ban list incl. reasons (optional, off by default) |

**Not saved:** messages, threads, member role assignments, webhooks and bot roles.

## Requirements

- [Node.js 18+](https://nodejs.org/)
- A Discord application from the [Developer Portal](https://discord.com/developers/applications)

No privileged intents needed – the bot only uses the `Guilds` intent.

## Setup

### 1. Create your bot

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**.
2. Go to **Bot** → **Reset Token** and copy your token. Keep it private.
3. Go to **OAuth2** → **URL Generator**, tick `bot` and `applications.commands`, then tick **Administrator** under Bot Permissions.
4. Open the generated link and invite the bot to your server.
5. In your server settings, drag the bot's role to the **very top** of the role list.

> The bot needs Administrator and the highest role to delete and recreate roles and channels during a restore.

### 2. Install

```bash
git clone https://github.com/nxocc/nxo-backup-bot.git
cd nxo-backup-bot
npm install
```

### 3. Configure

Copy `.env.example` to `.env` and fill in your values:

```env
DISCORD_TOKEN=your-bot-token-here
GUILD_ID=
ACCENT_COLOR=7C5CFF
MAX_BACKUPS_PER_USER=25
DATA_DIR=data
```

| Variable | Required | Description |
| --- | --- | --- |
| `DISCORD_TOKEN` | Yes | Your bot token from the Developer Portal |
| `GUILD_ID` | No | Test server ID – commands register there instantly instead of globally |
| `ACCENT_COLOR` | No | Accent colour of the message containers (hex, without `#`) |
| `MAX_BACKUPS_PER_USER` | No | Max manual backups per user (auto backups don't count) |
| `DATA_DIR` | No | Folder where backups are stored |

### 4. Run

```bash
npm start
```

Use `npm run dev` while developing – it restarts the bot when you save a file.

## Commands

| Command | Who | Description |
| --- | --- | --- |
| `/backup create [emojis] [bans]` | Admins | Save this server |
| `/backup list` | Admins | Show all your backups |
| `/backup info <id>` | Admins | Details of a backup |
| `/backup load <id> [clear]` | Server owner | Restore a backup on this server |
| `/backup delete <id>` | Admins | Delete one of your backups |
| `/autobackup enable <interval> [keep]` | Admins | Back up automatically |
| `/autobackup status` | Admins | Show the auto backup settings |
| `/autobackup disable` | Admins | Turn auto backups off |
| `/help` | Everyone | Overview of all commands |

## How a restore works

1. You run `/backup load` and confirm with the **Restore** button.
2. With `clear` on (default), all current channels, roles and emojis are deleted.
3. Server settings and `@everyone` permissions are restored.
4. Roles are recreated from top to bottom, so the order stays the same.
5. Categories, then channels are created – every permission is mapped to the new roles.
6. AFK and system channel, emojis and bans are restored.
7. You get a summary via DM – including anything that couldn't be restored.

With `clear` off, the backup is added on top of the existing server instead.

## Security

- **Restore is owner-only.** Only the server owner can run `/backup load`, and only with their own backups.
- **Backups are private.** You can only see, load and delete backups you created.
- **Never share your token** or push your `.env` – it's already in `.gitignore`.
- **Backups stay local.** The `data/` folder is ignored by Git, so server data never ends up on GitHub.
- Backup IDs are random and validated before any file is read.
- `allowedMentions` is disabled globally, so the bot can't ping `@everyone` or roles.

## Project structure

```
nxo-backup-bot/
├── src/
│   ├── index.js            # Starts the bot, registers commands, handles interactions
│   ├── config.js           # Loads settings from .env
│   ├── commands/
│   │   ├── backup.js       # /backup create, list, info, load, delete
│   │   ├── autobackup.js   # /autobackup enable, disable, status
│   │   └── help.js         # /help
│   ├── backup/
│   │   ├── create.js       # Takes a snapshot of a server
│   │   ├── restore.js      # Rebuilds a server from a snapshot
│   │   ├── storage.js      # Saves backups as JSON files
│   │   └── scheduler.js    # Runs auto backups
│   └── utils/
│       ├── ui.js           # card() helper for Components V2 messages
│       └── logger.js
├── data/                   # Your backups (created automatically, not in Git)
├── .env.example
├── package.json
└── LICENSE
```

## Limitations

- Messages and threads are not backed up.
- Member role assignments aren't restored – members keep the roles they get after the restore.
- Announcement, stage, forum and media channels need a **Community** server. On normal servers they're restored as text or voice channels.
- Rules and community update channels of a Community server can't be deleted, so they stay during a restore.
- Gradient role colours and role emojis need enough boosts – otherwise the role is created with its main colour.
- Big servers take a while to restore because of Discord's rate limits.

## Roadmap

- [ ] Restore member roles (needs the Server Members intent)
- [ ] Back up the last messages of selected channels
- [ ] Export / import backups as a file
- [ ] Web dashboard on nxoc.de

Ideas or bugs? Open an issue or join the Discord.

## Community

- Website: [nxoc.de](https://nxoc.de)
- Discord: [discord.gg/noxcc](https://discord.gg/noxcc)

## License

Released under the [MIT License](LICENSE) – free to use, change and share.
