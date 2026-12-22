import { readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, Events, GatewayIntentBits } from 'discord.js';
import { handleCommand } from './commands.js';
import { triggeredEmbed } from './embeds.js';
import { HyperliquidAlertWatcher } from './hyperliquid.js';

export * from './analytics.js';
export * from './clients.js';
export * from './commands.js';
export * from './embeds.js';
export * from './exchanges.js';
export * from './hyperliquid.js';
export * from './types.js';
export * from './validation.js';

export interface DiscordBotOptions {
  token: string;
  testnet?: boolean;
}

export interface RunningDiscordBot {
  client: Client;
  watcher: HyperliquidAlertWatcher;
  stop: () => Promise<void>;
}

function readPackageVersion(): string {
  try {
    const dir = dirname(fileURLToPath(import.meta.url));
    const raw = readFileSync(resolve(dir, '..', 'package.json'), 'utf8');
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export function formatUsage(): string {
  return [
    'crypto-discord-bot - TypeScript discord.js v14 bot for Hyperliquid & 10 crypto exchanges',
    '',
    'Usage:',
    '  node dist/index.js [--testnet] [--help] [--version]',
    '',
    'Environment variables:',
    '  DISCORD_TOKEN       Discord bot token (required to start the bot)',
    '  DISCORD_CLIENT_ID   Application ID (used by npm run deploy-commands)',
    '  DISCORD_GUILD_ID    Optional guild ID for instant command registration',
    '',
    'Options:',
    '  --testnet           Use Hyperliquid testnet for funding, wallets, and alerts',
    '  -h, --help          Show this help message and exit',
    '  -v, --version       Print package version and exit',
  ].join('\n');
}

export interface ParsedCliArgs {
  help: boolean;
  version: boolean;
  testnet: boolean;
}

export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  const out: ParsedCliArgs = { help: false, version: false, testnet: false };
  for (const arg of argv) {
    if (arg === '-h' || arg === '--help') {
      out.help = true;
    } else if (arg === '-v' || arg === '--version') {
      out.version = true;
    } else if (arg === '--testnet') {
      out.testnet = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return out;
}

export async function startDiscordBot(options: DiscordBotOptions): Promise<RunningDiscordBot> {
  if (!options.token || options.token.trim().length === 0) {
    throw new Error('DISCORD_TOKEN is required');
  }

  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  const watcher = new HyperliquidAlertWatcher({
    testnet: options.testnet,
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

  let stopped = false;
  const stop = async (): Promise<void> => {
    if (stopped) return;
    stopped = true;
    watcher.close();
    await client.destroy();
  };

  await client.login(options.token);
  return { client, watcher, stop };
}

async function runCli(): Promise<void> {
  let args: ParsedCliArgs;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(msg);
    console.error(formatUsage());
    process.exit(2);
  }

  if (args.help) {
    console.log(formatUsage());
    process.exit(0);
  }
  if (args.version) {
    console.log(readPackageVersion());
    process.exit(0);
  }

  const token = process.env.DISCORD_TOKEN;
  if (!token) {
    console.error('DISCORD_TOKEN is required');
    process.exit(1);
  }

  const running = await startDiscordBot({ token, testnet: args.testnet });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`Received ${signal}, shutting down`);
    await running.stop();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}

function isMainEntrypoint(): boolean {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainEntrypoint()) {
  void runCli();
}
