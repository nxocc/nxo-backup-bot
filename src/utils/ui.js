import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
} from 'discord.js';
import { config } from '../config.js';

export const Colors = {
  brand: config.accentColor,
  success: 0x3ba55c,
  warning: 0xfaa61a,
  danger: 0xed4245,
};

/**
 * Builds one clean Components V2 container.
 *
 * @param {object} options
 * @param {string} options.title    Heading at the top
 * @param {string} [options.body]   Main text (markdown works)
 * @param {string} [options.footer] Small grey text at the bottom
 * @param {Array<ButtonBuilder|{label:string,url:string}>} [options.buttons] Up to 5 buttons
 * @param {string} [options.thumbnail] Image URL shown next to the text
 * @param {number} [options.color]  Accent colour
 */
export function card({ title, body, footer, buttons = [], thumbnail, color = Colors.brand }) {
  const container = new ContainerBuilder().setAccentColor(color);
  const header = new TextDisplayBuilder().setContent(`## ${title}`);

  if (thumbnail) {
    const section = new SectionBuilder()
      .addTextDisplayComponents(header, new TextDisplayBuilder().setContent(body || '\u200b'))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(thumbnail));
    container.addSectionComponents(section);
  } else {
    container.addTextDisplayComponents(header);
    if (body) {
      container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small));
      container.addTextDisplayComponents(new TextDisplayBuilder().setContent(body));
    }
  }

  if (footer) {
    container.addSeparatorComponents(new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small));
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footer}`));
  }

  if (buttons.length) {
    const row = new ActionRowBuilder().addComponents(
      buttons.slice(0, 5).map((b) =>
        b instanceof ButtonBuilder
          ? b
          : new ButtonBuilder().setLabel(b.label).setURL(b.url).setStyle(ButtonStyle.Link),
      ),
    );
    container.addActionRowComponents(row);
  }

  return container;
}

/** Payload for reply()/send()/followUp(). */
export function message(container, { ephemeral = false } = {}) {
  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0),
    allowedMentions: { parse: [] },
  };
}

/** Payload for update()/editReply() on a message that already uses Components V2. */
export function edit(container) {
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

/** Quick error card. */
export function errorCard(text) {
  return card({ title: 'Error', body: text, color: Colors.danger });
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function timestamp(ms, style = 'R') {
  return `<t:${Math.floor(ms / 1000)}:${style}>`;
}
