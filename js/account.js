/* 账号、个人资料与在线排行榜（疾行榜 / 财富榜） */
(function () {
  'use strict';
  const $ = function (id) { return document.getElementById(id); };

  // 预设头像：渐变底 + 一个字
  const AVATARS = [
    { id: 'yoimiya', ch: '宵', bg: 'linear-gradient(135deg,#ff9a5c,#e0567c)' },
    { id: 'sara', ch: '九', bg: 'linear-gradient(135deg,#6a7fd8,#3a3f7a)' },
    { id: 'raiden', ch: '雷', bg: 'linear-gradient(135deg,#a678f0,#5b3d99)' },
    { id: 'yae', ch: '八', bg: 'linear-gradient(135deg,#ff9ec7,#c85a92)' },
    { id: 'kazuha', ch: '枫', bg: 'linear-gradient(135deg,#f0b46a,#a8513c)' },
    { id: 'ayaka', ch: '雪', bg: 'linear-gradient(135deg,#9fd4ef,#5b86b8)' },
    { id: 'kokomi', ch: '心', bg: 'linear-gradient(135deg,#8fe0d8,#4d9bb0)' },
    { id: 'itto', ch: '斗', bg: 'linear-gradient(135deg,#e0a07a,#8c4a3a)' }
  ];
  function avatarOf(id) {
    for (let i = 0; i < AVATARS.length; i++) if (AVATARS[i].id === id) return AVATARS[i];
    return AVATARS[0];
  }
  function avatarHtml(id, cls) {
    const a = avatarOf(id);
    return '<span class="av ' + (cls || '') + '" style="background:' + a.bg + '">' + a.ch + '</span>';
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  const Account = {
    token: '',
    user: null,
    stats: null,
    online: true,
    boardType: 'speed',

    init: function () {
      try { this.token = localStorage.getItem('inazumaRun.token') || ''; } catch (e) { }
      const self = this;
      if (this.token) this.refreshMe();
      this.renderAccountChip();

      $('btnAccount').addEventListener('click', function () {
        if (self.user) self.openProfile(); else self.openAuth();
      });
      // 登录 / 注册
      $('btnAuthGo').addEventListener('click', function () { self.submitAuth(); });
      $('authSwitch').addEventListener('click', function () {
        self.authMode = self.authMode === 'register' ? 'login' : 'register';
        self.syncAuthMode();
      });
      $('authClose').addEventListener('click', function () { $('auth').classList.remove('show'); });
      // 资料
      $('profileClose').addEventListener('click', function () { $('profile').classList.remove('show'); });
      $('btnProfileSave').addEventListener('click', function () { self.saveProfile(); });
      $('btnLogout').addEventListener('click', function () { self.logout(); });
      // 榜单切换
      $('tabSpeed').addEventListener('click', function () { self.boardType = 'speed'; self.renderBoard(); });
      $('tabMora').addEventListener('click', function () { self.boardType = 'mora'; self.renderBoard(); });
      ['auth', 'profile'].forEach(function (id) {
        $(id).addEventListener('click', function (e) { if (e.target === $(id)) $(id).classList.remove('show'); });
      });
      this.authMode = 'login';
      this.syncAuthMode();
    },

    api: function (route, opts) {
      opts = opts || {};
      opts.headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      if (this.token) opts.headers.Authorization = 'Bearer ' + this.token;
      return fetch((window.INAZUMA_API || '') + '/api' + route, opts).then(function (r) {
        return r.json().catch(function () { return { ok: false, error: '服务异常' }; });
      });
    },

    refreshMe: function () {
      const self = this;
      return this.api('/me').then(function (r) {
        if (r.ok) {
          self.user = r.user;
          self.stats = r.stats;
          self.online = true;
        } else {
          self.user = null;
        }
        self.renderAccountChip();
        return r;
      }).catch(function () {
        self.online = false;
        self.renderAccountChip();
        return { ok: false };
      });
    },

    renderAccountChip: function () {
      const chip = $('btnAccount');
      if (this.user) {
        chip.innerHTML = avatarHtml(this.user.avatar) + '<span class="acc-name">' + esc(this.user.nickname) + '</span>';
        chip.classList.add('logged');
      } else {
        chip.innerHTML = '<span class="acc-name">登录 / 注册</span>';
        chip.classList.remove('logged');
      }
    },

    /* ---------- 登录 / 注册 ---------- */
    openAuth: function () {
      $('authMsg').textContent = '';
      $('auth').classList.add('show');
    },
    syncAuthMode: function () {
      const reg = this.authMode === 'register';
      $('authTitle').textContent = reg ? '注册新账号' : '手机号登录';
      $('nickRow').style.display = reg ? '' : 'none';
      $('btnAuthGo').textContent = reg ? '注册并登录' : '登 录';
      $('authSwitch').textContent = reg ? '已有账号？去登录' : '没有账号？立即注册';
      $('authMsg').textContent = '';
    },
    submitAuth: function () {
      const self = this;
      const phone = $('authPhone').value.trim();
      const password = $('authPass').value;
      const nickname = $('authNick').value.trim();
      if (!/^1[3-9]\d{9}$/.test(phone)) { $('authMsg').textContent = '请输入 11 位大陆手机号'; return; }
      if (password.length < 6) { $('authMsg').textContent = '密码至少 6 位'; return; }
      $('btnAuthGo').disabled = true;
      const route = this.authMode === 'register' ? '/register' : '/login';
      this.api(route, { method: 'POST', body: JSON.stringify({ phone: phone, password: password, nickname: nickname }) })
        .then(function (r) {
          $('btnAuthGo').disabled = false;
          if (!r.ok) { $('authMsg').textContent = r.error || '失败'; return; }
          self.token = r.token;
          try { localStorage.setItem('inazumaRun.token', r.token); } catch (e) { }
          self.user = r.user;
          self.online = true;
          $('auth').classList.remove('show');
          self.renderAccountChip();
          self.refreshMe();
        })
        .catch(function () {
          $('btnAuthGo').disabled = false;
          $('authMsg').textContent = '连不上服务器，请确认后端已启动';
        });
    },

    /* ---------- 个人资料 ---------- */
    openProfile: function () {
      const self = this;
      if (!this.user) return;
      $('profNick').value = this.user.nickname;
      $('profPhone').textContent = this.user.phone;
      const st = this.stats || { distance: 0, score: 0, mora: 0, runs: 0 };
      $('profStats').textContent = '最远 ' + st.distance + ' m · 最高 ' + st.score + ' 分 · 累计摩拉 ' + st.mora + ' · ' + st.runs + ' 局';
      let html = '';
      AVATARS.forEach(function (a) {
        html += '<span class="av pick' + (a.id === self.user.avatar ? ' on' : '') + '" data-av="' + a.id + '" style="background:' + a.bg + '">' + a.ch + '</span>';
      });
      $('avatarPick').innerHTML = html;
      Array.prototype.forEach.call($('avatarPick').children, function (el) {
        el.addEventListener('click', function () {
          Array.prototype.forEach.call($('avatarPick').children, function (x) { x.classList.remove('on'); });
          el.classList.add('on');
        });
      });
      $('profMsg').textContent = '';
      $('profile').classList.add('show');
    },
    saveProfile: function () {
      const self = this;
      const nickname = $('profNick').value.trim();
      const on = $('avatarPick').querySelector('.av.on');
      const avatar = on ? on.getAttribute('data-av') : 'yoimiya';
      if (!nickname) { $('profMsg').textContent = '昵称不能为空'; return; }
      this.api('/me', { method: 'POST', body: JSON.stringify({ nickname: nickname, avatar: avatar }) })
        .then(function (r) {
          if (!r.ok) { $('profMsg').textContent = r.error || '保存失败'; return; }
          self.user = r.user;
          self.renderAccountChip();
          $('profile').classList.remove('show');
        })
        .catch(function () { $('profMsg').textContent = '连不上服务器'; });
    },
    logout: function () {
      const self = this;
      this.api('/logout', { method: 'POST', body: '{}' }).catch(function () { });
      this.token = '';
      this.user = null;
      this.stats = null;
      try { localStorage.removeItem('inazumaRun.token'); } catch (e) { }
      this.renderAccountChip();
      $('profile').classList.remove('show');
    },

    /* ---------- 成绩上报 ---------- */
    submitRun: function (distance, mora) {
      const self = this;
      if (!this.token || !this.user || distance <= 0) return;
      this.api('/runs', { method: 'POST', body: JSON.stringify({ distance: distance, mora: mora }) })
        .then(function (r) { if (r.ok) self.refreshMe(); })
        .catch(function () { });
    },

    /* ---------- 在线排行榜 ---------- */
    renderBoard: function () {
      const self = this;
      $('tabSpeed').classList.toggle('on', this.boardType === 'speed');
      $('tabMora').classList.toggle('on', this.boardType === 'mora');
      const box = $('boardList');
      box.innerHTML = '<div class="board-empty">加载中…</div>';
      this.api('/leaderboard?type=' + this.boardType).then(function (r) {
        if (!r.ok || !r.list) { box.innerHTML = '<div class="board-empty">加载失败</div>'; return; }
        if (!r.list.length) {
          box.innerHTML = '<div class="board-empty">还没有成绩，登录后跑一局就能上榜</div>';
          return;
        }
        const isSpeed = self.boardType === 'speed';
        let html = '';
        r.list.forEach(function (it) {
          const mine = r.meId && it.id === r.meId;
          html += '<div class="board-row' + (mine ? ' mine' : '') + '">' +
            '<span class="rank r' + it.rank + '">' + it.rank + '</span>' +
            avatarHtml(it.avatar) +
            '<span class="bname">' + esc(it.nickname) + (mine ? '<i>我</i>' : '') + '</span>' +
            '<span class="sc">' + (isSpeed ? it.distance + ' m' : it.mora + ' 摩拉') + '</span>' +
            '<span class="ds">' + (isSpeed ? it.score + ' 分' : '最远 ' + it.distance + ' m') + '</span></div>';
        });
        box.innerHTML = html;
      }).catch(function () {
        box.innerHTML = '<div class="board-empty">排行榜服务未连接，请启动后端服务器</div>';
      });
    }
  };

  window.Account = Account;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { Account.init(); });
  } else {
    Account.init();
  }
})();
