// Builds dist/demo.html: the whole site in one file, running on the in-browser
// demo API (public/demo-api.js) instead of the server. Run: npm run build:demo
const fs = require('node:fs');
const path = require('node:path');
const pub = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const safe = (js) => js.replace(/<\/script/gi, '<\\/script');
let html = pub('index.html')
  .replace('<link rel="stylesheet" href="/style.css">', () => `<style>\n${pub('style.css')}\n</style>`)
  .replace('<script src="/client.js"></script>', () => `<script>\n${safe(pub('demo-api.js'))}\n</script>\n<script>\n${safe(pub('client.js'))}\n</script>`)
  .replace('<title>Swapsy: trade clothes, not cash</title>', () => '<title>Swapsy clothing swap</title>\n<meta name="claude:search" content="A demo of a peer-to-peer clothing swap marketplace laid out like a resale fashion app: a feed of listings with brand and size filters, item pages with photo galleries, seller profiles with ratings and followers, private messages, saved items and a trade-offer inbox. People swap item for item and pay a flat $1 trade fee, totalled on an owner earnings page.">');
fs.mkdirSync(path.join(__dirname, '..', 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'dist', 'demo.html'), html);
console.log('wrote dist/demo.html', html.length, 'bytes');
