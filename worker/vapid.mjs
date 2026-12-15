// Makes the two notification keys for your Life worker. Run once on your PC:  node vapid.mjs
// Then paste them as secrets:  npx wrangler@4 secret put VAPID_PRIVATE   (the JSON line)
//                              npx wrangler@4 secret put VAPID_PUBLIC    (the short line)
// Keep VAPID_PRIVATE secret. Never commit it.
const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const jwk = await crypto.subtle.exportKey('jwk', k.privateKey);
const raw = new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey));
const b64u = a => Buffer.from(a).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
console.log('VAPID_PRIVATE:\n' + JSON.stringify(jwk) + '\n\nVAPID_PUBLIC:\n' + b64u(raw));
