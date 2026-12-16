// Debug helper for the web application.
//
// Opens the app with Playwright and records console messages, page errors,
// failed requests and HTTP errors, so a problem does not depend on screenshots.
//
// Usage (from the Ova-nequi directory):
//   node scripts/debug-webapp.cjs [url] [routes]
//   node scripts/debug-webapp.cjs http://localhost:8080 /,/login,/register
//
// It uses the Chromium downloaded by Playwright; set PW_CHANNEL=msedge or
// PW_CHANNEL=chrome to use the browser installed on the machine instead.
const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');

const baseUrl = process.argv[2] || 'http://localhost:8080';
const routes = (process.argv[3] || '/,/login,/register').split(',');
const outputDir = path.join(os.tmpdir(), 'ova-nequi-debug');
const channel = process.env.PW_CHANNEL;

(async () => {
    fs.mkdirSync(outputDir, { recursive: true });
    const browser = await chromium.launch(channel ? { channel } : {});
    const context = await browser.newContext({ viewport: { width: 1366, height: 900 } });
    const page = await context.newPage();
    const events = [];

    const record = (event) => {
        events.push({ at: new Date().toISOString(), ...event });
    };

    page.on('console', (msg) => {
        const level = msg.type();
        if (level === 'error' || level === 'warning') {
            record({ type: 'console', level, text: msg.text(), location: msg.location() });
        }
    });
    page.on('pageerror', (err) => record({ type: 'pageerror', text: err.message, stack: err.stack }));
    page.on('requestfailed', (req) => record({
        type: 'requestfailed', method: req.method(), url: req.url(), failure: req.failure() ? req.failure().errorText : ''
    }));
    page.on('response', (res) => {
        if (res.status() >= 400) {
            record({ type: 'http', status: res.status(), method: res.request().method(), url: res.url() });
        }
    });

    for (const route of routes) {
        const url = `${baseUrl}${route.startsWith('/') ? route : '/' + route}`;
        record({ type: 'navigation', url });
        try {
            await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
        } catch (error) {
            record({ type: 'navigation-error', url, text: error.message });
        }
        await page.waitForTimeout(1500);
    }

    await browser.close();

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const jsonPath = path.join(outputDir, `debug-${stamp}.json`);
    const txtPath = path.join(outputDir, `debug-${stamp}.txt`);
    fs.writeFileSync(jsonPath, JSON.stringify(events, null, 2));
    const text = events.map((e) => {
        switch (e.type) {
            case 'console': return `[${e.at}] CONSOLE ${e.level.toUpperCase()} ${e.text} (${e.location ? e.location.url + ':' + e.location.lineNumber : ''})`;
            case 'pageerror': return `[${e.at}] PAGE ERROR ${e.text}`;
            case 'requestfailed': return `[${e.at}] REQUEST FAILED ${e.method} ${e.url} (${e.failure})`;
            case 'http': return `[${e.at}] HTTP ${e.status} ${e.method} ${e.url}`;
            default: return `[${e.at}] ${e.type.toUpperCase()} ${e.url || e.text || ''}`;
        }
    }).join('\n');
    fs.writeFileSync(txtPath, text);

    const summary = {};
    for (const e of events) { summary[e.type] = (summary[e.type] || 0) + 1; }
    console.log(`Rutas visitadas: ${routes.join(', ')}`);
    console.log(`Eventos por tipo: ${JSON.stringify(summary)}`);
    console.log(`Detalle: ${txtPath}`);
    const problems = events.filter((e) => ['pageerror', 'requestfailed'].includes(e.type) || (e.type === 'console' && e.level === 'error') || (e.type === 'http' && e.status >= 500));
    console.log(`Problemas (${problems.length}):`);
    for (const p of problems.slice(0, 20)) {
        console.log(` - ${p.type}: ${(p.text || p.url || '').slice(0, 160)}${p.status ? ' [' + p.status + ']' : ''}`);
    }
})();
