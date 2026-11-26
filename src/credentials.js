// Credential and feature-flag helpers. Kept separate from the MCP wiring so
// they can be tested without starting a server or touching a real keychain.

export const KEYCHAIN_SERVICE = 'daisyfamily-mcp';

// Keychain entries are keyed by host and username, so one computer can hold
// passwords for several DaisyFamily instances.
export function keychainAccount(host, username) {
  return `${username}@${host}`;
}

// Loaded lazily so a missing native binary only matters when the keychain is
// actually used.
export async function loadKeyring() {
  const { Entry } = await import('@napi-rs/keyring');
  return Entry;
}

// DAISY_PASSWORD wins when set; otherwise the password is read from the OS
// keychain (macOS Keychain, Windows Credential Manager, Linux Secret Service).
export async function resolvePassword({ env, host, getEntry = loadKeyring }) {
  if (env.DAISY_PASSWORD) return { password: env.DAISY_PASSWORD, source: 'env' };
  const username = env.DAISY_USERNAME;
  if (!username) throw new Error('Set DAISY_USERNAME in .env or the environment.');
  let password;
  try {
    const Entry = await getEntry();
    password = new Entry(KEYCHAIN_SERVICE, keychainAccount(host, username)).getPassword();
  } catch (error) {
    throw new Error(`No DAISY_PASSWORD is set and the OS keychain could not be read (${error.message}). Run "npm run set-password" or set DAISY_PASSWORD.`);
  }
  if (!password) throw new Error(`No DAISY_PASSWORD is set and no password for ${keychainAccount(host, username)} is in the OS keychain. Run "npm run set-password".`);
  return { password, source: 'keychain' };
}

// Booking tools change daycare records, so they exist only when explicitly
// enabled. Anything other than a clear yes keeps them off.
export function bookingEnabled(env) {
  return ['1', 'true', 'yes', 'on'].includes(String(env.DAISY_ENABLE_BOOKING ?? '').trim().toLowerCase());
}
