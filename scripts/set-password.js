// Stores the DaisyFamily password in the OS keychain so it doesn't have to sit
// in .env. Usage: npm run set-password            (store or replace)
//                 npm run set-password -- --delete (remove)
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
import { normalizeDaisyHost } from '../src/daisy.js';
import { KEYCHAIN_SERVICE, keychainAccount, loadKeyring } from '../src/credentials.js';

function promptHidden(question) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new Error('Run this in an interactive terminal so the password can be typed without echo.');
  return new Promise((resolve, reject) => {
    let value = '';
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    const done = (error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off('data', onData);
      stdout.write('\n');
      error ? reject(error) : resolve(value);
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return done();
        if (ch === '\u0003') return done(new Error('Cancelled.'));
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else if (ch >= ' ') value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

try {
  const username = process.env.DAISY_USERNAME;
  if (!username) throw new Error('Set DAISY_USERNAME (and DAISY_HOST) in .env first.');
  const host = normalizeDaisyHost(process.env.DAISY_HOST);
  const account = keychainAccount(host, username);
  const Entry = await loadKeyring();
  const entry = new Entry(KEYCHAIN_SERVICE, account);
  if (process.argv.includes('--delete')) {
    console.log(entry.deletePassword() ? `Removed the password for ${account} from the OS keychain.` : `No password for ${account} was stored.`);
  } else {
    const password = await promptHidden(`DaisyFamily password for ${account}: `);
    if (!password) throw new Error('No password entered; nothing was stored.');
    entry.setPassword(password);
    if (entry.getPassword() !== password) throw new Error('The keychain did not return the stored password.');
    console.log(`Stored in the OS keychain as "${KEYCHAIN_SERVICE}" / "${account}".`);
    if (process.env.DAISY_PASSWORD) console.log('Note: DAISY_PASSWORD is still set and takes precedence. Remove it from .env to use the keychain.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
