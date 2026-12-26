// Both Capacitor targets share the mobile window.portal implementation.
const fs = require('fs');
const copyStudyVendor = require('./build-study-vendor');

const platform = process.argv[2] || 'android';
if (!['ios', 'android'].includes(platform)) throw new Error('Expected android or ios');
const core = require('@capacitor/core/package.json').version;
if (require(`@capacitor/${platform}/package.json`).version !== core) {
  throw new Error(`Capacitor ${platform} must match core ${core}`);
}

const FILES = ['app.js', 'login.css', 'layout.js', 'parse.js', 'app.css', 'liquid-glass.css', 'liquid-glass.js', 'i18n.js', 'logo.svg', 'icon.png', 'portal-android.js',
  'study-source.js', 'study.js',
  'gigachat-root.crt', 'practice-quiz.json', 'practice-quiz.js',
  'portal-quiz-copy.json', 'portal-quiz-source.js',
  'PRIVACY.md', 'PRIVACY.ru.md', 'NOTICE.md', 'LICENSE', 'LICENSE.ru.md', 'THIRD_PARTY_NOTICES.md'];

fs.rmSync('www', { recursive: true, force: true });
fs.mkdirSync('www');
for (const f of FILES) fs.copyFileSync(f, `www/${f}`);
copyStudyVendor('www/study-vendor');
const html = fs.readFileSync('index.html', 'utf8');
if (!html.includes('<script src="app.js">')) throw new Error('index.html: app.js script tag not found');
fs.writeFileSync('www/index.html', html.replace('<script src="app.js">', '<script src="portal-android.js"></script>\n  <script src="app.js">'));
