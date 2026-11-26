import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { resolvePassword, bookingEnabled, keychainAccount, KEYCHAIN_SERVICE } from '../src/credentials.js';

function fakeKeyring(store) {
  const calls = [];
  const Entry = class { constructor(service, account) { calls.push([service, account]); this.key = `${service}/${account}`; } getPassword() { return store[this.key] ?? null; } };
  return { getEntry: async () => Entry, calls };
}

test('DAISY_PASSWORD takes precedence and the keychain is not touched', async () => {
  const { getEntry, calls } = fakeKeyring({});
  const result = await resolvePassword({ env: { DAISY_USERNAME: 'u', DAISY_PASSWORD: 'from-env' }, host: 'tuusula.daisyfamily.fi', getEntry });
  assert.deepEqual(result, { password: 'from-env', source: 'env' });
  assert.equal(calls.length, 0);
});
test('reads the password from the keychain keyed by username and host', async () => {
  const { getEntry, calls } = fakeKeyring({ [`${KEYCHAIN_SERVICE}/u@tuusula.daisyfamily.fi`]: 'from-keychain' });
  const result = await resolvePassword({ env: { DAISY_USERNAME: 'u' }, host: 'tuusula.daisyfamily.fi', getEntry });
  assert.deepEqual(result, { password: 'from-keychain', source: 'keychain' });
  assert.deepEqual(calls, [[KEYCHAIN_SERVICE, keychainAccount('tuusula.daisyfamily.fi', 'u')]]);
});
test('explains what to do when no password is available', async () => {
  const { getEntry } = fakeKeyring({});
  await assert.rejects(resolvePassword({ env: { DAISY_USERNAME: 'u' }, host: 'tuusula.daisyfamily.fi', getEntry }), /npm run set-password/);
  await assert.rejects(resolvePassword({ env: { DAISY_USERNAME: 'u' }, host: 'tuusula.daisyfamily.fi', getEntry: async () => { throw new Error('no secret service'); } }), /keychain could not be read \(no secret service\)/);
  await assert.rejects(resolvePassword({ env: {}, host: 'tuusula.daisyfamily.fi', getEntry }), /DAISY_USERNAME/);
});
test('booking is enabled only by an explicit yes', () => {
  for (const value of ['1', 'true', 'TRUE', ' yes ', 'on']) assert.equal(bookingEnabled({ DAISY_ENABLE_BOOKING: value }), true, value);
  for (const value of [undefined, '', '0', 'false', 'no', 'off', 'maybe']) assert.equal(bookingEnabled({ DAISY_ENABLE_BOOKING: value }), false, String(value));
});

async function listTools(extraEnv) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../src/index.js', import.meta.url))],
    env: { PATH: process.env.PATH, DAISY_USERNAME: 'test-user', DAISY_PASSWORD: 'test-password', DAISY_HOST: 'example', ...extraEnv },
    stderr: 'ignore'
  });
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(transport);
  try { return (await client.listTools()).tools.map(t => t.name).sort(); } finally { await client.close(); }
}
test('server exposes only read tools unless booking is enabled', async () => {
  const readOnly = await listTools({ DAISY_ENABLE_BOOKING: '' });
  assert.deepEqual(readOnly, ['get_bulletins', 'get_care_times', 'get_message_thread', 'list_messages', 'read_message_attachment']);
  const withBooking = await listTools({ DAISY_ENABLE_BOOKING: 'true' });
  assert.deepEqual(withBooking, [...readOnly, 'book_care_time', 'book_care_time_ranges'].sort());
});
