// Namespace for all Picka-Picka data on the Gun network.
export const ROOT = 'picka-picka-v2';

// Your own relay server (see relay/README.md). Paste its URL here, ending in /gun,
// for example: 'https://picka-picka-relay.onrender.com/gun'
export const PRIMARY_RELAY = 'https://picka-picka-relay.onrender.com/gun';

// Free community relays (github.com/amark/gun/wiki/volunteer.dht) used as backups.
// They come and go, so the primary relay above is what makes game night reliable.
const COMMUNITY = [
  'https://gun.o8.is/gun',
  'https://relay.peer.ooo/gun',
  'https://gun.defucc.me/gun',
  'https://shogun-relay.scobrudot.dev/gun',
];

// How often an open app pings the primary relay so Render's free plan doesn't put it to sleep.
export const KEEP_AWAKE_MS = 10 * 60 * 1000;

export const DEFAULT_PEERS = [PRIMARY_RELAY, ...COMMUNITY].filter(Boolean);
