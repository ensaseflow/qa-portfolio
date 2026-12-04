const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const demoBug = process.env.QA_DEMO_BUG === '1';
const port = Number(process.env.QA_PORT || 4177);
const sessions = new Map();
const demoUser = { email: 'qa@example.test', name: 'Тестовый пользователь' };
const cookieName = 'qa_demo_session';

function send(res, status, payload, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(payload));
}
function sessionId(req) {
  return (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}
async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 4096) throw new Error('Body too large');
  }
  return JSON.parse(text || '{}');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return send(res, 200, { app: 'Pocket QA', version: '1.0.0', mode: demoBug ? 'buggy' : 'fixed' });
    }
    if (req.method === 'POST' && url.pathname === '/api/login') {
      const input = await body(req);
      if (input.email !== demoUser.email || input.password !== 'DemoPass123!') {
        return send(res, 401, { message: 'Неверный email или пароль.' });
      }
      const id = crypto.randomUUID();
      sessions.set(id, demoUser);
      return send(res, 200, { user: demoUser }, { 'Set-Cookie': `${cookieName}=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800` });
    }
    if (req.method === 'GET' && url.pathname === '/api/me') {
      const user = sessions.get(sessionId(req));
      return user ? send(res, 200, { user }) : send(res, 401, { message: 'Требуется вход.' });
    }
    if (req.method === 'POST' && url.pathname === '/api/logout') {
      // Controlled educational defect. The server acknowledges logout but keeps
      // both the session and cookie. Reloading the UI therefore restores access.
      if (demoBug) return send(res, 200, { ok: true });
      sessions.delete(sessionId(req));
      return send(res, 200, { ok: true }, { 'Set-Cookie': `${cookieName}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0` });
    }
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(fs.readFileSync(path.join(__dirname, 'public/index.html'), 'utf8').replaceAll('__MODE__', demoBug ? 'buggy' : 'fixed'));
    }
    return send(res, 404, { message: 'Не найдено.' });
  } catch {
    return send(res, 400, { message: 'Некорректный запрос.' });
  }
});

server.listen(port, '127.0.0.1', () => console.log(`Pocket QA 1.0.0 | ${demoBug ? 'buggy' : 'fixed'} | http://127.0.0.1:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
