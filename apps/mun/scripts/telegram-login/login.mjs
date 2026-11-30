// One-time login for the Telegram server sender (supabase/functions/telegram-send).
//
// Run on your own computer, with the TuronMUN phone nearby:
//   cd apps/mun/scripts/telegram-login
//   npm install
//   npm run login
//
// It asks for api_id and api_hash (my.telegram.org → API development tools,
// signed in as the TuronMUN account), the phone number, the code Telegram
// sends, and the 2-step password if there is one. Then it prints the session
// string. Put the three values in Supabase → Edge Functions → Secrets:
//   TG_API_ID, TG_API_HASH, TG_SESSION
//
// The session string is a full login to the account: never put it in chat,
// the repo or a message. To switch the sender off for good, end the
// "Turon admin sender" session in Telegram → Settings → Devices.

import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { TelegramClient } from 'telegram';
import { StringSession } from 'telegram/sessions/index.js';

// Must match DEVICE in supabase/functions/telegram-send/index.ts.
const DEVICE = { deviceModel: 'Turon admin sender', systemVersion: 'Supabase', appVersion: '1.0' };

const rl = readline.createInterface({ input: stdin, output: stdout });
const ask = async (q) => (await rl.question(q)).trim();

const apiId = Number(process.env.TG_API_ID || (await ask('api_id: ')));
const apiHash = process.env.TG_API_HASH || (await ask('api_hash: '));
if (!apiId || !apiHash) {
  console.error('api_id and api_hash are both needed.');
  process.exit(1);
}

const client = new TelegramClient(new StringSession(''), apiId, apiHash, { connectionRetries: 3, ...DEVICE });
client.setLogLevel('error');

try {
  await client.start({
    phoneNumber: () => ask('Phone number of the TuronMUN account (with +998…): '),
    phoneCode: () => ask('Code from Telegram: '),
    password: () => ask('2-step verification password (empty if none): '),
    onError: (e) => { console.error(`Telegram: ${e.message}`); return false; },
  });
  const me = await client.getMe();
  console.log(`\nLogged in as ${me.username ? '@' + me.username : me.firstName}.`);
  console.log('\nTG_SESSION (copy everything on the next line, keep it secret):\n');
  console.log(client.session.save());
  console.log('\nAdd TG_API_ID, TG_API_HASH and TG_SESSION in Supabase → Edge Functions → Secrets,');
  console.log('then switch the sender on in Admin → Telegram.');
} catch (e) {
  console.error(`Login failed: ${e.message}`);
  process.exitCode = 1;
} finally {
  rl.close();
  // Disconnect without logging out: the session must stay valid for the server.
  await client.disconnect();
  process.exit();
}
