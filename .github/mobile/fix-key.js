// Rebuilds the App Store Connect .p8 key from the ASC_KEY_P8 secret and writes /tmp/asc_key.p8.
// If the text was mangled in copying (e.g. read from a photo), it tries the likely corrections and only
// accepts one where the key's private half produces its own public half (a certain check).
// Prints the shape of what it found, never the key itself.
const crypto = require('crypto');
const fs = require('fs');
const raw = process.env.ASC_KEY_P8 || '';
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
// Key lines: drop any line mentioning BEGIN/END (whatever happened to its dashes), keep base64 characters
const lines = raw.split(/\r?\n/).filter((l) => !/BEGIN|END|PRIVATE|KEY/i.test(l)).map((l) => l.replace(/[^A-Za-z0-9+/=]/g, '')).filter(Boolean);
console.log('Key lines:', lines.map((l) => l.length).join(', '), '(Apple keys: 64, 64, 64, 8)');
const PREFIX = Buffer.from('308193020100301306072a8648ce3d020106082a8648ce3d030107047930770201010420', 'hex');
const MID = Buffer.from('a00a06082a8648ce3d030107a14403420004', 'hex');

function check(body) {
  const d = Buffer.from(body, 'base64');
  if (d.length !== 150) return null;
  PREFIX.copy(d, 0); MID.copy(d, 68); // standard parts are the same in every Apple key
  try {
    const e = crypto.createECDH('prime256v1');
    e.setPrivateKey(d.subarray(36, 68));
    if (!e.getPublicKey().equals(d.subarray(85, 150))) return null;
  } catch { return null; }
  return d;
}

let body = lines.join('');
let found = check(body);
let how = 'as pasted';
// Candidates: remove extra characters from lines that are too long
const variants = [];
if (body.length > 200) {
  const extra = body.length - 200;
  if (extra === 1) for (let i = 0; i < body.length; i++) variants.push(body.slice(0, i) + body.slice(i + 1));
} else if (body.length === 200) variants.push(body);
else if (body.length === 199) for (let i = 0; i <= body.length; i++) for (const c of B64) variants.push(body.slice(0, i) + c + body.slice(i));
// 1) length fixes alone
for (const v of variants) { if (found) break; const d = check(v); if (d) { found = d; how = 'after fixing a missing or extra character'; } }
// 2) length fix plus one misread character (only in the secret parts: characters 48-91 and 115-200)
const LOOKALIKE = { O: '0Q', 0: 'OQD', l: '1I', 1: 'lI', I: 'l1', S: '5', 5: 'S', B: '8', 8: 'B', Z: '2', 2: 'Z', G: '6', 6: 'G', g: '9q', 9: 'g', q: 'g9', u: 'v', v: 'u', rn: 'm', t: '+f', '+': 't', f: 't', '/': 'l1I', c: 'e', e: 'c', n: 'h', h: 'n', y: 'v', V: 'U', U: 'V', K: 'k', k: 'K', W: 'w', w: 'W', X: 'x', x: 'X', C: 'c', P: 'p', p: 'P', o: '0O', s: 'S', z: 'Z', j: 'J', J: 'j' };
const t0 = Date.now();
outer: for (const v of variants) {
  if (found) break;
  for (let i = 0; i < v.length; i++) {
    const alts = (LOOKALIKE[v[i]] || '') + B64;
    for (const c of alts) {
      if (c === v[i]) continue;
      const d = check(v.slice(0, i) + c + v.slice(i + 1));
      if (d) { found = d; how = 'after correcting a misread character'; break outer; }
    }
    if (Date.now() - t0 > 240000) break outer;
  }
}
if (!found) { console.log('Could not recover the key: it differs from the real one in more than a character or two. A new key, copied from the downloaded file, is needed.'); process.exit(1); }
console.log('Key verified', how);
const pem = '-----BEGIN PRIVATE KEY-----\n' + found.toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
fs.writeFileSync('/tmp/asc_key.p8', pem, { mode: 0o600 });
