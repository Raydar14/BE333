// Deploys dist/ to Firebase Hosting using a long-lived CI token, so the
// interactive `firebase login` never has to be refreshed.
// Token source (first found wins):
//   1. FIREBASE_TOKEN environment variable
//   2. .firebase-token file in the repo root (gitignored — never commit it)
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

let token = process.env.FIREBASE_TOKEN;
const tokenFile = path.join(__dirname, '..', '.firebase-token');
if (!token && fs.existsSync(tokenFile)) {
    token = fs.readFileSync(tokenFile, 'utf8').trim();
}

const args = ['deploy', '--only', 'hosting'];
if (token) {
    args.push('--token', token);
} else {
    console.log('No FIREBASE_TOKEN or .firebase-token found; using your interactive Firebase login.');
}

const result = spawnSync('firebase', args, { stdio: 'inherit', shell: true });
process.exit(result.status ?? 1);
