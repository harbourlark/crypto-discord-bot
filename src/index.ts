import { Client, Events, GatewayIntentBits } from 'discord.js';
import { handleCommand } from './commands.js';
import { triggeredEmbed } from './embeds.js';
import { HyperliquidAlertWatcher } from './hyperliquid.js';

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('DISCORD_TOKEN is required');
  process.exit(1);
}

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const watcher = new HyperliquidAlertWatcher({
  onTrigger: async (alert) => {
    const channel = await client.channels.fetch(alert.channelId);
    if (channel?.isSendable()) {
      await channel.send({ embeds: [triggeredEmbed(alert)] });
    }
  },
  onError: (err) => console.error('Alert watcher error:', err),
});

client.once(Events.ClientReady, (ready) => {
  console.log(`Logged in as ${ready.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  try {
    await handleCommand(interaction, watcher);
  } catch (err) {
    console.error(`/${interaction.commandName} failed:`, err);
    const content = 'Something went wrong fetching that data. Please try again shortly.';
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ content, embeds: [] }).catch(() => undefined);
    } else {
      await interaction.reply({ content, ephemeral: true }).catch(() => undefined);
    }
  }
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down`);
  watcher.close();
  await client.destroy();
  process.exit(0);
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await client.login(token);
