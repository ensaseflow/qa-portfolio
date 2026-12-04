const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const mode = process.argv[2];
const dir = path.resolve('evidence', mode);
process.env.QA_RUN_MODE = mode;
process.env.QA_DEMO_BUG = mode === 'buggy' ? '1' : '0';
process.env.QA_PORT = process.env.QA_PORT || '4178';
process.env.TESTPLANE_BROWSERS_PATH ||= path.resolve('.browser-cache');
const baseUrl = `http://127.0.0.1:${process.env.QA_PORT}`;

async function diagnostics() {
  const steps = [];
  async function request(label, route, opts) {
    const response = await fetch(baseUrl + route, opts);
    const payload = await response.json();
    steps.push({ label, method: opts?.method || 'GET', route, status: response.status, body: payload,
      setCookie: response.headers.has('set-cookie') ? response.headers.get('set-cookie').replace(/qa_demo_session=[^;]*/, 'qa_demo_session=[redacted]') : null });
    return response;
  }
  await request('Before login', '/api/me');
  const login = await request('Login', '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'qa@example.test', password: 'DemoPass123!' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  await request('Authenticated', '/api/me', { headers: { Cookie: cookie } });
  await request('Logout', '/api/logout', { method: 'POST', headers: { Cookie: cookie } });
  await request('Replay old cookie after logout', '/api/me', { headers: { Cookie: cookie } });
  await request('No cookie after logout', '/api/me');
  const finalStatus = steps[4].status;
  fs.writeFileSync(path.join(dir, 'api-diagnostics.json'), JSON.stringify({ mode, steps, expectedReplayStatus: 401,
    actualReplayStatus: finalStatus, passed: finalStatus === 401, cookieValuesRedacted: true }, null, 2));
  console.log(`API replay after logout: HTTP ${finalStatus}; expected HTTP 401`);
}

(async () => {
  fs.mkdirSync(dir, { recursive: true });
  let server, driver;
  const result = { mode, startedAt: new Date().toISOString(), environment: { node: process.version,
    testplane: '9.7.5', typescript: '5.9.3', platform: os.platform(), arch: os.arch(), viewport: '390x844', realDevice: false }, passed: 0, failed: 0, tests: [] };
  try {
    try { await fetch(baseUrl + '/api/health', { signal: AbortSignal.timeout(300) }); throw new Error(`Port ${process.env.QA_PORT} is occupied. Set QA_PORT to a free port.`); }
    catch (err) { if (err.message.includes('occupied')) throw err; }
    server = spawn(process.execPath, ['server.cjs'], { env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    server.stdout.on('data', data => process.stdout.write(data));
    server.stderr.on('data', data => process.stderr.write(data));
    let ready = false;
    for (let i = 0; i < 50; i++) {
      try { const health = await fetch(baseUrl + '/api/health'); if (health.ok) { ready = true; break; } } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready) throw new Error('Demo server did not start');
    await diagnostics();
    driver = await require('./local-driver.cjs')();
    process.env.QA_GRID_URL = driver.gridUrl;
    process.env.QA_CHROME_BINARY = driver.binary;
    result.environment.chrome = driver.chromeVersion;
    result.environment.chromeDriver = driver.driverVersion;
    const Testplane = require('testplane').default;
    const runner = await Testplane.create(path.resolve('testplane.config.cjs'));
    runner.on(runner.events.TEST_PASS, test => {
      result.passed++; result.tests.push({ title: test.fullTitle(), status: 'passed' });
    });
    runner.on(runner.events.TEST_FAIL, test => {
      result.failed++; result.tests.push({ title: test.fullTitle(), status: 'failed', error: test.err?.message || test.error?.message || 'Assertion failed' });
    });
    const success = await runner.run(['tests/auth.testplane.ts']);
    process.exitCode = success ? 0 : 1;
  } catch (err) { result.infrastructureError = err.message; console.error(err.stack); process.exitCode = 1; }
  finally {
    if (server && server.exitCode === null) { server.kill('SIGTERM'); await once(server, 'exit'); }
    if (driver?.child && driver.child.exitCode === null) { driver.child.kill('SIGTERM'); await once(driver.child, 'exit'); }
    result.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(result, null, 2));
    console.log(`RESULT ${mode}: ${result.passed} passed, ${result.failed} failed`);
  }
})().catch(err => { console.error(err.message); process.exitCode = 1; });
