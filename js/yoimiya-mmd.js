/* 宵宫 / 九条裟罗 PMX：本地素材加载与跑酷骨骼动画。加载失败时保留程序化模型。 */
(function () {
  'use strict';
  const T = THREE;
  const IM = window.IM = window.IM || {};

  // 两个角色的 MMD 资源都结束后置 true，供等待界面决定何时退场
  IM.mmdLeft = 2;
  IM.mmdReady = false;
  function resolveMMD() {
    IM.mmdLeft = Math.max(0, IM.mmdLeft - 1);
    if (IM.mmdLeft === 0) IM.mmdReady = true;
  }

  function createRigUpdate(model, mesh, cfg) {
    cfg = cfg || {};
    const byName = Object.create(null);
    mesh.skeleton.bones.forEach(function (b) { byName[b.name] = b; });
    const B = {
      body: byName['上半身'],
      body2: byName['上半身2'],
      head: byName['頭'],
      legL: byName['左足'], legR: byName['右足'],
      kneeL: byName['左ひざ'], kneeR: byName['右ひざ'],
      ankleL: byName['左足首'], ankleR: byName['右足首'],
      armL: byName['左腕'], armR: byName['右腕'],
      elbowL: byName['左ひじ'], elbowR: byName['右ひじ']
    };

    // 头发与衣摆随动
    const hair = mesh.skeleton.bones.filter(function (b) { return /髪|髮|ポニー/.test(b.name); });
    const skirt = mesh.skeleton.bones.filter(function (b) { return /^裙|^スカート|^裾/.test(b.name); });

    // 天狗羽翼：按段记录，逐节递减摆幅
    const wings = [];
    if (cfg.wings) {
      mesh.skeleton.bones.forEach(function (b) {
        // 同时匹配「右翼_0_1」与「右翼下_0_1」两种分段命名
        const m = b.name.match(/^([左右])翼(?:下|_下)?_(\d+)_1$/);
        if (m) wings.push({ bone: b, dir: m[1] === '右' ? 1 : -1, seg: parseInt(m[2], 10) });
      });
    }

    // MMD 模型把蒙皮权重放在 D 骨上（追加変形），未使用 MMDAnimationHelper 时
    // 基础骨骼（足/ひざ/足首…）的旋转不会传到网格，必须每帧同步给对应的 D 骨
    const mirror = [];
    mesh.skeleton.bones.forEach(function (b) {
      if (!/D$/.test(b.name)) return;
      const base = byName[b.name.slice(0, -1)];
      if (base) mirror.push({ base: base, d: b });
    });

    const cur = Object.create(null);
    const keys = [
      'legL', 'legR', 'kneeL', 'kneeR', 'ankleL', 'ankleR',
      'armLx', 'armRx', 'armLz', 'armRz', 'elbowL', 'elbowR',
      'bodyX', 'bodyY', 'headX', 'rootY'
    ];
    keys.forEach(function (k) { cur[k] = 0; });
    const baseY = cfg.baseY || 0;

    function rot(b, x, y, z) {
      if (b) b.rotation.set(x, y || 0, z || 0);
    }

    return function (dt, mode, speedK) {
      speedK = speedK || 0;
      this.phase += dt * (mode === 'run' ? 8.2 + speedK * 8 : 2.0);
      const s = Math.sin(this.phase);
      const c = Math.cos(this.phase);
      const tgt = {
        legL: 0, legR: 0, kneeL: 0, kneeR: 0, ankleL: 0, ankleR: 0,
        armLx: 0, armRx: 0, armLz: -0.34, armRz: 0.34,
        elbowL: 0.1, elbowR: 0.1,
        bodyX: 0, bodyY: 0, headX: 0, rootY: 0
      };

      if (mode === 'run') {
        tgt.legL = s * 0.78;
        tgt.legR = -s * 0.78;
        tgt.kneeL = -Math.max(0, -s) * 1.12;
        tgt.kneeR = -Math.max(0, s) * 1.12;
        tgt.ankleL = -tgt.legL * 0.2 - tgt.kneeL * 0.35;
        tgt.ankleR = -tgt.legR * 0.2 - tgt.kneeR * 0.35;
        tgt.armLx = -s * 0.64;
        tgt.armRx = s * 0.64;
        tgt.armLz = -0.42;
        tgt.armRz = 0.42;
        tgt.elbowL = 0.72 + Math.max(0, s) * 0.28;
        tgt.elbowR = 0.72 + Math.max(0, -s) * 0.28;
        tgt.bodyX = 0.12;
        tgt.bodyY = Math.abs(c) * 0.026;
        tgt.headX = -0.06;
      } else if (mode === 'jump') {
        tgt.legL = -0.42;
        tgt.legR = 0.58;
        tgt.kneeL = -0.92;
        tgt.kneeR = -0.24;
        tgt.armLx = -0.3;
        tgt.armRx = -0.3;
        tgt.armLz = 1.72;
        tgt.armRz = -1.72;
        tgt.elbowL = 0.18;
        tgt.elbowR = 0.18;
        tgt.bodyX = 0.06;
        tgt.headX = 0.08;
      } else if (mode === 'fall') {
        tgt.legL = -0.22;
        tgt.legR = 0.34;
        tgt.kneeL = -0.35;
        tgt.kneeR = -0.52;
        tgt.armLz = 1.35;
        tgt.armRz = -1.35;
        tgt.elbowL = 0.28;
        tgt.elbowR = 0.28;
        tgt.bodyX = -0.04;
        tgt.headX = -0.04;
      } else if (mode === 'slide') {
        tgt.rootY = -0.58;
        tgt.bodyX = -0.88;
        tgt.legL = -1.12;
        tgt.legR = -1.28;
        tgt.kneeL = 0.18;
        tgt.kneeR = 0.3;
        tgt.armLx = -0.42;
        tgt.armRx = -0.42;
        tgt.armLz = -0.78;
        tgt.armRz = 0.78;
        tgt.elbowL = 0.62;
        tgt.elbowR = 0.62;
        tgt.headX = 0.48;
      } else if (mode === 'hit') {
        tgt.rootY = 0.06;
        tgt.bodyX = -0.42;
        tgt.legL = -0.55;
        tgt.legR = 0.38;
        tgt.kneeL = -0.45;
        tgt.armLz = 1.1;
        tgt.armRz = -1.1;
        tgt.headX = 0.24;
      } else if (mode === 'crouch') {
        // 被抓固定为公主蹲：双腿完全对称，避免与跑步姿势混算出穿模
        tgt.rootY = -0.3;
        tgt.bodyX = 0.2;
        tgt.bodyY = 0;
        tgt.headX = 0.22;
        tgt.legL = -0.85;
        tgt.legR = -0.85;
        tgt.kneeL = -1.28;
        tgt.kneeR = -1.28;
        tgt.ankleL = 0.56;
        tgt.ankleR = 0.56;
        tgt.armLx = -0.3;
        tgt.armRx = -0.3;
        tgt.armLz = -0.3;
        tgt.armRz = 0.3;
        tgt.elbowL = 1.2;
        tgt.elbowR = 1.2;
      } else if (mode === 'firework') {
        // 主界面小演出（3 秒一轮）：抬手点烟花 → 用力抛出 → 仰头看 → 收回待机
        this.menuT = (this.menuT || 0) + dt;
        const u = this.menuT % 3.0;
        const seg = function (a, b) { return Math.min(1, Math.max(0, (u - a) / (b - a))); };
        const ss = function (x) { return x * x * (3 - 2 * x); };
        const lift = ss(seg(0.3, 0.8));                    // 右手抬到胸前
        const flick = Math.sin(seg(0.8, 1.02) * Math.PI);   // 点燃时手腕轻抖
        const throwUp = ss(seg(1.02, 1.28));                // 把烟花抛向空中
        const back = ss(seg(2.3, 2.95));                    // 收回待机
        const k = throwUp * (1 - back);                     // 抛出程度
        const m = lift * (1 - throwUp);                     // 举到胸前程度

        tgt.armRz = 0.46 - m * 0.62 - k * 2.02;
        tgt.armRx = -0.3 - m * 0.62 - flick * 0.16 - k * 0.12;
        tgt.elbowR = 0.55 + m * 0.95 - k * 0.48;
        tgt.armLz = -0.44 + k * 1.72;
        tgt.armLx = -0.28 - k * 0.28;
        tgt.elbowL = 0.55 - k * 0.22;
        tgt.headX = -0.1 + m * 0.2 - k * 0.28;
        tgt.bodyX = 0.02 - k * 0.08;
        tgt.bodyY = Math.sin(this.menuT * 1.9) * 0.012;
        tgt.legL = 0.06;
        tgt.legR = -0.06;
        tgt.ankleL = -0.02;
        tgt.ankleR = 0.02;
      } else if (mode === 'startle') {
        // 被九条发现：惊起后仰
        tgt.rootY = 0.03;
        tgt.bodyX = -0.14;
        tgt.headX = -0.24;
        tgt.armLx = -0.85;
        tgt.armRx = -0.85;
        tgt.armLz = 1.88;
        tgt.armRz = -1.88;
        tgt.elbowL = 0.5;
        tgt.elbowR = 0.5;
        tgt.legL = -0.24;
        tgt.legR = 0.32;
        tgt.kneeL = -0.5;
        tgt.kneeR = -0.3;
      } else if (mode === 'kneel') {
        // 摔倒被抓：与公主蹲同一套对称姿态，避免残留跑步步态造成穿模
        tgt.rootY = -0.3;
        tgt.bodyX = 0.2;
        tgt.bodyY = 0;
        tgt.headX = 0.22;
        tgt.legL = -0.85;
        tgt.legR = -0.85;
        tgt.kneeL = -1.28;
        tgt.kneeR = -1.28;
        tgt.ankleL = 0.56;
        tgt.ankleR = 0.56;
        tgt.armLx = -0.3;
        tgt.armRx = -0.3;
        tgt.armLz = -0.3;
        tgt.armRz = 0.3;
        tgt.elbowL = 1.2;
        tgt.elbowR = 1.2;
      } else {
        tgt.bodyY = Math.sin(this.phase * 0.8) * 0.01;
        tgt.armLx = Math.sin(this.phase * 0.8) * 0.035;
        tgt.armRx = -Math.sin(this.phase * 0.8) * 0.035;
        tgt.headX = Math.sin(this.phase * 0.62) * 0.035;
      }

      // 进入公主蹲时直接吸附到目标姿态，避免残留跑步步态造成腿部穿模
      const snap = (mode === 'crouch' || mode === 'kneel') && this._lastMode !== mode;
      this._lastMode = mode;
      const k = snap ? 1 : 1 - Math.exp(-dt * 15);
      keys.forEach(function (key) { cur[key] += (tgt[key] - cur[key]) * k; });
      rot(B.legL, cur.legL, 0, 0);
      rot(B.legR, cur.legR, 0, 0);
      rot(B.kneeL, cur.kneeL, 0, 0);
      rot(B.kneeR, cur.kneeR, 0, 0);
      rot(B.ankleL, cur.ankleL, 0, 0);
      rot(B.ankleR, cur.ankleR, 0, 0);
      rot(B.armL, cur.armLx, 0, cur.armLz);
      rot(B.armR, cur.armRx, 0, cur.armRz);
      rot(B.elbowL, cur.elbowL, 0, 0);
      rot(B.elbowR, cur.elbowR, 0, 0);
      rot(B.body, cur.bodyX, s * (mode === 'run' ? 0.035 : 0), 0);
      rot(B.body2, cur.bodyX * 0.28, 0, 0);
      rot(B.head, cur.headX, 0, Math.sin(this.phase * 0.9) * 0.022);
      mesh.position.y = baseY + cur.rootY + cur.bodyY;
      // 关键：把基础骨骼姿态同步到 D 骨，网格才会真正动起来
      for (let i = 0; i < mirror.length; i++) {
        mirror[i].d.rotation.copy(mirror[i].base.rotation);
      }

      const motion = mode === 'run' ? 1 : (mode === 'kneel' ? 0.12 : 0.45);
      for (let i = 0; i < hair.length; i++) {
        const sway = Math.sin(this.phase * 1.35 - i * 0.42);
        hair[i].rotation.x = -0.025 * motion + sway * 0.045 * motion;
        hair[i].rotation.z = Math.cos(this.phase * 1.1 - i * 0.35) * 0.028 * motion;
      }
      for (let i = 0; i < skirt.length; i++) {
        skirt[i].rotation.x = Math.sin(this.phase * 1.5 - i * 0.5) * 0.035 * motion;
      }
      if (wings.length) {
        const flap = Math.sin(this.phase * (mode === 'run' ? 2.1 : 1.0)) * 0.035;
        for (let i = 0; i < wings.length; i++) {
          const w = wings[i];
          const amp = 0.018 + flap * (1 - w.seg * 0.08);
          w.bone.rotation.z = w.dir * amp;
          w.bone.rotation.x = -0.01 * motion;
        }
      }
    };
  }

  function attach(model, url, cfg) {
    if (!T.MMDLoader || window.location.protocol === 'file:') { resolveMMD(); return; }
    cfg = cfg || {};
    const manager = new T.LoadingManager();
    let pendingMesh = null, resourcesReady = false, attached = false;

    function attachMesh() {
      if (!pendingMesh || !resourcesReady || attached) return;
      attached = true;
      const mesh = pendingMesh;
      mesh.scale.setScalar(cfg.scale || 0.1);
      mesh.rotation.y = Math.PI;
      mesh.position.y = cfg.baseY || 0;
      mesh.frustumCulled = false;
      model.pivot.visible = false;
      model.root.add(mesh);
      model.mmd = mesh;
      model.bow = null;
      model.isMMD = true;
      model.update = createRigUpdate(model, mesh, cfg);
      resolveMMD();
    }

    manager.onLoad = function () {
      resourcesReady = true;
      attachMesh();
    };

    new T.MMDLoader(manager).load(url, function (mesh) {
      pendingMesh = mesh;
      attachMesh();
    }, undefined, function (error) {
      console.warn(url + ' 加载失败，继续使用程序化模型。', error);
      resolveMMD();
    });
  }

  IM.attachYoimiyaMMD = function (model) {
    attach(model, 'assets/yoimiya/宵宫.pmx', { scale: 0.1, baseY: 0.003 });
  };

  IM.attachSaraMMD = function (model) {
    attach(model, 'assets/sara/九条裟罗.pmx', { scale: 0.09, baseY: 0.002, wings: true });
  };
})();
