/*
 * 稻妻 · 烟火疾行 —— 账号与排行榜服务器（零依赖，Node 22.5+ 内置 SQLite）
 * 运行：node server.js   （默认 8080 端口，同时托管游戏静态文件）
 * 接口：/api/register /api/login /api/logout /api/me /api/runs /api/leaderboard
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
let DatabaseSync;
try {
  DatabaseSync = require('node:sqlite').DatabaseSync;
} catch (e) {
  console.error('当前 Node 版本不支持内置 sqlite（需要 Node 24 以上）。当前版本：' + process.version);
  console.error('请升级 Node，或在平台上把 NODE_VERSION 设为 24.x 后重新部署。');
  process.exit(1);
}

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 8080);
const dataDir = path.join(ROOT, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'inazuma.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone TEXT NOT NULL UNIQUE,
    pass_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    nickname TEXT NOT NULL,
    avatar TEXT NOT NULL DEFAULT 'yoimiya',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    distance INTEGER NOT NULL,
    mora INTEGER NOT NULL,
    score INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_runs_user ON runs(user_id);
  CREATE INDEX IF NOT EXISTS idx_runs_score ON runs(score);
`);

/* ---------------- 工具 ---------------- */
function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 32).toString('hex');
}
function publicUser(u) {
  return { id: u.id, phone: u.phone.replace(/^(\d{3})\d{4}(\d{4})$/, '$1****$2'), nickname: u.nickname, avatar: u.avatar };
}
function authUser(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!token) return null;
  const row = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(token);
  return row || null;
}
function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}
function readBody(req) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (c) {
      size += c.length;
      if (size > 32768) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', function () {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { resolve({}); }
    });
    req.on('error', reject);
  });
}
function bad(res, msg) { send(res, 200, { ok: false, error: msg }); }

