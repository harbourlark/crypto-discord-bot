import {
  SlashCommandBuilder,
  type ChatInputCommandInteraction,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
} from 'discord.js';
import { compareTickers, fetchExchangeOrderBook } from './exchanges.js';
import { fetchHyperliquidFunding, fetchHyperliquidWallet, isValidEvmAddress, type HyperliquidAlertWatcher } from './hyperliquid.js';
import {
  alertsEmbed,
  exchangesEmbed,
  fundingEmbed,
  orderBookEmbed,
  positionsEmbed,
  priceEmbed,
} from './embeds.js';
import type { AlertDirection } from './types.js';

export const commandBuilders = [
  new SlashCommandBuilder()
    .setName('price')
    .setDescription('Compare a live price across 10 exchanges')
    .addStringOption((o) => o.setName('symbol').setDescription('Base asset, e.g. BTC').setRequired(true)),
  new SlashCommandBuilder()
    .setName('funding')
    .setDescription('Live Hyperliquid perpetual funding rates')
    .addStringOption((o) => o.setName('coins').setDescription('Comma separated coins, e.g. BTC,ETH,SOL')),
  new SlashCommandBuilder()
    .setName('orderbook')
    .setDescription('Live Hyperliquid L2 order book depth')
    .addStringOption((o) => o.setName('coin').setDescription('Coin, e.g. ETH').setRequired(true))
    .addIntegerOption((o) => o.setName('levels').setDescription('Levels per side (1-20)').setMinValue(1).setMaxValue(20)),
  new SlashCommandBuilder()
    .setName('positions')
    .setDescription('Public Hyperliquid wallet positions')
    .addStringOption((o) => o.setName('address').setDescription('0x wallet address').setRequired(true)),
  new SlashCommandBuilder()
    .setName('alert')
    .setDescription('Create a live Hyperliquid price alert in this channel')
    .addStringOption((o) => o.setName('coin').setDescription('Coin, e.g. BTC').setRequired(true))
    .addStringOption((o) =>
      o
        .setName('direction')
        .setDescription('Trigger when price goes above or below')
        .setRequired(true)
        .addChoices({ name: 'above', value: 'above' }, { name: 'below', value: 'below' }),
    )
    .addNumberOption((o) => o.setName('price').setDescription('Target price').setRequired(true).setMinValue(0)),
  new SlashCommandBuilder().setName('alerts').setDescription('List active price alerts in this channel'),
  new SlashCommandBuilder()
    .setName('unalert')
    .setDescription('Remove a price alert')
    .addStringOption((o) => o.setName('id').setDescription('Alert id, e.g. A1').setRequired(true)),
  new SlashCommandBuilder().setName('exchanges').setDescription('List supported exchanges and Siebly SDK packages'),
];

export function commandJson(): RESTPostAPIChatInputApplicationCommandsJSONBody[] {
  return commandBuilders.map((b) => b.toJSON());
}

function isDirection(value: string): value is AlertDirection {
  return value === 'above' || value === 'below';
}

export async function handleCommand(
  interaction: ChatInputCommandInteraction,
  watcher: HyperliquidAlertWatcher,
): Promise<void> {
  switch (interaction.commandName) {
    case 'price': {
      await interaction.deferReply();
      const result = await compareTickers(interaction.options.getString('symbol', true));
      await interaction.editReply({ embeds: [priceEmbed(result)] });
      return;
    }
    case 'funding': {
      await interaction.deferReply();
      const raw = interaction.options.getString('coins');
      const coins = raw ? raw.split(/[\s,]+/).filter(Boolean) : undefined;
      const rows = await fetchHyperliquidFunding(coins, 12);
      await interaction.editReply({ embeds: [fundingEmbed(rows)] });
      return;
    }
    case 'orderbook': {
      await interaction.deferReply();
      const levels = interaction.options.getInteger('levels') ?? 10;
      const book = await fetchExchangeOrderBook('hyperliquid', interaction.options.getString('coin', true), levels);
      await interaction.editReply({ embeds: [orderBookEmbed(book)] });
      return;
    }
    case 'positions': {
      const address = interaction.options.getString('address', true).trim();
      if (!isValidEvmAddress(address)) {
        await interaction.reply({ content: 'Please provide a valid 0x address.', ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const wallet = await fetchHyperliquidWallet(address);
      await interaction.editReply({ embeds: [positionsEmbed(wallet)] });
      return;
    }
    case 'alert': {
      const direction = interaction.options.getString('direction', true);
      if (!isDirection(direction)) {
        await interaction.reply({ content: 'Direction must be above or below.', ephemeral: true });
        return;
      }
      const alert = await watcher.addAlert(
        interaction.channelId,
        interaction.options.getString('coin', true),
        direction,
        interaction.options.getNumber('price', true),
      );
      await interaction.reply(`Alert \`${alert.id}\` set: ${alert.coin} ${alert.direction} ${alert.targetPrice}`);
      return;
    }
    case 'alerts': {
      await interaction.reply({ embeds: [alertsEmbed(watcher.listAlerts(interaction.channelId))] });
      return;
    }
    case 'unalert': {
      const id = interaction.options.getString('id', true).trim().toUpperCase();
      const removed = watcher.removeAlert(id, interaction.channelId);
      await interaction.reply(removed ? `Removed alert \`${id}\`.` : `No alert \`${id}\` in this channel.`);
      return;
    }
    case 'exchanges': {
      await interaction.reply({ embeds: [exchangesEmbed()] });
      return;
    }
    default:
      await interaction.reply({ content: 'Unknown command.', ephemeral: true });
  }
}
