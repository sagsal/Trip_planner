// Creates the iPhone app's signing files for one build, using the App Store Connect API key:
// an Apple Distribution certificate and an App Store provisioning profile for org.tripshare.app.
// Old ones made by this script are removed first, so Apple's limits are never reached.
// Writes mobile/credentials.json + mobile/credentials/* (never committed). Prints no secrets.
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const { ASC_KEY_PATH, BUNDLE_ID = 'org.tripshare.app' } = process.env;
const ASC_KEY_ID = (process.env.ASC_KEY_ID || '').trim();
const ASC_ISSUER_ID = (process.env.ASC_ISSUER_ID || '').trim();
const OUT = 'mobile/credentials';
const PROFILE_PREFIX = 'tripshare-ci';

const b64url = (b) => Buffer.from(b).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: ASC_ISSUER_ID, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' }));
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: fs.readFileSync(ASC_KEY_PATH, 'utf8'), dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${b64url(sig)}`;
}
async function api(path, method = 'GET', body) {
  const res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return {};
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} → ${res.status}: ${(data.errors || []).map((e) => e.detail || e.title).join('; ')}`);
  return data;
}

fs.mkdirSync(OUT, { recursive: true });

// 1. The app's identifier, with push notifications enabled (the notifications library asks for it)
const ids = await api(`/v1/bundleIds?filter[identifier]=${encodeURIComponent(BUNDLE_ID)}&limit=20`);
const bundle = ids.data.find((b) => b.attributes.identifier === BUNDLE_ID);
if (!bundle) throw new Error(`Bundle ID ${BUNDLE_ID} is not registered in the Apple Developer account`);
console.log('Bundle ID found');
const caps = await api(`/v1/bundleIds/${bundle.id}/bundleIdCapabilities`);
if (!caps.data.some((c) => c.attributes.capabilityType === 'PUSH_NOTIFICATIONS')) {
  await api('/v1/bundleIdCapabilities', 'POST', {
    data: { type: 'bundleIdCapabilities', attributes: { capabilityType: 'PUSH_NOTIFICATIONS' }, relationships: { bundleId: { data: { type: 'bundleIds', id: bundle.id } } } },
  });
  console.log('Push notifications capability enabled');
}

// 2. Remove this script's old profiles, and old distribution certificates if Apple's limit is near
const profiles = await api(`/v1/profiles?filter[name]=${PROFILE_PREFIX}&limit=50`);
for (const p of profiles.data.filter((p) => p.attributes.name.startsWith(PROFILE_PREFIX))) await api(`/v1/profiles/${p.id}`, 'DELETE');
const certs = await api('/v1/certificates?filter[certificateType]=DISTRIBUTION,IOS_DISTRIBUTION&limit=50');
const sorted = certs.data.sort((a, b) => (a.attributes.expirationDate || '').localeCompare(b.attributes.expirationDate || ''));
while (sorted.length >= 2) { const c = sorted.shift(); await api(`/v1/certificates/${c.id}`, 'DELETE'); console.log('Removed an old distribution certificate'); }

// 3. A new certificate from a fresh key
execFileSync('openssl', ['genrsa', '-out', `${OUT}/key.pem`, '2048'], { stdio: 'ignore' });
execFileSync('openssl', ['req', '-new', '-key', `${OUT}/key.pem`, '-subj', '/CN=tripshare/O=tripshare/C=CA', '-out', `${OUT}/req.csr`], { stdio: 'ignore' });
const csr = fs.readFileSync(`${OUT}/req.csr`, 'utf8');
const cert = await api('/v1/certificates', 'POST', { data: { type: 'certificates', attributes: { csrContent: csr, certificateType: 'DISTRIBUTION' } } });
fs.writeFileSync(`${OUT}/cert.der`, Buffer.from(cert.data.attributes.certificateContent, 'base64'));
execFileSync('openssl', ['x509', '-inform', 'DER', '-in', `${OUT}/cert.der`, '-out', `${OUT}/cert.pem`]);
const password = crypto.randomBytes(18).toString('base64url');
execFileSync('openssl', ['pkcs12', '-export', '-inkey', `${OUT}/key.pem`, '-in', `${OUT}/cert.pem`, '-out', `${OUT}/dist.p12`,
  '-passout', `pass:${password}`, '-certpbe', 'PBE-SHA1-3DES', '-keypbe', 'PBE-SHA1-3DES', '-macalg', 'sha1']);
console.log('Distribution certificate created');

// 4. An App Store provisioning profile for the app with that certificate
const prof = await api('/v1/profiles', 'POST', {
  data: {
    type: 'profiles',
    attributes: { name: `${PROFILE_PREFIX} ${new Date().toISOString().slice(0, 16)}`, profileType: 'IOS_APP_STORE' },
    relationships: { bundleId: { data: { type: 'bundleIds', id: bundle.id } }, certificates: { data: [{ type: 'certificates', id: cert.data.id }] } },
  },
});
fs.writeFileSync(`${OUT}/profile.mobileprovision`, Buffer.from(prof.data.attributes.profileContent, 'base64'));
console.log('Provisioning profile created');

fs.writeFileSync('mobile/credentials.json', JSON.stringify({
  ios: { provisioningProfilePath: 'credentials/profile.mobileprovision', distributionCertificate: { path: 'credentials/dist.p12', password } },
}, null, 2));
for (const f of ['key.pem', 'req.csr', 'cert.der', 'cert.pem']) fs.rmSync(`${OUT}/${f}`, { force: true });
console.log('Signing files ready');