/* ---------------- API ---------------- */
async function handleApi(req, res, url) {
  const route = url.pathname;

  if (req.method === 'POST' && route === '/api/register') {
    const b = await readBody(req);
    const phone = String(b.phone || '').trim();
    const password = String(b.password || '');
    const nickname = String(b.nickname || '').trim().slice(0, 12) || ('旅人' + phone.slice(-4));
    if (!/^1[3-9]\d{9}$/.test(phone)) return bad(res, '请输入 11 位大陆手机号');
    if (password.length < 6 || password.length > 32) return bad(res, '密码需要 6-32 位');
    if (db.prepare('SELECT id FROM users WHERE phone = ?').get(phone)) return bad(res, '该手机号已注册，请直接登录');
    const salt = crypto.randomBytes(16).toString('hex');
    const info = db.prepare('INSERT INTO users (phone, pass_hash, salt, nickname, avatar, created_at) VALUES (?,?,?,?,?,?)')
      .run(phone, hashPassword(password, salt), salt, nickname, 'yoimiya', Date.now());
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, info.lastInsertRowid, Date.now());
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    return send(res, 200, { ok: true, token: token, user: publicUser(u) });
  }

  if (req.method === 'POST' && route === '/api/login') {
    const b = await readBody(req);
    const phone = String(b.phone || '').trim();
    const password = String(b.password || '');
    const u = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
    if (!u) return bad(res, '手机号未注册');
    const hash = hashPassword(password, u.salt);
    const a = Buffer.from(hash, 'hex');
    const c = Buffer.from(u.pass_hash, 'hex');
    if (a.length !== c.length || !crypto.timingSafeEqual(a, c)) return bad(res, '密码不正确');
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, u.id, Date.now());
    return send(res, 200, { ok: true, token: token, user: publicUser(u) });
  }

  if (req.method === 'POST' && route === '/api/logout') {
    const h = req.headers.authorization || '';
    if (h.startsWith('Bearer ')) db.prepare('DELETE FROM sessions WHERE token = ?').run(h.slice(7));
    return send(res, 200, { ok: true });
  }

  if (route === '/api/me' && req.method === 'GET') {
    const u = authUser(req);
    if (!u) return send(res, 401, { ok: false, error: '未登录' });
    const best = db.prepare('SELECT MAX(distance) AS d, MAX(score) AS s, COALESCE(SUM(mora),0) AS m, COUNT(*) AS n FROM runs WHERE user_id = ?').get(u.id);
    return send(res, 200, { ok: true, user: publicUser(u), stats: { distance: best.d || 0, score: best.s || 0, mora: best.m || 0, runs: best.n || 0 } });
  }

  if (route === '/api/me' && req.method === 'POST') {
    const u = authUser(req);
    if (!u) return send(res, 401, { ok: false, error: '未登录' });
    const b = await readBody(req);
    const nickname = String(b.nickname || '').trim().slice(0, 12);
    const avatar = String(b.avatar || '').trim().slice(0, 24);
    if (!nickname) return bad(res, '昵称不能为空');
    if (!/^[a-z0-9_]+$/.test(avatar)) return bad(res, '头像不合法');
    db.prepare('UPDATE users SET nickname = ?, avatar = ? WHERE id = ?').run(nickname, avatar, u.id);
    const nu = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
    return send(res, 200, { ok: true, user: publicUser(nu) });
  }

  if (req.method === 'POST' && route === '/api/runs') {
    const u = authUser(req);
    if (!u) return send(res, 401, { ok: false, error: '未登录' });
    const b = await readBody(req);
    const distance = Math.max(0, Math.min(200000, Math.floor(Number(b.distance) || 0)));
    const mora = Math.max(0, Math.min(200000, Math.floor(Number(b.mora) || 0)));
    if (distance <= 0) return bad(res, '成绩无效');
    const score = distance + mora * 10;
    db.prepare('INSERT INTO runs (user_id, distance, mora, score, created_at) VALUES (?,?,?,?,?)')
      .run(u.id, distance, mora, score, Date.now());
    return send(res, 200, { ok: true, score: score });
  }

  if (req.method === 'GET' && route === '/api/leaderboard') {
    const type = url.searchParams.get('type') === 'mora' ? 'mora' : 'speed';
    let rows;
    if (type === 'speed') {
      rows = db.prepare(`
        SELECT u.nickname, u.avatar, u.id, MAX(r.distance) AS distance, MAX(r.score) AS score, COUNT(*) AS runs
        FROM runs r JOIN users u ON u.id = r.user_id
        GROUP BY r.user_id ORDER BY distance DESC, score DESC LIMIT 50`).all();
    } else {
      rows = db.prepare(`
        SELECT u.nickname, u.avatar, u.id, COALESCE(SUM(r.mora),0) AS mora, COUNT(*) AS runs, MAX(r.distance) AS distance
        FROM runs r JOIN users u ON u.id = r.user_id
        GROUP BY r.user_id ORDER BY mora DESC, distance DESC LIMIT 50`).all();
    }
    const me = authUser(req);
    return send(res, 200, {
      ok: true, type: type, meId: me ? me.id : 0,
      list: rows.map(function (r, i) {
        return {
          rank: i + 1, id: r.id, nickname: r.nickname, avatar: r.avatar,
          distance: r.distance || 0, score: r.score || 0, mora: r.mora || 0, runs: r.runs || 0
        };
      })
    });
  }

  return send(res, 404, { ok: false, error: '接口不存在' });
}

/* ---------------- 静态文件（白名单） ---------------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.bmp': 'image/bmp', '.pmx': 'application/octet-stream',
  '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon', '.svg': 'image/svg+xml'
};
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/' || p === '') p = '/index.html';
  if (!(p === '/index.html' || /^\/(js|vendor|assets)\//.test(p))) {
    res.writeHead(404); return res.end('not found');
  }
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, function (err, data) {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(function (req, res) {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization'
    });
    return res.end();
  }
  if (url.pathname.startsWith('/api/')) {
    handleApi(req, res, url).catch(function (e) {
      console.error(e);
      send(res, 500, { ok: false, error: '服务器错误' });
    });
  } else {
    serveStatic(req, res, url);
  }
});

server.listen(PORT, '0.0.0.0', function () {
  const nets = os.networkInterfaces();
  const ips = [];
  Object.keys(nets).forEach(function (k) {
    (nets[k] || []).forEach(function (n) {
      if (n.family === 'IPv4' && !n.internal) ips.push(n.address);
    });
  });
  console.log('稻妻·烟火疾行 账号与排行榜服务器已启动');
  console.log('电脑本机: http://localhost:' + PORT);
  ips.forEach(function (ip) { console.log('手机访问(同一Wi-Fi): http://' + ip + ':' + PORT); });
  console.log('数据库: data/inazuma.db');
});
