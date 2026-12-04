const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const { Browser, detectBrowserPlatform, resolveBuildId, install } = require('@puppeteer/browsers');

module.exports = async function localDriver() {
  const candidates = [process.env.QA_CHROME_BINARY,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium',
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google/Chrome/Application/chrome.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe')].filter(Boolean);
  const binary = candidates.find(file => fs.existsSync(file));
  if (!binary) throw new Error('Google Chrome not found. Install Chrome or set QA_CHROME_BINARY to its executable.');
  let version = process.env.QA_CHROME_VERSION;
  if (!version) version = execFileSync(binary, ['--version'], { encoding: 'utf8', timeout: 10000 }).match(/\d+\.\d+\.\d+\.\d+/)?.[0];
  if (!version) throw new Error('Cannot read Chrome version. Set QA_CHROME_VERSION explicitly.');
  const cacheDir = path.resolve('.browser-cache/standalone-drivers');
  const memoPath = path.join(cacheDir, 'matched-driver.json');
  let installed;
  if (fs.existsSync(memoPath)) {
    const memo = JSON.parse(fs.readFileSync(memoPath));
    if (memo.chromeVersion === version && fs.existsSync(memo.executablePath)) installed = memo;
  }
  if (!installed) {
    const platform = detectBrowserPlatform();
    const buildId = await resolveBuildId(Browser.CHROMEDRIVER, platform, version.split('.').slice(0, 3).join('.'));
    console.log(`Chrome ${version}; installing matching ChromeDriver ${buildId} (browser itself is not downloaded)`);
    const driver = await install({ browser: Browser.CHROMEDRIVER, buildId, platform, cacheDir });
    installed = { chromeVersion: version, driverVersion: buildId, executablePath: driver.executablePath };
    fs.writeFileSync(memoPath, JSON.stringify(installed, null, 2));
  }
  const port = await new Promise((resolve, reject) => {
    const listener = net.createServer(); listener.on('error', reject);
    listener.listen(0, '127.0.0.1', () => { const p = listener.address().port; listener.close(() => resolve(p)); });
  });
  const child = spawn(installed.executablePath, [`--port=${port}`, '--allowed-ips=127.0.0.1'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const gridUrl = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(gridUrl + '/status')).ok) return { child, gridUrl, binary, chromeVersion: version, driverVersion: installed.driverVersion }; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  child.kill('SIGTERM');
  throw new Error('ChromeDriver did not start');
};
