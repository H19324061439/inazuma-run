/* =========================================================
   稻妻 · 烟火疾行  —  游戏主逻辑
   三车道无尽跑酷：跳跃 / 滑铲 / 收集摩拉 / 吸铁石 / 二级平台
   ========================================================= */
(function () {
  'use strict';
  const T = THREE;
  const IM = window.IM;
  const $ = function (id) { return document.getElementById(id); };
  const clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  const LANES = [-2.32, 0, 2.32];
  const PLATFORM_H = 1.32;

  const CFG = {
    startSpeed: 13.2,
    maxSpeed: 29,
    stageEvery: 240,
    stageStep: 1.55,
    gravity: -31,
    jumpV: 10.9,
    slideTime: 0.62,
    powerTime: 6,
    magnetTime: 7.5,
    magnetRange: 9.5,
    dashTime: 5,
    dashMul: 1.45,
    mora2Time: 9,
    chaserEscapeAt: 5,
    chaserStay: 4,
    catchThreshold: 2,
    catchDecay: 0.45
  };

  const OBSTACLES = {
    crate: { make: function () { return IM.props.crate(); }, halfW: 0.62, halfD: 0.5, kind: 'jump', clearance: 0.9, reason: '一头撞进了木箱' },
    beamSlide: { make: function () { return IM.props.beamSlide(); }, halfW: 1.16, halfD: 0.3, kind: 'slide', reason: '撞上了提灯横梁' },
    stoneLantern: { make: function () { return IM.props.stoneLantern(); }, halfW: 0.4, halfD: 0.4, kind: 'block', top: 1.6, reason: '撞上了石灯笼' },
    crystal: { make: function () { return IM.props.crystal(); }, halfW: 0.52, halfD: 0.46, kind: 'block', top: 1.25, reason: '被雷晶簇刺中' },
    fence: { make: function () { return IM.props.fence(); }, halfW: 0.8, halfD: 0.24, kind: 'jump', clearance: 1.16, reason: '撞上注连绳栅栏' },
    treeTrunk: { make: function () { return IM.props.treeTrunk(); }, halfW: 0.4, halfD: 0.4, kind: 'block', top: 2.4, reason: '撞上了樱树' },
    raidenWisp: { make: function () { return IM.props.raidenWisp(); }, halfW: 0.38, halfD: 0.38, kind: 'slide', reason: '被雷灵击中' }
  };

  /* =========================================================
     音频（合成音效 + 简易和风配乐）
     ========================================================= */
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
  const MELODY = [
    0, 4, 2, 4, 7, 4, 2, -1, 0, 2, 4, 7, 4, 2, 0, -1,
    0, 4, 7, 9, 7, 4, 2, -1, 4, 2, 4, 7, 9, 7, 4, -1
  ];
  const D4 = 293.66;

  function Sound() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    try { this.muted = localStorage.getItem('inazumaRun.muted') === '1'; } catch (e) { }
    this.musicTimer = null;
    this.step = 0;
    this.nextTime = 0;
  }
  Sound.prototype.ensure = function () {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
        const len = Math.floor(this.ctx.sampleRate * 1.2);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) { }
  };
  Sound.prototype.setMuted = function (m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
    try { localStorage.setItem('inazumaRun.muted', m ? '1' : '0'); } catch (e) { }
  };
  Sound.prototype.tone = function (freq, dur, type, vol, slideTo, delay, dest) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t0 + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g);
    g.connect(dest || this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  };
  Sound.prototype.noise = function (dur, vol, freq, delay, dest, q) {
    if (!this.ctx || !this.noiseBuf) return;
    const t0 = this.ctx.currentTime + (delay || 0);
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq || 800, t0);
    f.Q.value = q || 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(dest || this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  };
  Sound.prototype.coin = function () {
    this.tone(1175, 0.07, 'triangle', 0.11);
    this.tone(1760, 0.15, 'sine', 0.09, null, 0.05);
  };
  Sound.prototype.jump = function () { this.tone(320, 0.18, 'sine', 0.14, 760); };
  Sound.prototype.slide = function () {
    this.noise(0.22, 0.12, 1100, 0, null, 0.6);
    this.tone(210, 0.2, 'sine', 0.07, 90);
  };
  Sound.prototype.whoosh = function () { this.noise(0.13, 0.07, 2100, 0, null, 0.4); };
  Sound.prototype.hit = function () {
    this.noise(0.42, 0.26, 520, 0, null, 0.7);
    this.tone(150, 0.5, 'sawtooth', 0.16, 46);
  };
  Sound.prototype.bump = function () {
    this.noise(0.18, 0.2, 300, 0, null, 0.9);
    this.tone(126, 0.22, 'sawtooth', 0.11, 62);
  };
  Sound.prototype.boom = function () {
    this.noise(0.55, 0.1, 460, 0, null, 0.6);
    this.tone(150, 0.42, 'sine', 0.06, 60);
  };
  Sound.prototype.power = function () {
    [523, 659, 784, 1046].forEach(function (f, i) {
      this.tone(f, 0.18, 'triangle', 0.12, null, i * 0.06);
    }, this);
  };
  Sound.prototype.magnet = function () {
    [392, 587, 784].forEach(function (f, i) {
      this.tone(f, 0.22, 'triangle', 0.1, null, i * 0.08);
    }, this);
  };
  Sound.prototype.select = function () {
    this.tone(660, 0.1, 'triangle', 0.1);
    this.tone(988, 0.16, 'sine', 0.07, null, 0.06);
  };
  Sound.prototype.thunder = function () {
    this.noise(1.3, 0.18, 260, 0, null, 0.5);
    this.tone(58, 1.4, 'sine', 0.1, 40);
  };
  Sound.prototype.drum = function (t, vol) {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(220, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol || 0.22, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + 0.18);
    const o = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(92, t);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.14);
    og.gain.setValueAtTime(0.16, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(og); og.connect(this.master);
    o.start(t); o.stop(t + 0.2);
  };
  Sound.prototype.pluck = function (t, freq, dur, vol) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(2600, t);
    f.frequency.exponentialRampToValueAtTime(700, t + dur);
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, t);
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 2.01, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(this.master);
    o.start(t); o2.start(t);
    o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  };
  Sound.prototype.drone = function (t) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(73.42, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + 1.9);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 2);
  };
  Sound.prototype.playStep = function (i, t) {
    if (!this.ctx) return;
    if (i % 8 === 0) this.drone(t);
    if (i % 16 === 0 || i % 8 === 5) this.drum(t, 0.18);
    if (i % 8 === 4) this.drum(t, 0.09);
    const m = MELODY[i];
    if (m >= 0) {
      this.pluck(t, D4 * Math.pow(2, SCALE[m] / 12), 0.5, 0.09);
    }
    if (i % 4 === 3 && Math.random() < 0.28) {
      this.pluck(t, D4 * Math.pow(2, 12 / 12), 0.3, 0.035);
    }
  };
  Sound.prototype.pump = function () {
    if (!this.ctx) return;
    const ahead = this.ctx.currentTime + 0.45;
    let guard = 0;
    while (this.nextTime < ahead && guard++ < 8) {
      this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % 32;
      this.nextTime += 0.235;
    }
  };
  Sound.prototype.startMusic = function () {
    this.ensure();
    if (!this.ctx || this.musicTimer) return;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.2;
    const self = this;
    this.musicTimer = setInterval(function () { self.pump(); }, 90);
    this.pump();
  };
  Sound.prototype.stopMusic = function () {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  };

  /* =========================================================
     游戏主体
     ========================================================= */
  const IS_MOBILE = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent) ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const MAX_DPR = IS_MOBILE ? 1.6 : 2;

  function RunnerGame() {
    this.canvas = $('webgl');
    this.renderer = new T.WebGLRenderer({
      canvas: this.canvas,
      antialias: !IS_MOBILE,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR));
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(55, 1, 0.1, 900);
    this.camera.position.set(0, 1.92, 4.7);

    this.clock = new T.Clock();
    this.time = 0;
    this.state = 'menu';
    this.aspect = 1;

    try {
      this.best = parseInt(localStorage.getItem('inazumaRun.best') || '0', 10) || 0;
    } catch (e) { this.best = 0; }

    this.audio = new Sound();
    this.world = new IM.World(this.scene);
    this.world.onThunder = () => { if (this.state === 'running') this.audio.thunder(); };
    this.world.setMenu(true);

    this.models = {
      yoimiya: IM.createCharacter('yoimiya'),
      sara: IM.createCharacter('sara')
    };

    // 玩家
    this.playerRoot = new T.Group();
    this.scene.add(this.playerRoot);
    this.playerRoot.add(this.models.yoimiya.root);
    this.models.yoimiya.root.position.set(0, 0, 0);
    this.models.yoimiya.root.rotation.set(0, 0, 0);
    this.playerRoot.rotation.y = Math.PI;

    // 追兵
    this.chaserRoot = new T.Group();
    this.chaserRoot.scale.setScalar(0.93);
    this.chaserRoot.visible = false;
    this.scene.add(this.chaserRoot);
    this.chaserRoot.add(this.models.sara.root);
    this.models.sara.root.position.set(0, 0, 0);
    this.chaserShadow = IM.makeShadow(0.56);
    this.chaserShadow.position.y = 0.035;
    this.chaserRoot.add(this.chaserShadow);

    this.aura = new T.Sprite(new T.SpriteMaterial({
      map: IM.softGlowTex, color: 0xffa45c, transparent: true,
      blending: T.AdditiveBlending, depthWrite: false, opacity: 0.7
    }));
    this.aura.scale.set(2.4, 2.4, 1);
    this.aura.position.y = 0.9;
    this.aura.visible = false;
    this.playerRoot.add(this.aura);

    // 头顶星星（摔倒被抓）
    this.starGroup = new T.Group();
    this.starGroup.position.y = 1.52;
    this.starGroup.visible = false;
    this.playerRoot.add(this.starGroup);
    this.stars = [];
    for (let i = 0; i < 5; i++) {
      const s = IM.createStar();
      const a = i / 5 * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.44, 0, Math.sin(a) * 0.44);
      s.scale.setScalar(0.3);
      this.starGroup.add(s);
      this.stars.push(s);
    }

    this.shadow = IM.makeShadow(0.62);
    this.scene.add(this.shadow);

    this.player = {
      lane: 1, x: 0, y: 0, vy: 0, air: false, sliding: false, slideT: 0,
      halfW: 0.34, zHalf: 0.3, queuedSlide: false
    };
    this.distance = 0;
    this.mora = 0;
    this.speed = CFG.startSpeed;
    this.powerup = 0;
    this.magnet = 0;
    this.shake = 0;
    this.runTime = 0;
    this.introT = 0;
    this.dyingT = 0;
    this.dyingKind = '';
    this.lastReason = '';
    this.catchMeter = 0;
    this.slowT = 0;
    this.slowMul = 1;
    this.chaserCloseT = 0;
    this.chaserStayT = 0;
    this.chaserGone = false;
    this.lastPenalty = -10;
    this.nextSpawnDist = 20;
    this.lastStage = 0;
    this._hudT = 0;
    this._alertT = 0;
    this.fading = false;
    this.pointer = null;
    this.lookTarget = new T.Vector3(0, 1.3, -7.5);
    this.fwTimer = 0.5;
    this.fwColors = [0xffd27a, 0xff9ec4, 0x9ad8ff, 0xffb26b, 0xfff0b8];
    this.fwIndex = 0;

    this.initPools();
    this.initFireworks();
    this.initUI();
    this.onResize();
    window.addEventListener('resize', this.onResize.bind(this));
    window.addEventListener('orientationchange', () => setTimeout(this.onResize.bind(this), 120));

    this.bindInput();
    this.bindUI();

    this.shadow.visible = true;
    this.shadow.position.set(0, 0.03, 0);

    const self = this;
    this.renderer.setAnimationLoop(function () { self.tick(); });
    // 等待界面：先完整放一轮烟花，MMD 就绪（或超时）后再退场
    const loadStart = performance.now();
    function waitLoading() {
      const el = $('loading');
      if (!el || el.classList.contains('hide')) return;
      const waited = performance.now() - loadStart;
      if (waited < 1600 || (!IM.mmdReady && waited < 20000)) {
        setTimeout(waitLoading, 120);
        return;
      }
      el.classList.add('hide');
    }
    requestAnimationFrame(function () {
      self.renderer.render(self.scene, self.camera);
      setTimeout(waitLoading, 120);
    });
  }

  /* ---------------- 对象池 ---------------- */
  RunnerGame.prototype.initPools = function () {
    this.pools = {};
    this.activeObstacles = [];
    const counts = {
      crate: 10, beamSlide: 8, stoneLantern: 10, crystal: 8,
      fence: 8, treeTrunk: 6, raidenWisp: 6
    };
    Object.keys(OBSTACLES).forEach((type) => {
      const def = OBSTACLES[type];
      const arr = [];
      for (let i = 0; i < counts[type]; i++) {
        arr.push(this.makeObstacle(type, def));
      }
      this.pools[type] = arr;
    });

    this.coinPool = [];
    for (let i = 0; i < 80; i++) {
      const g = IM.createCoin();
      g.visible = false;
      this.scene.add(g);
      this.coinPool.push({ group: g, active: false, spin: Math.random() * 6.28, baseY: 1 });
    }

    this.charmPool = [];
    for (let i = 0; i < 2; i++) {
      const g = IM.createPowerup();
      g.visible = false;
      this.scene.add(g);
      this.charmPool.push({ group: g, active: false, kind: 'charm', baseY: 1.25 });
    }
    this.magnetPool = [];
    for (let i = 0; i < 3; i++) {
      const g = IM.createMagnet();
      g.visible = false;
      this.scene.add(g);
      this.magnetPool.push({ group: g, active: false, kind: 'magnet', baseY: 1.25 });
    }
    this.mora2Pool = [];
    for (let i = 0; i < 3; i++) {
      const g = IM.createMora2();
      g.visible = false;
      this.scene.add(g);
      this.mora2Pool.push({ group: g, active: false, kind: 'mora2', baseY: 1.25 });
    }
    this.dashPool = [];
    for (let i = 0; i < 3; i++) {
      const g = IM.createDash();
      g.visible = false;
      this.scene.add(g);
      this.dashPool.push({ group: g, active: false, kind: 'dash', baseY: 1.25 });
    }

    this.platforms = [];
    for (let i = 0; i < 6; i++) {
      const withRamp = i < 3;
      const g = IM.buildFromParts(IM.props.platform(withRamp));
      g.visible = false;
      this.scene.add(g);
      this.platforms.push({
        group: g, active: false, halfW: 1.04, halfL: 7.2,
        ramp: withRamp, rampLen: withRamp ? 3.2 : 0, h: PLATFORM_H, hit: false
      });
    }

    this.burstPool = [];
    for (let i = 0; i < 12; i++) {
      const g = IM.createBurst(i < 7 ? 0xffd98a : 0xffb066);
      g.visible = false;
      this.scene.add(g);
      this.burstPool.push({ group: g, t: 0, active: false, spin: Math.random() * 6 });
    }
  };

  RunnerGame.prototype.makeObstacle = function (type, def) {
    // 对象池扩容时只会传入 type，这里必须回退到注册表，否则 def.make 会抛错
    def = def || OBSTACLES[type];
    const g = IM.buildFromParts(def.make());
    g.visible = false;
    this.scene.add(g);
    return { group: g, def: def, type: type, active: false };
  };

  /* ---------------- 烟花粒子 ---------------- */
  RunnerGame.prototype.initFireworks = function () {
    this.fwPool = [];
    for (let i = 0; i < 42; i++) {
      const s = new T.Sprite(new T.SpriteMaterial({
        map: IM.softGlowTex, transparent: true, depthWrite: false,
        blending: T.AdditiveBlending, toneMapped: false, opacity: 0
      }));
      s.visible = false;
      this.scene.add(s);
      this.fwPool.push({
        s: s, active: false, mode: 'spark', t: 0, life: 1,
        vx: 0, vy: 0, vz: 0, size: 1,
        from: new T.Vector3(), to: new T.Vector3()
      });
    }
  };

  RunnerGame.prototype.takeFirework = function () {
    for (let i = 0; i < this.fwPool.length; i++) {
      if (!this.fwPool[i].active) return this.fwPool[i];
    }
    return null;
  };

  RunnerGame.prototype.fireworkLaunch = function (x, z, height, color, delay) {
    const it = this.takeFirework();
    if (!it) return;
    it.active = true;
    it.mode = 'rocket';
    it.t = -(delay || 0);
    it.life = 0.82;
    it.color = color;
    it.from.set(x, 0.45, z);
    it.to.set(x + (Math.random() - 0.5) * 0.7, height, z - 2.1);
    it.s.material.color.set(color);
    it.s.material.opacity = 0;
    it.s.scale.setScalar(0.55);
    it.s.position.copy(it.from);
    it.s.visible = false;
  };

  RunnerGame.prototype.fireworkBurst = function (pos, color) {
    const n = 14;
    for (let i = 0; i < n; i++) {
      const it = this.takeFirework();
      if (!it) return;
      const a = i / n * Math.PI * 2 + Math.random() * 0.3;
      const vy = Math.cos(a) * (2.4 + Math.random() * 1.6);
      it.active = true;
      it.mode = 'spark';
      it.t = 0;
      it.life = 1.15 + Math.random() * 0.6;
      it.vx = Math.sin(a) * (2.6 + Math.random() * 1.4);
      it.vy = vy;
      it.vz = (Math.random() - 0.5) * 1.2;
      it.size = 0.28 + Math.random() * 0.22;
      it.s.material.color.set(i % 3 === 0 ? 0xfff6d8 : color);
      it.s.material.opacity = 0.95;
      it.s.scale.setScalar(it.size);
      it.s.position.copy(pos);
      it.s.visible = true;
    }
    this.audio.boom();
  };

  RunnerGame.prototype.updateFireworks = function (dt) {
    for (let i = 0; i < this.fwPool.length; i++) {
      const it = this.fwPool[i];
      if (!it.active) continue;
      it.t += dt;
      if (it.t < 0) { it.s.visible = false; continue; }
      if (it.mode === 'rocket') {
        const k = clamp(it.t / it.life, 0, 1);
        it.s.visible = true;
        it.s.position.lerpVectors(it.from, it.to, k);
        it.s.material.opacity = 0.85 * (1 - k * 0.35);
        it.s.scale.setScalar(0.62 - k * 0.2);
        if (k >= 1) {
          it.active = false;
          it.s.visible = false;
          this.fireworkBurst(it.to, it.color);
        }
      } else {
        const k = it.t / it.life;
        if (k >= 1) {
          it.active = false;
          it.s.visible = false;
          continue;
        }
        it.vy -= 3.8 * dt;
        const p = it.s.position;
        p.x += it.vx * dt;
        p.y += it.vy * dt;
        p.z += it.vz * dt;
        it.s.material.opacity = (1 - k) * 0.9;
        it.s.scale.setScalar(it.size * (1 + k * 0.5));
      }
    }
  };

  /* ---------------- UI ---------------- */
  RunnerGame.prototype.initUI = function () {
    $('menuBest').textContent = this.best;
    $('btnSound').style.opacity = this.audio.muted ? 0.4 : 1;
    this.renderBoard();
  };

  RunnerGame.prototype.bindUI = function () {
    const self = this;
    $('btnStart').addEventListener('click', function () {
      self.audio.ensure();
      self.audio.select();
      self.startRun(true);
    });
    $('btnAgain').addEventListener('click', function () {
      self.audio.ensure();
      self.audio.select();
      self.startRun(false);
    });
    $('btnChange').addEventListener('click', function () { self.goMenu(); });
    $('btnHome').addEventListener('click', function () { self.goMenu(); });
    $('btnResume').addEventListener('click', function () { self.resume(); });
    $('btnPause').addEventListener('click', function () { self.pause(); });
    $('btnBoard').addEventListener('click', function () {
      self.audio.ensure();
      self.audio.select();
      self.renderBoard();
      $('board').classList.add('show');
    });
    $('btnBoardClose').addEventListener('click', function () {
      $('board').classList.remove('show');
    });
    $('board').addEventListener('click', function (e) {
      if (e.target === this) this.classList.remove('show');
    });
    $('btnCredit').addEventListener('click', function () {
      $('credit').classList.add('show');
    });
    $('btnCreditClose').addEventListener('click', function () {
      $('credit').classList.remove('show');
    });
    $('credit').addEventListener('click', function (e) {
      if (e.target === this) this.classList.remove('show');
    });
    $('btnSound').addEventListener('click', function () {
      self.audio.ensure();
      self.audio.setMuted(!self.audio.muted);
      $('btnSound').style.opacity = self.audio.muted ? 0.4 : 1;
      if (!self.audio.muted && self.state !== 'paused' && self.state !== 'over') self.audio.startMusic();
    });
  };

  RunnerGame.prototype.bindInput = function () {
    const self = this;
    const canvas = this.canvas;

    window.addEventListener('keydown', function (e) {
      const k = e.key;
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].indexOf(k) >= 0) e.preventDefault();
      if (k === 'Escape') {
        if (self.state === 'running') self.pause();
        else if (self.state === 'paused') self.resume();
        return;
      }
      if (self.state === 'menu' || self.state === 'over') {
        if (k === 'Enter' || k === ' ') {
          self.audio.ensure();
          self.startRun(self.state === 'menu');
        }
        return;
      }
      if (self.state !== 'running') return;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') self.moveLane(-1);
      else if (k === 'ArrowRight' || k === 'd' || k === 'D') self.moveLane(1);
      else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === ' ') self.jump();
      else if (k === 'ArrowDown' || k === 's' || k === 'S') self.slide();
    });

    canvas.addEventListener('pointerdown', function (e) {
      if (self.state !== 'running') return;
      self.pointer = { x: e.clientX, y: e.clientY, t: performance.now() };
      if (canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
      }
    });
    canvas.addEventListener('pointerup', function (e) {
      if (!self.pointer || self.state !== 'running') { self.pointer = null; return; }
      const dx = e.clientX - self.pointer.x;
      const dy = e.clientY - self.pointer.y;
      const dt = performance.now() - self.pointer.t;
      self.pointer = null;
      const th = Math.max(20, Math.min(window.innerWidth, window.innerHeight) * 0.035);
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > th) self.moveLane(1);
        else if (dx < -th) self.moveLane(-1);
        else if (dt < 260) self.jump();
      } else {
        if (dy < -th) self.jump();
        else if (dy > th) self.slide();
        else if (dt < 260) self.jump();
      }
    });
    canvas.addEventListener('pointercancel', function () { self.pointer = null; });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && self.state === 'running') self.pause();
    });
  };

  /* ---------------- 场景 / 相机 ---------------- */
  RunnerGame.prototype.onResize = function () {
    const w = window.innerWidth, h = window.innerHeight;
    this.aspect = w / h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  };

  RunnerGame.prototype.updateMenuCamera = function (dt) {
    const wide = this.aspect < 0.8;
    const t = this.time;
    const tx = Math.sin(t * 0.3) * 0.32;
    const ty = (wide ? 1.8 : 1.92) + Math.sin(t * 0.42) * 0.05;
    const tz = wide ? 5.5 : 4.7;
    const k = 1 - Math.exp(-dt * 3.2);
    this.camera.position.x += (tx - this.camera.position.x) * k;
    this.camera.position.y += (ty - this.camera.position.y) * k;
    this.camera.position.z += (tz - this.camera.position.z) * k;
    this.camera.lookAt(0, 1.05, 0);
    if (Math.abs(this.camera.fov - 55) > 0.1) {
      this.camera.fov = 55;
      this.camera.updateProjectionMatrix();
    }
  };

  RunnerGame.prototype.updateIntroCamera = function (dt) {
    const p = clamp((this.introT - 1.05) / 1.45, 0, 1);
    const e = p * p * (3 - 2 * p);
    const wide = this.aspect < 0.8;
    const sx = 0, sy = wide ? 1.8 : 1.92, sz = wide ? 5.5 : 4.7;
    const ey = wide ? 4.15 : 3.66, ez = wide ? 9.6 : 7.5;
    this.camera.position.x = Math.sin(this.time * 0.3) * 0.32 * (1 - e);
    this.camera.position.y = sy + (ey - sy) * e;
    this.camera.position.z = sz + (ez - sz) * e;
    this.camera.lookAt(0, 1.05 + 0.25 * e, -7.5 * e);
    const fov = 55 + 3 * e;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  };

  RunnerGame.prototype.updateRunCamera = function (dt, snap) {
    const wide = this.aspect < 0.8;
    const kneel = this.dyingKind === 'kneel' && this.state === 'dying';
    const baseZ = (wide ? 9.6 : 7.5) * (kneel ? 0.62 : 1);
    const baseY = (wide ? 4.15 : 3.66) * (kneel ? 0.7 : 1);
    const p = this.player;
    const tx = p.x * 0.52;
    const ty = baseY + p.y * 0.26;
    if (snap) {
      this.camera.position.set(tx, ty, baseZ);
    } else {
      const k = 1 - Math.exp(-dt * 9);
      this.camera.position.x += (tx - this.camera.position.x) * k;
      this.camera.position.y += (ty - this.camera.position.y) * k;
      this.camera.position.z += (baseZ - this.camera.position.z) * k;
    }
    if (this.shake > 0.002) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.55;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.45;
      this.shake *= Math.exp(-dt * 5);
    }
    this.lookTarget.set(p.x * 0.68, 1.3 + p.y * 0.22, -7.5);
    if (kneel) this.lookTarget.set(p.x * 0.6, 0.92 + p.y * 0.2, -1.4);
    this.camera.lookAt(this.lookTarget);
    const fov = (wide ? 68 : 58) + Math.min(5, Math.max(0, (this.speed - CFG.startSpeed) * 0.22));
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  };

  /* ---------------- 输入动作 ---------------- */
  RunnerGame.prototype.laneAtX = function (x) {
    let best = 0, bd = 1e9;
    for (let i = 0; i < LANES.length; i++) {
      const d = Math.abs(LANES[i] - x);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };

  RunnerGame.prototype.platformInLane = function (lane, zSkip) {
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      if (!pl.active) continue;
      if (Math.abs(pl.group.position.x - LANES[lane]) > 0.6) continue;
      if (Math.abs(pl.group.position.z) > pl.halfL + 1.6) continue;
      return pl;
    }
    return null;
  };

  RunnerGame.prototype.moveLane = function (dir) {
    const p = this.player;
    const next = clamp(p.lane + dir, 0, 2);
    if (next === p.lane) {
      // 已经在最边上还继续往边上走：蹭到路沿
      this.edgeGrind(dir);
      return;
    }
    const pl = this.platformInLane(next);
    if (pl && p.y < pl.h - 0.34) {
      // 侧面顶住高台，被挡住减速
      this.penalize('platform');
      this.shake = Math.max(this.shake, 0.3);
      return;
    }
    p.lane = next;
    this.audio.whoosh();
  };

  RunnerGame.prototype.edgeGrind = function (dir) {
    const p = this.player;
    if (p.y > 0.25) return; // 站在高台上时不算蹭路沿
    this.penalize('edge');
    p.x += dir * 0.07;
    this.shake = Math.max(this.shake, 0.28);
    this.audio.whoosh();
  };

  RunnerGame.prototype.jump = function () {
    const p = this.player;
    if (p.air) return;
    p.sliding = false;
    p.slideT = 0;
    p.air = true;
    p.vy = CFG.jumpV;
    p.queuedSlide = false;
    this.audio.jump();
  };

  RunnerGame.prototype.slide = function () {
    const p = this.player;
    if (p.air) {
      p.vy = Math.min(p.vy, -20);
      p.queuedSlide = true;
      return;
    }
    p.sliding = true;
    p.slideT = CFG.slideTime + 0.06;
    this.audio.slide();
  };

  /* ---------------- 开始 / 重置 / 结束 ---------------- */
  RunnerGame.prototype.fade = function (cb) {
    if (this.fading) return;
    this.fading = true;
    const mask = $('fadeMask');
    mask.classList.add('on');
    const self = this;
    setTimeout(function () {
      try { cb(); } finally {
        setTimeout(function () {
          mask.classList.remove('on');
          self.fading = false;
        }, 80);
      }
    }, 300);
  };

  RunnerGame.prototype.startRun = function (fromMenu) {
    if (this.fading) return;
    const self = this;
    if (fromMenu) {
      $('menu').classList.remove('show');
      $('over').classList.remove('show');
      $('pause').classList.remove('show');
      $('board').classList.remove('show');
      $('hud').classList.remove('show');
      this.world.setMenu(false);
      this.prepareIntro();
      this.state = 'intro';
      this.introT = 0;
      this.introFw1 = false;
      this.introFw2 = false;
      this.updateMenuCamera(1);
    } else {
      this.fade(function () {
        $('over').classList.remove('show');
        $('hud').classList.remove('show');
        self.world.setMenu(false);
        self.prepareIntro();
        self.state = 'intro';
        self.introT = 1.62;
        self.introFw1 = true;
        self.introFw2 = true;
        self.updateRunCamera(1, true);
      });
    }
  };

  RunnerGame.prototype.prepareIntro = function () {
    this.resetRun();
    const m = this.models.yoimiya;
    m.root.position.set(0, 0, 0);
    m.root.rotation.set(0, 0, 0);
    this.playerRoot.position.set(0, 0, 0);
    this.playerRoot.rotation.set(0, Math.PI, 0);
    this.playerRoot.visible = true;
    this.chaserRoot.visible = false;
    this.chaserRoot.position.set(5.6, 0, 1.5);
    this.chaserRoot.rotation.set(0, 0, 0);
    this.starGroup.visible = false;
    this.shadow.visible = true;
    this.shadow.position.set(0, 0.03, 0);
    this.mora = 0;
    this._introSaw = false;
    $('orbCount').textContent = '0';
    $('distCount').textContent = '0';
  };

  RunnerGame.prototype.beginRun = function () {
    this.state = 'running';
    this.runTime = 0;
    this.playerRoot.rotation.set(0, 0, 0);
    this.playerRoot.position.set(0, 0, 0);
    this.chaserRoot.visible = true;
    this.chaserRoot.rotation.set(0, 0, 0);
    this.chaserRoot.position.set(-1.28, 0, 2.45);
    this.speed = CFG.startSpeed * 0.78;
    $('hud').classList.add('show');
    this.audio.startMusic();
    this.updateRunCamera(1, true);
    this.showHint();
    this.clock.getDelta();
  };

  RunnerGame.prototype.resetRun = function () {
    const p = this.player;
    p.lane = 1; p.x = 0; p.y = 0; p.vy = 0;
    p.air = false; p.sliding = false; p.slideT = 0; p.queuedSlide = false;

    this.distance = 0;
    this.mora = 0;
    this.speed = CFG.startSpeed;
    this.powerup = 0;
    this.magnet = 0;
    this.mora2T = 0;
    this.dashT = 0;
    this.shake = 0;
    this.dyingT = 0;
    this.dyingKind = '';
    this.lastReason = '';
    this.catchMeter = 0;
    this.slowT = 0;
    this.slowMul = 1;
    this.chaserCloseT = 0;
    this.chaserStayT = 0;
    this.chaserGone = false;
    this.lastPenalty = -10;
    this.lastStage = 0;
    this.nextSpawnDist = 20;
    this._hudT = 1;
    this.aura.visible = false;
    this.starGroup.visible = false;
    $('powerWrap').classList.remove('show');
    $('magnetChip').classList.remove('show');
    $('alert').classList.remove('show');
    $('orbCount').textContent = '0';
    $('distCount').textContent = '0';

    this.detachCleanup();

    // 预铺前方路段
    for (let z = -44; z >= -140; z -= 21) {
      this.spawnRow(z, 0);
    }
    this.clock.getDelta();
  };

  RunnerGame.prototype.detachCleanup = function () {
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      pl.active = false;
      pl.hit = false;
      pl.group.visible = false;
    }
    this.activeObstacles.forEach(function (o) { o.active = false; o.group.visible = false; });
    this.activeObstacles.length = 0;
    this.coinPool.forEach(function (c) { c.active = false; c.group.visible = false; });
    this.charmPool.forEach(function (p2) { p2.active = false; p2.group.visible = false; });
    this.magnetPool.forEach(function (p2) { p2.active = false; p2.group.visible = false; });
    this.mora2Pool.forEach(function (p2) { p2.active = false; p2.group.visible = false; });
    this.dashPool.forEach(function (p2) { p2.active = false; p2.group.visible = false; });
    this.burstPool.forEach(function (b) { b.active = false; b.group.visible = false; });
  };

  RunnerGame.prototype.pause = function () {
    if (this.state !== 'running') return;
    this.state = 'paused';
    $('pause').classList.add('show');
    this.audio.stopMusic();
  };

  RunnerGame.prototype.resume = function () {
    if (this.state !== 'paused') return;
    this.state = 'running';
    $('pause').classList.remove('show');
    this.clock.getDelta();
    this.audio.startMusic();
  };

  RunnerGame.prototype.goMenu = function () {
    if (this.fading) return;
    const self = this;
    this.fade(function () {
      $('pause').classList.remove('show');
      $('over').classList.remove('show');
      $('board').classList.remove('show');
      $('hud').classList.remove('show');
      $('powerWrap').classList.remove('show');
      $('magnetChip').classList.remove('show');
      $('alert').classList.remove('show');
      $('menu').classList.add('show');
      self.detachCleanup();
      self.world.setMenu(true);
      self.state = 'menu';
      self.catchMeter = 0;
      self.dyingKind = '';
      self.distance = 0;
      self.mora = 0;
      self.powerup = 0;
      self.magnet = 0;
      self.player.lane = 1;
      self.player.x = 0;
      self.player.y = 0;
      self.player.vy = 0;
      self.player.air = false;
      self.player.sliding = false;
      self.playerRoot.position.set(0, 0, 0);
      self.playerRoot.rotation.set(0, Math.PI, 0);
      self.starGroup.visible = false;
      self.aura.visible = false;
      self.chaserRoot.visible = false;
      self.shadow.visible = true;
      self.shadow.position.set(0, 0.03, 0);
      self.updateMenuCamera(1);
      self.audio.startMusic();
      $('menuBest').textContent = self.best;
    });
  };

  RunnerGame.prototype.showAlert = function (text, dur) {
    const el = $('alert');
    el.textContent = text;
    el.classList.add('show');
    this._alertT = dur || 1.6;
  };

  RunnerGame.prototype.penalize = function (kind) {
    if (this.state !== 'running') return;
    if (this.time - this.lastPenalty < 0.5) return;
    this.lastPenalty = this.time;
    // 九条还在追的 4 秒内又减速一次，直接被抓
    if (this.chaserStayT > 0) {
      this.startCaught();
      return;
    }
    this.chaserStayT = CFG.chaserStay;
    this.slowT = kind === 'edge' ? 0.85 : 1.15;
    this.slowMul = kind === 'edge' ? 0.62 : 0.7;
    this.catchMeter = Math.min(3, this.catchMeter + 1);
    this.chaserCloseT = 2.6;
    this.chaserGone = false;
    this.chaserRoot.visible = true;
    if (this.chaserRoot.position.x > 4) {
      this.chaserRoot.position.set(5.0, 0, 2.4);
    }
    this.shake = Math.max(this.shake, 0.35);
    this.audio.bump();
    this.showAlert(kind === 'edge' ? '贴到路沿了！九条追上来' : '被挡住了！九条追上来', 1.7);
  };

  RunnerGame.prototype.startCaught = function () {
    if (this.state !== 'running') return;
    this.state = 'dying';
    this.dyingKind = 'caught';
    this.dyingT = 0;
    this.lastReason = '在街上被九条裟罗抓住了';
    this.shake = 1;
    this.audio.hit();
    const flash = $('flash');
    flash.classList.add('on');
    setTimeout(function () { flash.classList.remove('on'); }, 90);
    this.aura.visible = false;
    this.powerup = 0;
    this.magnet = 0;
    this.mora2T = 0;
    this.dashT = 0;
    $('powerWrap').classList.remove('show');
    $('magnetChip').classList.remove('show');
    $('moraChip').classList.remove('show');
    $('dashChip').classList.remove('show');
    this.showAlert('被九条裟罗抓住了！', 2.2);
  };

  RunnerGame.prototype.startKneel = function (reason) {
    if (this.state !== 'running') return;
    this.state = 'dying';
    this.dyingKind = 'kneel';
    this.dyingT = 0;
    this.lastReason = reason || '迎头撞上了障碍';
    this.shake = 1.1;
    this.audio.hit();
    const flash = $('flash');
    flash.classList.add('on');
    setTimeout(function () { flash.classList.remove('on'); }, 90);
    this.aura.visible = false;
    this.powerup = 0;
    this.magnet = 0;
    this.mora2T = 0;
    this.dashT = 0;
    $('powerWrap').classList.remove('show');
    $('magnetChip').classList.remove('show');
    $('moraChip').classList.remove('show');
    $('dashChip').classList.remove('show');
    this.showAlert('摔倒了！九条追上来', 2.2);
  };

  RunnerGame.prototype.showOver = function () {
    this.state = 'over';
    const score = Math.floor(this.distance) + this.mora * 10;
    const isNew = score > this.best;
    if (isNew) {
      this.best = score;
      try { localStorage.setItem('inazumaRun.best', String(score)); } catch (e) { }
    }
    if (score > 0) this.saveScore(score, this.distance);
    // 已登录：成绩自动上传，进入全服疾行榜 / 财富榜
    if (window.Account) Account.submitRun(Math.floor(this.distance), this.mora);

    if (this.dyingKind === 'kneel') {
      $('overKicker').textContent = 'FELL DOWN';
      $('overTitle').textContent = '摔倒啦，被九条逮到';
    } else {
      $('overKicker').textContent = 'CAUGHT';
      $('overTitle').textContent = '被九条裟罗抓住了';
    }
    $('overReason').textContent = this.lastReason;
    $('overDist').textContent = Math.floor(this.distance);
    $('overOrb').textContent = this.mora;
    $('overScore').textContent = score;
    $('recordLine').classList.toggle('show', isNew);
    $('menuBest').textContent = this.best;
    $('hud').classList.remove('show');
    $('magnetChip').classList.remove('show');
    $('over').classList.add('show');
    this.renderBoard();
    this.audio.stopMusic();
  };

  RunnerGame.prototype.showHint = function () {
    const hint = $('swipeHint');
    hint.classList.add('show');
    clearTimeout(this._hintTimer);
    this._hintTimer = setTimeout(function () { hint.classList.remove('show'); }, 4200);
  };

  /* ---------------- 排行榜 ---------------- */
  RunnerGame.prototype.loadScores = function () {
    try {
      const arr = JSON.parse(localStorage.getItem('inazumaRun.scores') || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  };

  RunnerGame.prototype.saveScore = function (score, dist) {
    try {
      const arr = this.loadScores();
      arr.push({ s: score, d: Math.floor(dist), t: Date.now() });
      arr.sort(function (a, b) { return b.s - a.s; });
      localStorage.setItem('inazumaRun.scores', JSON.stringify(arr.slice(0, 8)));
    } catch (e) { }
  };

  RunnerGame.prototype.renderBoard = function () {
    // 在线双榜（疾行榜 / 财富榜），后端不可用时回退到本机记录
    if (window.Account && Account.online) { Account.renderBoard(); return; }
    const box = $('boardList');
    if (!box) return;
    const arr = this.loadScores().slice(0, 6);
    if (!arr.length) {
      box.innerHTML = '<div class="board-empty">还没有记录，先去跑一趟吧</div>';
      return;
    }
    let html = '';
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      html += '<div class="board-row"><span class="rank">' + (i + 1) + '</span>' +
        '<span>总分</span>' +
        '<span class="sc">' + it.s + '</span>' +
        '<span class="ds">' + (it.d || 0) + ' m</span></div>';
    }
    box.innerHTML = html;
  };

  /* ---------------- 生成 ---------------- */
  RunnerGame.prototype.pickType = function (d) {
    const list = [
      ['crate', 26], ['beamSlide', 20], ['stoneLantern', 16], ['fence', 14],
      ['crystal', 9 + d * 6], ['treeTrunk', 8], ['raidenWisp', 4 + d * 10]
    ];
    let total = 0;
    for (let i = 0; i < list.length; i++) total += list[i][1];
    let r = Math.random() * total;
    for (let i = 0; i < list.length; i++) {
      r -= list[i][1];
      if (r <= 0) return list[i][0];
    }
    return 'crate';
  };

  RunnerGame.prototype.spawnObstacle = function (type, lane, z) {
    const pool = this.pools[type];
    let item = null;
    for (let i = 0; i < pool.length; i++) {
      if (!pool[i].active) { item = pool[i]; break; }
    }
    if (!item) {
      // 池子不够就扩容，绝不把已在路上的障碍瞬移到远处
      item = this.makeObstacle(type);
      pool.push(item);
    }
    item.active = true;
    item.group.visible = true;
    item.group.position.set(LANES[lane], type === 'raidenWisp' ? 0.3 : 0, z);
    item.group.rotation.set(0, Math.random() * 0.2 - 0.1, 0);
    this.activeObstacles.push(item);
  };

  RunnerGame.prototype.spawnPlatform = function (lane, z, withRamp) {
    let item = null;
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      if (!pl.active && pl.ramp === !!withRamp) { item = pl; break; }
    }
    if (!item) return null;
    item.active = true;
    item.hit = false;
    item.group.visible = true;
    item.group.position.set(LANES[lane], 0, z);
    item.group.rotation.set(0, 0, 0);
    return item;
  };

  RunnerGame.prototype.spawnCoin = function (lane, y, z) {
    let item = null;
    for (let i = 0; i < this.coinPool.length; i++) {
      if (!this.coinPool[i].active) { item = this.coinPool[i]; break; }
    }
    if (!item) return;
    item.active = true;
    item.group.visible = true;
    item.baseY = y;
    item.group.position.set(LANES[lane], y, z);
    item.group.rotation.set(0, Math.random() * 6.28, 0);
  };

  RunnerGame.prototype.spawnCoinLine = function (z, lane, count, y, step) {
    step = step || 2.3;
    for (let i = 0; i < count; i++) {
      this.spawnCoin(lane, y, z + i * step);
    }
  };

  RunnerGame.prototype.spawnCoinArc = function (z, lane, peak) {
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const y = 0.95 + Math.sin(t * Math.PI) * (peak - 0.95);
      this.spawnCoin(lane, y, z + 4.5 - i * 2.2);
    }
  };

  RunnerGame.prototype.spawnPowerup = function (kind, lane, z) {
    const pool = kind === 'magnet' ? this.magnetPool
      : kind === 'mora2' ? this.mora2Pool
        : kind === 'dash' ? this.dashPool : this.charmPool;
    for (let i = 0; i < pool.length; i++) {
      const item = pool[i];
      if (!item.active) {
        item.active = true;
        item.group.visible = true;
        item.baseY = 1.25;
        item.group.position.set(LANES[lane], 1.25, z);
        return;
      }
    }
  };

  RunnerGame.prototype.coinsOnPlatform = function (lane, z) {
    const front = z + 7.2;
    // 台前的引路摩拉
    this.spawnCoin(lane, 0.6, front + 4.4);
    this.spawnCoin(lane, 0.95, front + 2.2);
    this.spawnCoin(lane, 1.1, front - 1.0);
    // 台面上一长串
    this.spawnCoinLine(z - 5.4, lane, 6, PLATFORM_H + 0.66, 1.6);
  };

  RunnerGame.prototype.spawnPlatformRow = function (z) {
    const lane = Math.floor(Math.random() * 3);
    // 先来一座带斜坡的台，可以直接跑上去
    if (this.spawnPlatform(lane, z, true)) this.coinsOnPlatform(lane, z);
    // 后面（更远处）跟着 1~2 座普通二级台，需要跳上去
    let zz = z - 24;
    const count = 1 + Math.floor(Math.random() * 2);
    for (let i = 0; i < count; i++) {
      const l = (lane + 1 + i) % 3;
      if (this.spawnPlatform(l, zz, false)) this.coinsOnPlatform(l, zz);
      zz -= 22;
    }
    // 另外两条道放低处摩拉，鼓励换道
    for (let l = 0; l < 3; l++) {
      if (l === lane) continue;
      this.spawnCoinLine(z + 3.0, l, 3, 1.0, 2.2);
    }
  };

  RunnerGame.prototype.spawnRow = function (z, d) {
    // 二级平台：一段独立的挑战，其余车道留给玩家换道
    if (this.distance > 150 && Math.random() < 0.12) {
      this.spawnPlatformRow(z);
      this.nextSpawnDist = this.distance + 56;
      return;
    }

    const r = Math.random();

    // 整排可跳过：必须跳跃，弧线上有摩拉（三道混搭，不整排同款）
    if (r < 0.13) {
      const mix = ['crate', 'fence', 'crate'];
      for (let i = mix.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = mix[i]; mix[i] = mix[j]; mix[j] = t;
      }
      for (let l = 0; l < 3; l++) this.spawnObstacle(mix[l], l, z);
      this.spawnCoinArc(z, 1, 1.8);
      return;
    }
    // 整排滑铲：梁下穿行（混入雷灵，避免三道完全一致）
    if (r < 0.23) {
      const mix = ['beamSlide', 'beamSlide', 'raidenWisp'];
      for (let i = mix.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = mix[i]; mix[i] = mix[j]; mix[j] = t;
      }
      for (let l = 0; l < 3; l++) this.spawnObstacle(mix[l], l, z);
      this.spawnCoinLine(z + 2, 1, 5, 0.66);
      return;
    }
    // 两道挡一空：明确留出一条路
    if (r < 0.63) {
      const freeLane = Math.floor(Math.random() * 3);
      for (let l = 0; l < 3; l++) {
        if (l === freeLane) continue;
        this.spawnObstacle(this.pickType(d), l, z);
      }
      this.spawnCoinLine(z + 2, freeLane, 5, 1.0, 2.2);
      return;
    }
    // 单障碍 + 换道摩拉
    const lane = Math.floor(Math.random() * 3);
    this.spawnObstacle(this.pickType(d), lane, z);
    const other = lane === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1;
    this.spawnCoinLine(z + 2, other, 4, 1.0, 2.3);

    // 道具：护符少见，其余各有一点
    const roll = Math.random();
    if (roll < 0.03) {
      this.spawnPowerup('charm', Math.floor(Math.random() * 3), z - 9);
    } else if (roll < 0.085) {
      this.spawnPowerup('magnet', Math.floor(Math.random() * 3), z - 9);
    } else if (roll < 0.125) {
      this.spawnPowerup('mora2', Math.floor(Math.random() * 3), z - 9);
    } else if (roll < 0.16) {
      this.spawnPowerup('dash', Math.floor(Math.random() * 3), z - 9);
    }
  };

  RunnerGame.prototype.spawnTick = function () {
    if (this.distance < this.nextSpawnDist) return;
    const d = Math.min(1, this.distance / 1100);
    const gap = 22 - 6 * d;
    this.nextSpawnDist = this.distance + gap;
    this.spawnRow(-150, d);
  };

  /* ---------------- 特效 ---------------- */
  RunnerGame.prototype.spawnBurst = function (pos, orange) {
    for (let i = 0; i < this.burstPool.length; i++) {
      const b = this.burstPool[i];
      if (!b.active) {
        b.active = true;
        b.t = 0;
        b.group.visible = true;
        b.group.position.copy(pos);
        b.group.scale.setScalar(0.5);
        b.spin = Math.random() * 6;
        if (orange) b.group.rotation.set(0, 0, 0);
        return;
      }
    }
  };

  RunnerGame.prototype.updateBursts = function (dt) {
    for (let i = 0; i < this.burstPool.length; i++) {
      const b = this.burstPool[i];
      if (!b.active) continue;
      b.t += dt;
      b.group.scale.setScalar(0.5 + b.t * 6);
      b.group.rotation.z += dt * b.spin;
      if (b.t > 0.38) {
        b.active = false;
        b.group.visible = false;
      }
    }
  };

  /* ---------------- 主循环 ---------------- */
  RunnerGame.prototype.tick = function () {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.time += dt;

    if (this.state === 'menu') this.updateMenu(dt);
    else if (this.state === 'intro') this.updateIntro(dt);
    else if (this.state === 'running' || this.state === 'dying') this.updateRun(dt);

    this.updateFireworks(dt);
    if (this._alertT > 0) {
      this._alertT -= dt;
      if (this._alertT <= 0) $('alert').classList.remove('show');
    }
    this.renderer.render(this.scene, this.camera);
  };

  RunnerGame.prototype.updateMenu = function (dt) {
    this.world.update(dt, 0);
    this.models.yoimiya.update(dt, 'firework', 0);
    this.chaserRoot.visible = false;
    this.starGroup.visible = false;
    this.playerRoot.position.set(0, 0, 0);
    this.playerRoot.rotation.set(0, Math.PI, 0);
    this.shadow.position.set(0, 0.03, 0);
    this.updateMenuCamera(dt);

    // 烟花与宵宫"抛出"的动作对齐：0~3 秒一轮，1.44 秒抛出
    const yo = this.models.yoimiya;
    if (typeof yo.menuT === 'number') {
      if (this._fwAt === undefined || yo.menuT > this._fwAt + 3.2) this._fwAt = yo.menuT + 1.3;
      if (yo.menuT >= this._fwAt) {
        this._fwAt += 3.0;
        const color = this.fwColors[this.fwIndex++ % this.fwColors.length];
        this.fireworkLaunch(0.7 + Math.random() * 0.5, -1.2, 2.4 + Math.random() * 0.5, color, 0);
      }
    } else {
      this.fwTimer -= dt;
      if (this.fwTimer <= 0) {
        this.fwTimer = 2.0 + Math.random() * 0.8;
        const color = this.fwColors[this.fwIndex++ % this.fwColors.length];
        this.fireworkLaunch(0.55 + Math.random() * 0.7, -1.2, 2.4 + Math.random() * 0.5, color, 0);
      }
    }
  };

  RunnerGame.prototype.updateIntro = function (dt) {
    this.introT += dt;
    const t = this.introT;
    const m = this.models.yoimiya;

    // 世界在最后半段缓缓启动
    this.world.update(dt, t > 1.9 ? 5 : 0);

    if (t < 1.5) m.update(dt, 'firework', 0);
    else if (t < 1.9) m.update(dt, 'startle', 0);
    else m.update(dt, 'run', 0.15);

    // 烟花
    if (!this.introFw1 && t > 0.1) {
      this.introFw1 = true;
      this.fireworkLaunch(0.75, -2.6, 3.2, 0xffd27a, 0);
    }
    if (!this.introFw2 && t > 1.02) {
      this.introFw2 = true;
      this.fireworkLaunch(-0.55, -3.4, 3.6, 0xff9ec4, 0);
    }

    // 转身起跑
    if (t > 1.5) {
      const k = 1 - Math.exp(-dt * 7);
      this.playerRoot.rotation.y += (0 - this.playerRoot.rotation.y) * k;
    }

    // 九条发现并冲过来
    if (t > 1.15) {
      this.chaserRoot.visible = true;
      const k = 1 - Math.exp(-dt * 4.2);
      const tx = t < 2.05 ? 1.55 : -1.1;
      const tz = t < 2.05 ? 1.5 : 2.0;
      this.chaserRoot.position.x += (tx - this.chaserRoot.position.x) * k;
      this.chaserRoot.position.z += (tz - this.chaserRoot.position.z) * k;
      this.chaserRoot.rotation.y = 0;
      this.models.sara.update(dt, 'run', clamp((t - 1.15) / 1.2, 0, 1));
      if (!this._introSaw && t > 1.2) {
        this._introSaw = true;
        this.audio.thunder();
        this.shake = 0.5;
      }
    }

    this.shadow.position.set(0, 0.03, 0);
    this.updateIntroCamera(dt);

    if (t > 2.6) {
      this._introSaw = false;
      this.beginRun();
    }
  };

  RunnerGame.prototype.updateRun = function (dt) {
    const dying = this.state === 'dying';
    const p = this.player;

    if (dying) {
      this.dyingT += dt;
      this.speed *= Math.exp(-dt * (this.dyingKind === 'kneel' ? 3.4 : 2.4));
    } else {
      this.runTime += dt;
      this.slowT = Math.max(0, this.slowT - dt);
      this.catchMeter = Math.max(0, this.catchMeter - dt * CFG.catchDecay);
      this.chaserCloseT = Math.max(0, this.chaserCloseT - dt);
      this.chaserStayT = Math.max(0, this.chaserStayT - dt);

      // 阶段式加速
      const stage = Math.floor(this.distance / CFG.stageEvery);
      if (stage > this.lastStage) {
        this.lastStage = stage;
        const sp = Math.min(CFG.maxSpeed, CFG.startSpeed + stage * CFG.stageStep);
        this.showAlert('加速！速度 ' + sp.toFixed(1) + ' 阶段 ' + (stage + 1), 1.4);
        this.audio.power();
      }
      let target = Math.min(CFG.maxSpeed, CFG.startSpeed + stage * CFG.stageStep);
      if (this.dashT > 0) target *= CFG.dashMul;
      if (this.slowT > 0) target *= this.slowMul;
      const rate = this.slowT > 0 ? 8 : 1.9;
      this.speed += (target - this.speed) * (1 - Math.exp(-dt * rate));
      this.distance += this.speed * dt;
    }

    const spd = this.speed;

    this.updatePlayer(dt);
    this.checkPlatformFront();
    this.updatePlayerVisual(dt, dying);
    this.updateChaser(dt, dying);
    this.world.update(dt, spd);
    this.movePlatforms(dt, spd);
    this.moveObstacles(dt, spd, dying);
    this.moveCoins(dt, spd, dying);
    this.movePowerups(dt, spd, dying);
    this.updatePowerup(dt);
    this.updateBursts(dt);
    this.updateRunCamera(dt);
    this.updateHUD(dt);

    if (this.state === 'running') {
      this.spawnTick();
    } else if (this.dyingKind === 'kneel') {
      if (this.dyingT > 2.7) this.showOver();
    } else if (this.dyingT > 1.6) {
      this.showOver();
    }
  };

  /* ---------------- 支撑 / 平台 ---------------- */
  RunnerGame.prototype.supportAt = function (x, y, z) {
    let top = 0;
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      if (!pl.active) continue;
      if (Math.abs(x - pl.group.position.x) > pl.halfW - 0.04) continue;
      const rel = z - pl.group.position.z;
      if (Math.abs(rel) > pl.halfL + 0.2) continue;
      // 朝角色一侧若是斜坡：按位置换算高度，跑上去会自动抬高
      let h = pl.h;
      if (pl.rampLen > 0) {
        const deckEdge = pl.halfL - pl.rampLen;
        if (rel > deckEdge) {
          h = pl.h * Math.max(0, Math.min(1, (pl.halfL - rel) / pl.rampLen));
        }
      }
      if (h > y + 0.34) continue;
      if (h > top) top = h;
    }
    return top;
  };

  // 没有斜坡的二级台：正面撞上会被挤到一边并减速
  RunnerGame.prototype.checkPlatformFront = function () {
    if (this.state !== 'running') return;
    const p = this.player;
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      if (!pl.active || pl.ramp || pl.hit) continue;
      const front = pl.group.position.z + pl.halfL;
      if (front < -1.0 || front > -0.12) continue;
      if (Math.abs(p.x - pl.group.position.x) > pl.halfW + 0.2) continue;
      if (p.y > pl.h - 0.36) continue;
      pl.hit = true;
      const laneIdx = this.laneAtX(pl.group.position.x);
      const options = [laneIdx - 1, laneIdx + 1].filter(function (l) {
        return l >= 0 && l <= 2;
      });
      for (let k = 0; k < options.length; k++) {
        if (!this.platformInLane(options[k])) {
          p.lane = options[k];
          break;
        }
      }
      this.penalize('platform');
      this.showAlert('撞上高台！被挤到一边', 1.6);
      return;
    }
  };

  RunnerGame.prototype.updatePlayer = function (dt) {
    const p = this.player;
    if (p.air) {
      const prevY = p.y;
      p.vy += CFG.gravity * dt;
      p.y += p.vy * dt;
      if (p.vy <= 0) {
        const s = this.supportAt(p.x, prevY, 0);
        if (p.y <= s) {
          p.y = s;
          p.vy = 0;
          p.air = false;
          if (p.queuedSlide) {
            p.queuedSlide = false;
            p.sliding = true;
            p.slideT = CFG.slideTime;
            this.audio.slide();
          }
        }
      }
      if (p.y < 0) {
        p.y = 0;
        p.vy = 0;
        p.air = false;
      }
    } else {
      const s = this.supportAt(p.x, p.y, 0);
      if (s < p.y - 0.05) {
        p.air = true;
        p.vy = 0;
      } else {
        p.y = s;
      }
    }
    if (p.sliding) {
      p.slideT -= dt;
      if (p.slideT <= 0) p.sliding = false;
    }
    const targetX = LANES[p.lane];
    const k = 1 - Math.exp(-dt * 14);
    p.x += (targetX - p.x) * k;
  };

  RunnerGame.prototype.updatePlayerVisual = function (dt, dying) {
    const p = this.player;
    const m = this.models.yoimiya;
    this.playerRoot.position.set(p.x, p.y, 0);
    const lean = clamp((LANES[p.lane] - p.x) * 0.5, -0.3, 0.3);
    this.playerRoot.rotation.z = -lean;

    if (this.dyingKind === 'kneel' && dying) {
      const k = 1 - Math.exp(-dt * 5);
      this.playerRoot.rotation.y += (Math.PI - this.playerRoot.rotation.y) * k;
      this.playerRoot.rotation.z = 0;
      m.update(dt, 'kneel', 0);
      this.starGroup.visible = true;
      this.starGroup.rotation.y += dt * 3.4;
      this.starGroup.position.y = 1.5 + Math.sin(this.time * 4) * 0.03;
      for (let i = 0; i < this.stars.length; i++) {
        this.stars[i].material.opacity = 1;
      }
    } else {
      let mode = 'run';
      if (dying) mode = this.dyingKind === 'caught' ? 'crouch' : 'hit';
      else if (p.sliding) mode = 'slide';
      else if (p.air) mode = p.vy > 0 ? 'jump' : 'fall';
      m.update(dt, mode, clamp((this.speed - CFG.startSpeed) / (CFG.maxSpeed - CFG.startSpeed), 0, 1));
      this.starGroup.visible = false;
    }

    this.shadow.position.set(p.x, 0.035, 0);
    const s = clamp(1 - p.y * 0.24, 0.4, 1);
    this.shadow.scale.set(s, s, 1);
    this.shadow.material.opacity = 0.5 * s;

    if (this.powerup > 0) {
      // 护符：金色护罩
      this.aura.visible = true;
      this.aura.material.color.setHex(0xffa45c);
      const pulse = 1 + Math.sin(this.time * 10) * 0.08;
      this.aura.scale.set(2.4 * pulse, 2.4 * pulse, 1);
      this.aura.material.opacity = 0.45 + Math.sin(this.time * 12) * 0.12;
    } else if (this.dashT > 0) {
      // 冲刺：青色风环，跟护符明显区分
      this.aura.visible = true;
      this.aura.material.color.setHex(0x8fe6ff);
      const pulse = 1 + Math.sin(this.time * 16) * 0.14;
      this.aura.scale.set(2.0 * pulse, 2.0 * pulse, 1);
      this.aura.material.opacity = 0.5 + Math.sin(this.time * 18) * 0.16;
    } else {
      this.aura.visible = false;
    }
  };

  RunnerGame.prototype.updateChaser = function (dt, dying) {
    const root = this.chaserRoot;
    const p = this.player;

    if (this.dyingKind === 'kneel' && dying) {
      // 追到旁边站着，表示抓到了
      root.visible = true;
      const k = 1 - Math.exp(-dt * 5);
      root.position.x += (p.x + 1.02 - root.position.x) * k;
      root.position.z += (0.55 - root.position.z) * k;
      root.rotation.y += (Math.PI - root.rotation.y) * k;
      root.rotation.z = 0;
      this.models.sara.update(dt, 'idle', 0);
      return;
    }

    if (dying) {
      root.visible = true;
      const k = 1 - Math.exp(-dt * 5);
      root.position.x += (p.x - 0.32 - root.position.x) * k;
      root.position.z += (1.15 - root.position.z) * k;
      root.rotation.z = this.playerRoot.rotation.z * 0.5;
      this.models.sara.update(dt, 'idle', 0);
      return;
    }

    if (this.chaserGone) {
      root.visible = false;
      return;
    }

    root.visible = true;
    let tx, tz, mode = 'run', speedK = 0.6;
    if (this.chaserStayT > 0 || this.chaserCloseT > 0) {
      tx = -1.15 + p.x * 0.22;
      tz = 1.85;
      speedK = 1;
    } else if (this.runTime < CFG.chaserEscapeAt) {
      tx = -1.28 + p.x * 0.18;
      tz = 2.45 + Math.sin(this.time * 1.7) * 0.05;
    } else {
      // 追不上：向右前方脱出画面（保持景深，避免从画面底部漏出）
      tx = 7.4;
      tz = 1.55;
      mode = 'run';
      speedK = 0.3;
    }
    const k = 1 - Math.exp(-dt * (this.chaserStayT > 0 || this.chaserCloseT > 0 ? 5.5 : 2.2));
    root.position.x += (tx - root.position.x) * k;
    root.position.z += (tz - root.position.z) * k;
    root.rotation.z = this.playerRoot.rotation.z * 0.5;
    this.models.sara.update(dt, mode, speedK);

    if (!this.chaserStayT && !this.chaserCloseT && this.runTime > CFG.chaserEscapeAt && root.position.x > 5.4) {
      this.chaserGone = true;
      root.visible = false;
    }
  };

  RunnerGame.prototype.movePlatforms = function (dt, spd) {
    for (let i = 0; i < this.platforms.length; i++) {
      const pl = this.platforms[i];
      if (!pl.active) continue;
      pl.group.position.z += spd * dt;
      if (pl.group.position.z - pl.halfL > 14) {
        pl.active = false;
        pl.hit = false;
        pl.group.visible = false;
      }
    }
  };

  RunnerGame.prototype.moveObstacles = function (dt, spd, dying) {
    const list = this.activeObstacles;
    const p = this.player;
    let write = 0;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o.active) continue;
      const g = o.group.position;
      g.z += spd * dt;
      if (g.z > 15) {
        o.active = false;
        o.group.visible = false;
        continue;
      }
      if (!dying) {
        if (Math.abs(g.z) <= o.def.halfD + p.zHalf &&
          Math.abs(g.x - p.x) <= o.def.halfW + p.halfW) {
          let safe = false;
          if (o.def.kind === 'jump') safe = p.y > o.def.clearance;
          else if (o.def.kind === 'slide') safe = p.sliding || p.y > 1.62;
          else safe = p.y > o.def.top;
          if (!safe) {
            if (this.powerup > 0) {
              this.spawnBurst(g, true);
              this.audio.coin();
              o.active = false;
              o.group.visible = false;
              continue;
            }
            if (this.dashT > 0) {
              // 冲刺撞击：障碍被撞碎，但冲刺立即中断（不会摔倒）
              this.spawnBurst(g, true);
              this.audio.bump();
              this.dashT = 0;
              $('dashChip').classList.remove('show');
              this.showAlert('冲刺撞碎了障碍', 1.2);
              o.active = false;
              o.group.visible = false;
              continue;
            }
            list[write++] = o;
            this.startKneel(o.def.reason);
            // 剩余障碍保持原位，交给下一帧回收
            for (let j = i + 1; j < list.length; j++) {
              if (list[j].active) list[write++] = list[j];
            }
            list.length = write;
            return;
          }
        }
      }
      list[write++] = o;
    }
    list.length = write;
  };

  RunnerGame.prototype.moveCoins = function (dt, spd, dying) {
    const p = this.player;
    const py = p.y + 0.82;
    const mag = this.magnet > 0 && !dying;
    for (let i = 0; i < this.coinPool.length; i++) {
      const c = this.coinPool[i];
      if (!c.active) continue;
      const g = c.group.position;
      g.z += spd * dt;
      c.spin += dt * 2.6;
      c.group.rotation.y = c.spin;
      if (mag && g.z < 12 && g.z > -CFG.magnetRange) {
        const k = 1 - Math.exp(-dt * 5.5);
        g.x += (p.x - g.x) * k;
        g.y += (py - g.y) * k;
        c.baseY = g.y;
      } else {
        g.y = c.baseY + Math.sin(this.time * 3 + c.spin) * 0.08;
      }
      if (g.z > 13) {
        c.active = false;
        c.group.visible = false;
        continue;
      }
      if (dying) continue;
      const grab = mag ? 1.45 : 0.9;
      if (Math.abs(g.z) < 1.2 &&
        Math.abs(g.x - p.x) < grab &&
        Math.abs(g.y - py) < 1.4) {
        c.active = false;
        c.group.visible = false;
        this.mora += (this.mora2T > 0 ? 2 : 1);
        this.audio.coin();
      }
    }
  };

  RunnerGame.prototype.movePowerups = function (dt, spd, dying) {
    const p = this.player;
    const all = [this.charmPool, this.magnetPool, this.mora2Pool, this.dashPool];
    for (let a = 0; a < all.length; a++) {
      const pool = all[a];
      for (let i = 0; i < pool.length; i++) {
        const item = pool[i];
        if (!item.active) continue;
        item.group.position.z += spd * dt;
        item.group.rotation.y += dt * 1.8;
        item.group.position.y = item.baseY + Math.sin(this.time * 2.4) * 0.12;
        if (item.group.position.z > 13) {
          item.active = false;
          item.group.visible = false;
          continue;
        }
        if (dying) continue;
        const g = item.group.position;
        if (Math.abs(g.z) < 1.3 &&
          Math.abs(g.x - p.x) < 1.0 &&
          Math.abs(g.y - (p.y + 0.9)) < 1.6) {
          item.active = false;
          item.group.visible = false;
          this.spawnBurst(g, true);
          if (item.kind === 'magnet') {
            this.magnet = CFG.magnetTime;
            this.audio.magnet();
            $('magnetChip').classList.add('show');
            $('magnetTime').textContent = this.magnet.toFixed(1) + 's';
          } else if (item.kind === 'mora2') {
            this.mora2T = CFG.mora2Time;
            this.audio.power();
            $('moraChip').classList.add('show');
            $('moraTime').textContent = this.mora2T.toFixed(1) + 's';
            this.showAlert('双倍摩拉！', 1.4);
          } else if (item.kind === 'dash') {
            this.dashT = CFG.dashTime;
            this.audio.power();
            $('dashChip').classList.add('show');
            $('dashTime').textContent = this.dashT.toFixed(1) + 's';
            this.showAlert('疾风冲刺！', 1.4);
          } else {
            this.powerup = CFG.powerTime;
            this.audio.power();
            $('powerName').textContent = '烟花护符';
            $('powerWrap').classList.add('show');
          }
        }
      }
    }
  };

  RunnerGame.prototype.updatePowerup = function (dt) {
    if (this.powerup > 0) {
      this.powerup = Math.max(0, this.powerup - dt);
      const pct = this.powerup / CFG.powerTime;
      $('powerFill').style.width = (pct * 100).toFixed(1) + '%';
      $('powerTime').textContent = this.powerup.toFixed(1) + 's';
      if (this.powerup <= 0) {
        $('powerWrap').classList.remove('show');
        this.aura.visible = false;
      }
    }
    if (this.magnet > 0) {
      this.magnet = Math.max(0, this.magnet - dt);
      $('magnetTime').textContent = this.magnet.toFixed(1) + 's';
      if (this.magnet <= 0) $('magnetChip').classList.remove('show');
    }
    if (this.mora2T > 0) {
      this.mora2T = Math.max(0, this.mora2T - dt);
      $('moraTime').textContent = this.mora2T.toFixed(1) + 's';
      if (this.mora2T <= 0) $('moraChip').classList.remove('show');
    }
    if (this.dashT > 0) {
      this.dashT = Math.max(0, this.dashT - dt);
      $('dashTime').textContent = this.dashT.toFixed(1) + 's';
      if (this.dashT <= 0) $('dashChip').classList.remove('show');
    }
  };

  RunnerGame.prototype.updateHUD = function (dt) {
    this._hudT += dt;
    if (this._hudT < 0.08) return;
    this._hudT = 0;
    $('distCount').textContent = Math.floor(this.distance);
    $('orbCount').textContent = this.mora;
  };

  /* ---------------- 启动 ---------------- */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { window.runnerGame = new RunnerGame(); });
  } else {
    window.runnerGame = new RunnerGame();
  }
})();
