import { REST, Routes } from 'discord.js';
import { commandJson } from './commands.js';

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const guildId = process.env.DISCORD_GUILD_ID;

if (!token || !clientId) {
  console.error('DISCORD_TOKEN and DISCORD_CLIENT_ID are required');
  process.exit(1);
}

const rest = new REST().setToken(token);
const body = commandJson();
const route = guildId ? Routes.applicationGuildCommands(clientId, guildId) : Routes.applicationCommands(clientId);

await rest.put(route, { body });
console.log(`Registered ${body.length} commands ${guildId ? `in guild ${guildId}` : 'globally'}`);
