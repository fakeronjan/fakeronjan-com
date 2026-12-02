// Encrypt a locked page's body for the browser to unlock (same scheme as the Nielsongs statbook).
// Usage: PAGE_PW=... node tools/encrypt-page.js nielson-traitors
//   reads  src/_private/<name>.body.html  ->  writes src/data/<name>.enc.json  ({ html } inside, AES-256-GCM, PBKDF2-SHA256 310k)
//        PAGE_PW=... node tools/encrypt-page.js nielson-traitors --decrypt
//   rebuilds src/_private/<name>.body.html from the published .enc.json (the plaintext is gitignored, so this is the recovery path)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const name = process.argv[2], pw = process.env.PAGE_PW;
if (!name || !pw) throw new Error('usage: PAGE_PW=... node tools/encrypt-page.js <name>');
const root = path.join(__dirname, '..');
if (process.argv.includes('--decrypt')) {
  const e = JSON.parse(fs.readFileSync(path.join(root, 'src/data', name + '.enc.json'), 'utf8')), buf = Buffer.from(e.ct, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', crypto.pbkdf2Sync(pw, Buffer.from(e.salt, 'base64'), e.iter, 32, 'sha256'), Buffer.from(e.iv, 'base64'));
  d.setAuthTag(buf.subarray(-16));
  const { html } = JSON.parse(Buffer.concat([d.update(buf.subarray(0, -16)), d.final()]).toString());
  fs.mkdirSync(path.join(root, 'src/_private'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src/_private', name + '.body.html'), '<!-- Recovered from src/data/' + name + '.enc.json. Edit, then re-run without --decrypt. -->\n' + html);
  console.log('recovered src/_private/' + name + '.body.html'); process.exit(0);
}
const html = fs.readFileSync(path.join(root, 'src/_private', name + '.body.html'), 'utf8').replace(/^<!--[\s\S]*?-->\n/, '');
const ITER = 310000, salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
const key = crypto.pbkdf2Sync(pw, salt, ITER, 32, 'sha256');
const c = crypto.createCipheriv('aes-256-gcm', key, iv);
const ct = Buffer.concat([c.update(JSON.stringify({ html })), c.final(), c.getAuthTag()]);
fs.writeFileSync(path.join(root, 'src/data', name + '.enc.json'), JSON.stringify({ v: 1, iter: ITER, salt: salt.toString('base64'), iv: iv.toString('base64'), ct: ct.toString('base64') }));
console.log('wrote src/data/' + name + '.enc.json', ct.length, 'bytes');
