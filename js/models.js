/* =========================================================
   稻妻 · 烟火疾行  —  程序化建模（角色 / 障碍 / 街景）
   所有模型均由基础几何体在代码中搭建，无外部美术资源
   ========================================================= */
(function () {
  'use strict';
  const T = THREE;
  const IM = window.IM = window.IM || {};

  /* ---------- 卡通材质（4 阶明暗） ---------- */
  const gradData = new Uint8Array([
    86, 86, 86, 255,
    150, 150, 150, 255,
    214, 214, 214, 255,
    255, 255, 255, 255
  ]);
  const gradientMap = new T.DataTexture(gradData, 4, 1, T.RGBAFormat);
  gradientMap.minFilter = gradientMap.magFilter = T.NearestFilter;
  gradientMap.needsUpdate = true;

  const toonMat = new T.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap });
  const glowMat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  IM.toonMat = toonMat;
  IM.glowMat = glowMat;

  /* ---------- 几何体快捷方式 ---------- */
  const G = IM.geo = {
    box: (w, h, d) => new T.BoxGeometry(w, h, d),
    cyl: (rt, rb, h, seg) => new T.CylinderGeometry(rt, rb, h, seg || 8),
    sph: (r, ws, hs) => new T.SphereGeometry(r, ws || 12, hs || 9),
    cone: (r, h, seg) => new T.ConeGeometry(r, h, seg || 8),
    ico: (r, det) => new T.IcosahedronGeometry(r, det || 0),
    torus: (r, tube, rs, ts, arc) => new T.TorusGeometry(r, tube, rs || 6, ts || 16,
      arc === undefined ? Math.PI * 2 : arc),
    octa: (r) => new T.OctahedronGeometry(r, 0),
    cap: (r, len, cs, rs) => new T.CapsuleGeometry(r, len, cs || 4, rs || 12),
    lathe: (pts, seg) => new T.LatheGeometry(pts.map((p) => new T.Vector2(p[0], p[1])), seg || 18)
  };

  /* p(geo, color, x,y,z, rx,ry,rz, sx,sy,sz) */
  IM.p = function (geo, color, x, y, z, rx, ry, rz, sx, sy, sz) {
    return {
      geo: geo, color: color,
      pos: [x || 0, y || 0, z || 0],
      rot: [rx || 0, ry || 0, rz || 0],
      scale: [sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz]
    };
  };

  /* ---------- 几何合并 ---------- */
  class Accum {
    constructor() { this.pos = []; this.nor = []; this.col = []; }
    addPart(p, base) {
      let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      const m = new T.Matrix4().compose(
        new T.Vector3(p.pos[0], p.pos[1], p.pos[2]),
        new T.Quaternion().setFromEuler(new T.Euler(p.rot[0], p.rot[1], p.rot[2])),
        new T.Vector3(p.scale[0], p.scale[1], p.scale[2])
      );
      if (base) m.premultiply(base);
      g.applyMatrix4(m);
      const pa = g.attributes.position.array;
      const na = g.attributes.normal.array;
      const c = new T.Color(p.color);
      for (let i = 0; i < pa.length; i += 3) {
        this.pos.push(pa[i], pa[i + 1], pa[i + 2]);
        this.nor.push(na[i], na[i + 1], na[i + 2]);
        this.col.push(c.r, c.g, c.b);
      }
      g.dispose();
    }
    addGeo(g) {
      const pa = g.attributes.position.array;
      const na = g.attributes.normal.array;
      const ca = g.attributes.color.array;
      for (let i = 0; i < pa.length; i++) {
        this.pos.push(pa[i]);
        this.nor.push(na[i]);
        this.col.push(ca[i]);
      }
    }
    build() {
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
      geo.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
      geo.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
      geo.computeBoundingSphere();
      return geo;
    }
  }
  const someGlow = (parts) => parts.filter(p => !p.glow);
  const glowOnly = (parts) => parts.filter(p => p.glow);

  function buildGeom(parts, base) {
    const a = new Accum();
    for (let i = 0; i < parts.length; i++) a.addPart(parts[i], base);
    return a.build();
  }

  /* 描边（反向外壳）：沿法线外扩后渲染背面，得到干净的动漫轮廓线 */
  const outlineMat = new T.MeshBasicMaterial({
    color: 0x1b1524, side: T.BackSide, toneMapped: false, fog: true
  });
  function expandGeo(geo, t) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', geo.attributes.position.clone());
    g.setAttribute('normal', geo.attributes.normal.clone());
    g.setAttribute('color', geo.attributes.color.clone());
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) {
      p[i] += n[i] * t;
      p[i + 1] += n[i + 1] * t;
      p[i + 2] += n[i + 2] * t;
    }
    g.computeBoundingSphere();
    return g;
  }

  function buildGroup(parts, outline) {
    const g = new T.Group();
    const solid = someGlow(parts), glow = glowOnly(parts);
    if (solid.length) {
      const geo = buildGeom(solid);
      g.add(new T.Mesh(geo, toonMat));
      if (outline) g.add(new T.Mesh(expandGeo(geo, outline), outlineMat));
    }
    if (glow.length) g.add(new T.Mesh(buildGeom(glow), glowMat));
    return g;
  }

  IM.buildGeom = buildGeom;
  IM.buildGroup = buildGroup;
  IM.mergeGeos = function (list) {
    const a = new Accum();
    for (let i = 0; i < list.length; i++) {
      if (list[i]) a.addGeo(list[i]);
    }
    return a.build();
  };
  IM.buildFromParts = function (def) {
    const parts = [];
    (def.solid || []).forEach(function (p) { parts.push(p); });
    // 标记发光部件，避免被并进普通受光网格（灯笼/晶簇的亮部会变暗）
    (def.glow || []).forEach(function (p) { p.glow = true; parts.push(p); });
    return buildGroup(parts);
  };

  /* =========================================================
     公共贴图
     ========================================================= */
  function radialTex(inner, outer, size) {
    const c = document.createElement('canvas');
    c.width = c.height = size || 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(c.width / 2, c.height / 2, 0, c.width / 2, c.height / 2, c.width / 2);
    g.addColorStop(0, inner);
    g.addColorStop(0.45, outer);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, c.width, c.height);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  const softGlowTex = radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0.35)', 128);
  IM.softGlowTex = softGlowTex;
  const shadowTex = radialTex('rgba(0,0,0,0.75)', 'rgba(0,0,0,0.32)', 128);
  IM.shadowTex = shadowTex;

  IM.makeShadow = function (r) {
    const m = new T.Mesh(
      new T.PlaneGeometry(r * 2, r * 2),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.55, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.02;
    m.renderOrder = 2;
    return m;
  };

  /* =========================================================
     角色配色
     ========================================================= */
  const PAL = {
    yoimiya: {
      skin: 0xf9d7c0, skin2: 0xf3cbae, shade: 0xe2ab8c,
      hair: 0xf4c361, hair2: 0xffd98a, hair3: 0xd99a3c, hairDark: 0x9c6a24,
      hairTip: 0xef8a3a,
      orange: 0xef5a2c, orange2: 0xc8401f, white: 0xfffbf2, cream: 0xfbf1dc,
      red: 0xc9382c, red2: 0xa52a22, gold: 0xe8b95c, gold2: 0xf5d68e,
      ink: 0x2a2233, dark: 0x261f30, bandage: 0xf0e0c6,
      eye: 0xf0a63c, eye2: 0xc06a1c, lash: 0x3a2530, mouth: 0xb85f58,
      purple: 0x8f6ac4, purple2: 0xb594e0, pink: 0xf3a49c, glow: 0xffb552
    },
    sara: {
      skin: 0xf7d6c2, skin2: 0xf0c6ad, shade: 0xdda98f,
      hair: 0x2d2a4c, hair2: 0x443c6e, hair3: 0x1c1935, hairDark: 0x161330,
      hairTip: 0x7c5cae,
      white: 0xf4efe6, cream: 0xe4dccb, navy: 0x22203f, navy2: 0x302c58, navy3: 0x191730,
      purple: 0x5b4488, purple2: 0x8a6cc4, red: 0xc23a2e, red2: 0x9e2a22,
      gold: 0xe0bb63, gold2: 0xf2d894,
      ink: 0x141220, black: 0x0f0e17, eye: 0xeec257, eye2: 0xb8862a,
      lash: 0x241c30, mouth: 0xb06a67, pink: 0xeaa79c, glow: 0xb289ff
    }
  };

  /* =========================================================
     角色：腿部 / 手臂 / 躯干 / 头部
     ========================================================= */
  function legParts(C, isYo, dir) {
    const out = [];
    if (isYo) {
      /* 宵宫：短裤 + 裸露大腿 + 单腿绷带 + 草履 */
      out.push(IM.p(G.cap(0.076, 0.2, 4, 14), C.skin, 0, -0.16, 0, 0, 0, 0, 1, 1, 0.95));
      // 短裤裤脚
      out.push(IM.p(G.cyl(0.094, 0.088, 0.17, 14), C.dark, 0, -0.045, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.cyl(0.096, 0.096, 0.02, 14), C.gold, 0, -0.128, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.box(0.05, 0.16, 0.02), C.orange, dir * 0.07, -0.06, -0.075, 0, 0, dir * 0.1));
      // 膝 / 小腿
      out.push(IM.p(G.sph(0.068, 12, 10), C.skin, 0, -0.37, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.cap(0.06, 0.24, 4, 14), C.skin, 0, -0.59, 0, 0, 0, 0, 1, 1, 0.95));
      // 脚踝
      out.push(IM.p(G.cyl(0.05, 0.056, 0.08, 12), C.skin, 0, -0.795, 0));
      if (dir < 0) {
        // 左小腿绷带缠绕
        for (let i = 0; i < 4; i++) {
          out.push(IM.p(G.cyl(0.064, 0.062, 0.048, 12), C.bandage,
            0, -0.5 - i * 0.058, 0, 0.1 * i, 0.08 * (i % 2 ? 1 : -1), 0));
        }
        out.push(IM.p(G.cyl(0.066, 0.066, 0.018, 12), C.red, 0, -0.745, 0));
      } else {
        out.push(IM.p(G.cyl(0.064, 0.062, 0.026, 12), C.red, 0, -0.72, 0));
        out.push(IM.p(G.box(0.03, 0.03, 0.02), C.gold, 0.045, -0.7, -0.035));
      }
      // 脚
      out.push(IM.p(G.box(0.112, 0.05, 0.19), C.skin, 0, -0.833, -0.045, 0.06, 0, 0));
      // 草履
      out.push(IM.p(G.box(0.132, 0.042, 0.26), C.cream, 0, -0.861, -0.052));
      out.push(IM.p(G.box(0.142, 0.022, 0.075), C.red, 0, -0.847, -0.12));
      out.push(IM.p(G.box(0.048, 0.046, 0.03), C.gold, 0, -0.838, -0.088));
      out.push(IM.p(G.box(0.1, 0.03, 0.05), C.gold, 0, -0.872, 0.05));
      out.push(IM.p(G.cyl(0.02, 0.02, 0.11, 6), C.red, 0, -0.843, -0.05, 0, 0, Math.PI / 2));
    } else {
      /* 九条裟罗：深蓝军装长裤 + 红木屐 */
      out.push(IM.p(G.cyl(0.098, 0.082, 0.4, 14), C.navy, 0, -0.17, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.cyl(0.086, 0.086, 0.035, 14), C.purple, 0, -0.3, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.sph(0.072, 12, 10), C.navy2, 0, -0.4, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.cyl(0.074, 0.06, 0.33, 14), C.navy, 0, -0.59, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.box(0.014, 0.4, 0.014), C.gold, dir * 0.06, -0.3, 0.04, 0, 0, dir * 0.03));
      out.push(IM.p(G.box(0.05, 0.05, 0.016), C.gold, dir * 0.062, -0.45, 0.045));
      // 白色脚踝 + 金边
      out.push(IM.p(G.cyl(0.058, 0.062, 0.07, 12), C.white, 0, -0.785, 0));
      out.push(IM.p(G.cyl(0.064, 0.064, 0.015, 12), C.gold, 0, -0.75, 0));
      // 脚背
      out.push(IM.p(G.box(0.104, 0.048, 0.17), C.skin, 0, -0.83, -0.055, 0.06, 0, 0));
      // 红色高齿木屐
      out.push(IM.p(G.box(0.142, 0.048, 0.27), C.red, 0, -0.862, -0.042));
      out.push(IM.p(G.box(0.148, 0.02, 0.28), C.red2, 0, -0.888, -0.042));
      out.push(IM.p(G.box(0.098, 0.05, 0.028), C.gold, 0, -0.898, -0.128));
      out.push(IM.p(G.box(0.098, 0.05, 0.028), C.gold, 0, -0.898, 0.045));
      out.push(IM.p(G.box(0.088, 0.018, 0.13), C.gold, 0, -0.842, -0.07, 0.2, 0, 0));
      out.push(IM.p(G.cyl(0.018, 0.018, 0.1, 6), C.red, 0, -0.826, -0.05, 0, 0, Math.PI / 2));
    }
    return out;
  }

  function armParts(C, isYo, dir) {
    const out = [];
    if (isYo && dir < 0) {
      /* 宵宫左臂：裸露 + 绷带 + 红护腕 */
      out.push(IM.p(G.sph(0.074, 12, 10), C.skin, 0, -0.012, 0, 0, 0, 0, 1, 0.92, 0.92));
      out.push(IM.p(G.cap(0.052, 0.15, 4, 12), C.skin, 0, -0.14, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.cyl(0.057, 0.055, 0.055, 12), C.bandage, 0, -0.105, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.cyl(0.055, 0.053, 0.04, 12), C.bandage, 0, -0.175, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.box(0.045, 0.022, 0.022), C.orange, dir * 0.03, -0.14, -0.045, 0, 0, 0.3));
      out.push(IM.p(G.sph(0.048, 10, 8), C.skin, 0, -0.28, 0));
      out.push(IM.p(G.cap(0.043, 0.14, 4, 12), C.skin, 0, -0.395, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.cyl(0.048, 0.045, 0.042, 12), C.red, 0, -0.5, 0));
      out.push(IM.p(G.cyl(0.049, 0.049, 0.012, 12), C.gold, 0, -0.48, 0));
      // 手
      out.push(IM.p(G.sph(0.048, 10, 8), C.skin, 0, -0.552, -0.004, 0, 0, 0, 0.82, 1.15, 0.7));
      out.push(IM.p(G.box(0.026, 0.052, 0.026), C.skin, dir * 0.036, -0.56, -0.012, 0, 0, dir * 0.55));
      for (let i = 0; i < 3; i++) {
        out.push(IM.p(G.box(0.014, 0.03, 0.016), C.skin, (i - 1) * 0.017, -0.596, -0.012));
      }
    } else if (isYo) {
      /* 宵宫右臂：宽大和服袖 + 白色袖口 + 烟花纹 */
      out.push(IM.p(G.sph(0.082, 12, 10), C.orange, 0, -0.012, 0, 0, 0, 0, 1, 0.85, 0.9));
      out.push(IM.p(G.cyl(0.088, 0.152, 0.34, 14), C.orange, 0, -0.19, 0, 0, 0, 0, 1, 1, 0.88));
      out.push(IM.p(G.cyl(0.154, 0.15, 0.04, 14), C.white, 0, -0.37, 0, 0, 0, 0, 1, 1, 0.88));
      out.push(IM.p(G.torus(0.148, 0.009, 5, 20), C.gold, 0, -0.352, 0, Math.PI / 2, 0, 0, 1, 1, 0.88));
      out.push(IM.p(G.cyl(0.058, 0.07, 0.05, 12), C.orange2, 0, -0.398, 0, 0, 0, 0, 1, 1, 0.9));
      // 手
      out.push(IM.p(G.cap(0.04, 0.1, 4, 12), C.skin, 0, -0.445, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.sph(0.047, 10, 8), C.skin, 0, -0.522, -0.004, 0, 0, 0, 0.82, 1.12, 0.7));
      out.push(IM.p(G.box(0.026, 0.05, 0.026), C.skin, dir * 0.034, -0.53, -0.012, 0, 0, -dir * 0.55));
      for (let i = 0; i < 3; i++) {
        out.push(IM.p(G.box(0.014, 0.028, 0.016), C.skin, (i - 1) * 0.017, -0.566, -0.012));
      }
      // 烟花纹样
      out.push(IM.p(G.sph(0.016, 8, 6), C.gold, 0.055, -0.2, -0.125));
      out.push(IM.p(G.sph(0.011, 6, 5), C.orange2, 0.095, -0.26, -0.118));
      out.push(IM.p(G.sph(0.009, 6, 5), C.gold2, 0.02, -0.29, -0.13));
    } else {
      /* 九条裟罗：军装长袖 + 金肩章 + 白手套 */
      out.push(IM.p(G.box(0.19, 0.055, 0.21), C.navy2, dir * 0.02, 0.005, 0, 0, 0, -dir * 0.18));
      out.push(IM.p(G.box(0.185, 0.02, 0.205), C.gold, dir * 0.022, 0.035, 0, 0, 0, -dir * 0.18));
      out.push(IM.p(G.box(0.155, 0.04, 0.185), C.navy3, dir * 0.03, -0.028, 0, 0, 0, -dir * 0.2));
      for (let i = 0; i < 3; i++) {
        out.push(IM.p(G.cyl(0.008, 0.008, 0.07, 6), C.gold,
          dir * (0.12 + i * 0.026), -0.062 - i * 0.004, -0.06 + i * 0.05));
      }
      out.push(IM.p(G.cap(0.054, 0.14, 4, 12), C.navy, 0, -0.15, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.cyl(0.057, 0.057, 0.02, 12), C.gold, 0, -0.11, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.box(0.012, 0.18, 0.012), C.purple2, dir * 0.04, -0.16, -0.04));
      out.push(IM.p(G.sph(0.048, 10, 8), C.navy2, 0, -0.28, 0));
      out.push(IM.p(G.cap(0.043, 0.14, 4, 12), C.navy, 0, -0.395, 0, 0, 0, 0, 1, 1, 0.95));
      out.push(IM.p(G.cyl(0.049, 0.047, 0.045, 12), C.white, 0, -0.5, 0));
      out.push(IM.p(G.cyl(0.05, 0.05, 0.012, 12), C.gold, 0, -0.478, 0));
      // 白手套
      out.push(IM.p(G.sph(0.047, 10, 8), C.white, 0, -0.55, -0.004, 0, 0, 0, 0.82, 1.12, 0.7));
      out.push(IM.p(G.box(0.026, 0.048, 0.026), C.white, dir * 0.034, -0.558, -0.012, 0, 0, -dir * 0.55));
      for (let i = 0; i < 3; i++) {
        out.push(IM.p(G.box(0.014, 0.028, 0.016), C.white, (i - 1) * 0.017, -0.593, -0.012));
      }
    }
    return out;
  }

  function bowParts(C, accent) {
    const out = [];
    const cx = 0.02, cy = 1.07, cz = 0.2;
    const tilt = 0.36;
    const rotZ = tilt;
    const sq = 0.42; // 横向压扁，让弓身修长而非圆环
    const cs = Math.cos(tilt), sn = Math.sin(tilt);
    out.push(IM.p(G.torus(0.33, 0.016, 5, 24, Math.PI * 0.98), C.red2, cx, cy, cz, 0, 0, rotZ, sq, 1, 1));
    // 弓弦（连接两梢）
    const tipX = 0.004;
    out.push(IM.p(G.box(0.005, 0.66, 0.005), C.cream,
      cx + tipX * cs, cy + tipX * sn, cz, 0, 0, tilt));
    // 握把
    const gx = cx + 0.33 * sq * cs, gy = cy + 0.33 * sq * sn;
    out.push(IM.p(G.box(0.024, 0.09, 0.03), C.ink, gx, gy, cz, 0, 0, tilt));
    out.push(IM.p(G.box(0.03, 0.026, 0.034), accent || C.gold, gx, gy + 0.048, cz));
    out.push(IM.p(G.box(0.03, 0.026, 0.034), accent || C.gold, gx, gy - 0.048, cz));
    // 弓梢
    const ax = tipX * cs, ay = tipX * sn;
    const bx = -0.33 * sn, by = 0.33 * cs;
    out.push(IM.p(G.sph(0.018, 8, 6), accent || C.gold, cx + ax + bx, cy + ay + by, cz, 0, 0, 0, 1, 1.8, 1));
    out.push(IM.p(G.sph(0.018, 8, 6), accent || C.gold, cx + ax - bx, cy + ay - by, cz, 0, 0, 0, 1, 1.8, 1));
    return out;
  }

  function torsoParts(C, isYo) {
    const out = [];
    if (isYo) {
      /* 宵宫：橙色和服 + 胸口绷带 + 红腰带大蝴蝶结 + 背负长弓 */
      out.push(IM.p(G.lathe([[0, 0.84], [0.136, 0.855], [0.148, 0.9], [0.152, 0.98],
        [0.166, 1.08], [0.182, 1.18], [0.188, 1.27], [0.176, 1.335],
        [0.13, 1.375], [0.06, 1.392], [0, 1.398]], 22),
        C.orange, 0, 0, 0, 0, 0, 0, 1, 1, 0.8));
      // 锁骨与胸口皮肤
      out.push(IM.p(G.sph(0.14, 16, 12), C.skin, 0, 1.3, -0.025, 0, 0, 0, 1, 0.5, 0.62));
      out.push(IM.p(G.box(0.05, 0.06, 0.02), C.shade, 0, 1.325, -0.128));
      // 胸口绷带
      for (let i = 0; i < 3; i++) {
        out.push(IM.p(G.cyl(0.184 - i * 0.002, 0.188 - i * 0.002, 0.062, 20), C.bandage,
          0, 1.1 + i * 0.071, 0, 0, i * 0.02, 0, 1, 1, 0.8));
      }
      out.push(IM.p(G.box(0.052, 0.05, 0.03), C.bandage, 0.108, 1.235, -0.13, 0, 0, 0.5));
      out.push(IM.p(G.box(0.03, 0.12, 0.02), C.bandage, 0.126, 1.195, -0.135, 0, 0, 0.22));
      out.push(IM.p(G.box(0.03, 0.1, 0.02), C.bandage, 0.142, 1.21, -0.14, 0, 0, -0.16));
      // 白色内领 V
      out.push(IM.p(G.box(0.036, 0.25, 0.03), C.white, -0.058, 1.255, -0.143, 0, 0, 0.36));
      out.push(IM.p(G.box(0.036, 0.25, 0.03), C.white, 0.058, 1.255, -0.143, 0, 0, -0.36));
      // 橙色外领
      out.push(IM.p(G.box(0.082, 0.31, 0.045), C.orange2, -0.092, 1.25, -0.128, 0, 0, 0.34));
      out.push(IM.p(G.box(0.082, 0.31, 0.045), C.orange2, 0.092, 1.25, -0.128, 0, 0, -0.34));
      // 金色衣缘
      out.push(IM.p(G.box(0.014, 0.31, 0.022), C.gold, -0.13, 1.25, -0.152, 0, 0, 0.34));
      out.push(IM.p(G.box(0.014, 0.31, 0.022), C.gold, 0.13, 1.25, -0.152, 0, 0, -0.34));
      // 露肩（左）
      out.push(IM.p(G.sph(0.088, 12, 10), C.skin, -0.174, 1.325, 0, 0, 0, 0, 1, 0.85, 0.9));
      // 右肩橙色小披肩
      out.push(IM.p(G.sph(0.09, 12, 10), C.orange, 0.174, 1.325, 0, 0, 0, 0, 1, 0.85, 0.9));
      // 红腰带
      out.push(IM.p(G.cyl(0.158, 0.163, 0.1, 22), C.red, 0, 0.9, 0, 0, 0, 0, 1, 1, 0.82));
      out.push(IM.p(G.torus(0.164, 0.011, 5, 26), C.gold, 0, 0.936, 0, Math.PI / 2, 0, 0, 1, 1, 0.82));
      out.push(IM.p(G.torus(0.161, 0.009, 5, 26), C.gold, 0, 0.867, 0, Math.PI / 2, 0, 0, 1, 1, 0.82));
      out.push(IM.p(G.box(0.075, 0.07, 0.032), C.gold, 0, 0.9, -0.132));
      out.push(IM.p(G.box(0.048, 0.05, 0.036), C.orange2, 0, 0.9, -0.138));
      // 背后太鼓结
      out.push(IM.p(G.box(0.2, 0.14, 0.055), C.red, -0.11, 0.91, 0.155, 0, 0.55, 0.32));
      out.push(IM.p(G.box(0.2, 0.14, 0.055), C.red, 0.11, 0.91, 0.155, 0, -0.55, -0.32));
      out.push(IM.p(G.box(0.115, 0.1, 0.06), C.gold, 0, 0.91, 0.175));
      out.push(IM.p(G.box(0.042, 0.3, 0.03), C.red, -0.03, 0.775, 0.16, 0.2, 0, 0.1));
      out.push(IM.p(G.box(0.042, 0.26, 0.03), C.red, 0.045, 0.79, 0.165, 0.2, 0, -0.08));
      // 下摆裙片
      out.push(IM.p(G.box(0.2, 0.28, 0.05), C.orange, -0.075, 0.72, -0.123, 0.1, 0, 0.12));
      out.push(IM.p(G.box(0.18, 0.26, 0.05), C.cream, 0.085, 0.72, -0.118, 0.1, 0, -0.1));
      out.push(IM.p(G.box(0.22, 0.28, 0.05), C.orange2, 0, 0.72, 0.122, -0.1, 0, 0));
      out.push(IM.p(G.box(0.2, 0.022, 0.055), C.gold, -0.075, 0.588, -0.131, 0.1, 0, 0.12));
      out.push(IM.p(G.box(0.18, 0.022, 0.055), C.gold, 0.085, 0.598, -0.126, 0.1, 0, -0.1));
      out.push(IM.p(G.box(0.22, 0.022, 0.055), C.gold, 0, 0.588, 0.114, -0.1, 0, 0));
      // 侧裙片
      out.push(IM.p(G.box(0.055, 0.24, 0.16), C.orange2, -0.152, 0.73, 0, 0, 0, 0.07));
      out.push(IM.p(G.box(0.055, 0.24, 0.16), C.orange2, 0.152, 0.73, 0, 0, 0, -0.07));
      // 背后烟花印花
      const fw = [[0, 0.035], [0.05, 0.005], [-0.05, 0.005], [0.032, 0.062],
        [-0.032, 0.062], [0.032, -0.03], [-0.032, -0.03], [0, 0.09]];
      for (let i = 0; i < fw.length; i++) {
        out.push(IM.p(G.sph(0.0105, 6, 5), i % 2 ? C.gold2 : C.gold, fw[i][0], 0.71 + fw[i][1], 0.149));
      }
      out.push(IM.p(G.cyl(0.005, 0.005, 0.09, 4), C.gold, 0, 0.73, 0.151, 0, 0, 0.6));
    } else {
      /* 九条裟罗：白色军装 + 深蓝胸甲 + 金肩章 + 紫腰带 + 长弓 */
      out.push(IM.p(G.lathe([[0, 0.84], [0.142, 0.86], [0.152, 0.92], [0.158, 1.02],
        [0.176, 1.14], [0.188, 1.25], [0.18, 1.33], [0.132, 1.375],
        [0.062, 1.394], [0, 1.4]], 22),
        C.white, 0, 0, 0, 0, 0, 0, 1, 1, 0.82));
      // 深蓝胸甲
      out.push(IM.p(G.box(0.15, 0.31, 0.075), C.navy, -0.075, 1.2, -0.115, 0, 0.12, 0.02));
      out.push(IM.p(G.box(0.15, 0.31, 0.075), C.navy, 0.075, 1.2, -0.115, 0, -0.12, -0.02));
      out.push(IM.p(G.box(0.02, 0.31, 0.082), C.gold, -0.152, 1.2, -0.112));
      out.push(IM.p(G.box(0.02, 0.31, 0.082), C.gold, 0.152, 1.2, -0.112));
      out.push(IM.p(G.box(0.2, 0.022, 0.02), C.gold, 0, 1.14, -0.155));
      // 白色高领
      out.push(IM.p(G.cyl(0.078, 0.09, 0.1, 16), C.white, 0, 1.375, 0, 0, 0, 0, 1, 1, 0.9));
      out.push(IM.p(G.cyl(0.082, 0.082, 0.02, 16), C.gold, 0, 1.414, 0, 0, 0, 0, 1, 1, 0.9));
      // 紫色斜挎带
      out.push(IM.p(G.box(0.06, 0.5, 0.03), C.purple, 0, 1.16, -0.132, 0, 0, 0.55));
      out.push(IM.p(G.box(0.018, 0.5, 0.032), C.gold, 0.028, 1.16, -0.137, 0, 0, 0.55));
      // 金肩章
      out.push(IM.p(G.box(0.19, 0.06, 0.2), C.navy2, -0.17, 1.345, 0, 0, 0, 0.22));
      out.push(IM.p(G.box(0.19, 0.06, 0.2), C.navy2, 0.17, 1.345, 0, 0, 0, -0.22));
      out.push(IM.p(G.box(0.185, 0.02, 0.205), C.gold, -0.172, 1.378, 0, 0, 0, 0.22));
      out.push(IM.p(G.box(0.185, 0.02, 0.205), C.gold, 0.172, 1.378, 0, 0, 0, -0.22));
      for (let i = 0; i < 3; i++) {
        out.push(IM.p(G.cyl(0.008, 0.008, 0.07, 6), C.gold, -0.238 + i * 0.032, 1.305, -0.075));
        out.push(IM.p(G.cyl(0.008, 0.008, 0.07, 6), C.gold, 0.164 + i * 0.032, 1.305, -0.075));
      }
      // 紫腰带
      out.push(IM.p(G.cyl(0.16, 0.164, 0.095, 22), C.purple, 0, 0.9, 0, 0, 0, 0, 1, 1, 0.85));
      out.push(IM.p(G.torus(0.166, 0.01, 5, 26), C.gold, 0, 0.9, 0, Math.PI / 2, 0, 0, 1, 1, 0.85));
      out.push(IM.p(G.box(0.075, 0.075, 0.03), C.gold, 0, 0.9, -0.132));
      out.push(IM.p(G.box(0.048, 0.048, 0.034), C.purple2, 0, 0.9, -0.138));
      // 腰下裙甲片
      out.push(IM.p(G.box(0.2, 0.24, 0.05), C.navy, -0.072, 0.73, -0.122, 0.08, 0, 0.08));
      out.push(IM.p(G.box(0.2, 0.24, 0.05), C.navy, 0.072, 0.73, -0.122, 0.08, 0, -0.08));
      out.push(IM.p(G.box(0.22, 0.24, 0.05), C.navy3, 0, 0.73, 0.118, -0.08, 0, 0));
      out.push(IM.p(G.box(0.2, 0.02, 0.055), C.gold, -0.072, 0.615, -0.132, 0.08, 0, 0.08));
      out.push(IM.p(G.box(0.2, 0.02, 0.055), C.gold, 0.072, 0.615, -0.132, 0.08, 0, -0.08));
      out.push(IM.p(G.box(0.22, 0.02, 0.055), C.gold, 0, 0.615, 0.108, -0.08, 0, 0));
      // 侧腰紫甲
      out.push(IM.p(G.box(0.05, 0.2, 0.15), C.purple, -0.15, 0.73, 0, 0, 0, 0.04));
      out.push(IM.p(G.box(0.05, 0.2, 0.15), C.purple, 0.15, 0.73, 0, 0, 0, -0.04));
      // 背部家纹
      out.push(IM.p(G.cyl(0.06, 0.06, 0.015, 12), C.gold, 0, 1.2, 0.152, Math.PI / 2, 0, 0));
      out.push(IM.p(G.cyl(0.04, 0.04, 0.02, 12), C.white, 0, 1.2, 0.156, Math.PI / 2, 0, 0));
      out.push(IM.p(G.octa(0.022), C.purple2, 0, 1.2, 0.168, 0, 0.4, 0));
      // 神之眼（雷）
      out.push(IM.p(G.torus(0.05, 0.012, 5, 16), C.gold, 0.152, 0.975, -0.058, 0, 0, 0.2));
      let vis = IM.p(G.octa(0.04), C.glow, 0.152, 0.975, -0.058, 0, 0, 0, 1, 1.2, 1);
      vis.glow = true;
      out.push(vis);
    }
    return out;
  }

  function headParts(C, isYo) {
    const out = [];
    // 脖子
    out.push(IM.p(G.cyl(0.05, 0.058, 0.12, 12), C.skin, 0, 0.02, 0.004));
    out.push(IM.p(G.cyl(0.056, 0.06, 0.018, 12), C.shade, 0, 0.062, 0.004));
    // 头骨 + 下颌
    out.push(IM.p(G.sph(0.15, 20, 16), C.skin, 0, 0.195, 0, 0, 0, 0, 1, 1.13, 1.02));
    out.push(IM.p(G.sph(0.104, 16, 12), C.skin, 0, 0.116, -0.014, 0, 0, 0, 1, 0.8, 1.0));
    // 耳
    out.push(IM.p(G.sph(0.032, 10, 8), C.skin, -0.148, 0.172, 0.002, 0, 0, 0, 0.55, 1, 0.75));
    out.push(IM.p(G.sph(0.032, 10, 8), C.skin, 0.148, 0.172, 0.002, 0, 0, 0, 0.55, 1, 0.75));

    // 眼睛
    const ex = 0.064, ey = 0.183;
    [-1, 1].forEach(function (dir) {
      const x = dir * ex;
      out.push(IM.p(G.sph(0.046, 12, 10), 0xfffaf2, x, ey, -0.132, 0, 0, 0, 1, 1.2, 0.36));
      out.push(IM.p(G.sph(0.032, 12, 10), C.eye, x, ey - 0.002, -0.148, 0, 0, 0, 1, 1.28, 0.3));
      out.push(IM.p(G.sph(0.023, 10, 8), C.eye2, x, ey - 0.014, -0.155, 0, 0, 0, 1, 1.0, 0.22));
      out.push(IM.p(G.sph(0.015, 10, 8), C.ink, x, ey + 0.002, -0.158, 0, 0, 0, 1, 1.25, 0.3));
      out.push(IM.p(G.sph(0.0105, 8, 6), 0xffffff, x - dir * 0.011, ey + 0.017, -0.168));
      out.push(IM.p(G.sph(0.005, 6, 5), 0xffffff, x + dir * 0.013, ey - 0.013, -0.166));
      // 上眼睑 / 眼尾
      out.push(IM.p(G.box(0.098, 0.016, 0.022), C.lash, x, ey + 0.04, -0.146, 0, 0, dir * 0.16));
      out.push(IM.p(G.cone(0.013, 0.05, 4), C.lash, x + dir * 0.052, ey + 0.033, -0.148, 0.3, 0, dir * 1.1));
      // 下眼睑
      out.push(IM.p(G.box(0.07, 0.006, 0.012), C.shade, x, ey - 0.043, -0.142, 0, 0, dir * 0.05));
      // 眉
      out.push(IM.p(G.box(0.072, 0.012, 0.014), C.hair3, x, ey + 0.079, -0.136, 0, 0, dir * 0.16));
      // 腮红
      out.push(IM.p(G.sph(0.03, 8, 6), C.pink, dir * 0.103, ey - 0.047, -0.124, 0, 0, 0, 1.35, 0.5, 0.22));
    });
    // 鼻 / 嘴
    out.push(IM.p(G.sph(0.011, 8, 6), C.shade, 0, 0.134, -0.152));
    out.push(IM.p(G.box(0.03, 0.009, 0.012), C.mouth, 0, 0.098, -0.126));
    out.push(IM.p(G.box(0.016, 0.006, 0.01), C.mouth, 0, 0.086, -0.124));

    if (isYo) {
      /* 宵宫：金色高马尾 + 分层刘海 + 紫花簪 + 金鱼饰 */
      out.push(IM.p(new T.SphereGeometry(0.158, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        C.hair, 0, 0.19, 0.012, 0.04, 0, 0, 1.03, 1.04, 1.02));
      // 顶部发量，压住发根
      out.push(IM.p(G.sph(0.15, 18, 14), C.hair, 0, 0.272, 0.012, 0, 0, 0, 1.02, 0.68, 1.0));
      out.push(IM.p(G.sph(0.152, 18, 14), C.hair, 0, 0.165, 0.045, 0, 0, 0, 1.03, 1.02, 0.95));
      out.push(IM.p(G.sph(0.138, 16, 12), C.hair2, 0, 0.1, 0.08, 0, 0, 0, 1, 0.9, 0.72));
      // 分层刘海
      const bangs = [
        [-0.112, 0.026, 0.15, -0.2], [-0.085, 0.034, 0.19, -0.11],
        [-0.046, 0.034, 0.175, -0.05], [0.0, 0.036, 0.2, 0.0],
        [0.046, 0.034, 0.18, 0.05], [0.085, 0.034, 0.19, 0.11],
        [0.112, 0.026, 0.15, 0.2]
      ];
      for (let i = 0; i < bangs.length; i++) {
        const b = bangs[i];
        out.push(IM.p(G.cone(b[1], b[2], 5), i % 2 ? C.hair2 : C.hair,
          b[0], 0.245, -0.139, Math.PI + 0.1, 0, b[3], 1, 1, 0.55));
      }
      // 侧发
      [-1, 1].forEach(function (dir) {
        out.push(IM.p(G.cone(0.041, 0.26, 6), C.hair, dir * 0.141, 0.12, -0.035,
          Math.PI + 0.02, 0, dir * 0.13, 1, 1, 0.62));
        out.push(IM.p(G.cone(0.023, 0.18, 5), C.hair3, dir * 0.12, 0.15, -0.102,
          Math.PI + 0.08, 0, dir * 0.05, 1, 1, 0.5));
      });
      // 紫花簪
      const fx = 0.158, fy2 = 0.268, fz = 0.028;
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2;
        out.push(IM.p(G.sph(0.03, 8, 6), i % 2 ? C.purple : C.purple2,
          fx + Math.cos(a) * 0.028, fy2 + Math.sin(a) * 0.028, fz, 0, 0, a, 1, 1, 0.38));
      }
      out.push(IM.p(G.sph(0.015, 8, 6), C.gold, fx, fy2, fz - 0.014));
      out.push(IM.p(G.sph(0.008, 6, 5), C.cream, fx + 0.014, fy2 + 0.014, fz - 0.02));
      // 金鱼发饰
      out.push(IM.p(G.sph(0.038, 10, 8), 0xf07a35, -0.146, 0.232, -0.015, 0, 0, 0.4, 1.3, 0.75, 0.72));
      out.push(IM.p(G.cone(0.022, 0.055, 5), 0xffb066, -0.178, 0.244, -0.015, 0, 0, 1.25));
      out.push(IM.p(G.sph(0.008, 6, 5), C.gold, -0.162, 0.248, -0.043));
      out.push(IM.p(G.sph(0.022, 8, 6), 0xf7d27a, -0.134, 0.272, -0.02, 0, 0, 0.4, 1.3, 0.28, 0.3));
    } else {
      /* 九条裟罗：靛蓝短发 + 紫渐变发尾 + 天狗面具 */
      out.push(IM.p(new T.SphereGeometry(0.16, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        C.hair, 0, 0.19, 0.012, 0.04, 0, 0, 1.03, 1.04, 1.03));
      // 顶部发量，压住发根
      out.push(IM.p(G.sph(0.152, 18, 14), C.hair, 0, 0.272, 0.012, 0, 0, 0, 1.02, 0.68, 1.0));
      out.push(IM.p(G.sph(0.152, 18, 14), C.hair, 0, 0.17, 0.048, 0, 0, 0, 1.02, 1.02, 0.96));
      // 齐刘海（多发片）
      out.push(IM.p(G.box(0.19, 0.055, 0.05), C.hair, 0, 0.302, -0.126, 0.26, 0, 0, 1, 1, 0.6));
      const bangs = [
        [-0.108, 0.028, 0.13, -0.14], [-0.062, 0.031, 0.155, -0.06],
        [-0.016, 0.03, 0.15, -0.02], [0.032, 0.031, 0.16, 0.03],
        [0.078, 0.03, 0.15, 0.08], [0.114, 0.027, 0.13, 0.15]
      ];
      for (let i = 0; i < bangs.length; i++) {
        const b = bangs[i];
        out.push(IM.p(G.cone(b[1], b[2], 5), i % 2 ? C.hair2 : C.hair,
          b[0], 0.25, -0.146, Math.PI + 0.08, 0, b[3], 1, 1, 0.52));
      }
      // 侧发（bob）+ 紫色发尾
      [-1, 1].forEach(function (dir) {
        out.push(IM.p(G.cone(0.062, 0.27, 6), C.hair, dir * 0.156, 0.13, -0.028,
          Math.PI + 0.01, 0, dir * 0.1, 1, 1, 0.62));
        out.push(IM.p(G.cone(0.048, 0.1, 6), C.hairTip, dir * 0.158, -0.005, -0.028,
          Math.PI, 0, dir * 0.08, 1, 1, 0.6));
      });
      // 后颈发 + 紫尾
      out.push(IM.p(G.cone(0.09, 0.16, 7), C.hair2, 0, 0.07, 0.108, Math.PI - 0.16, 0, 0, 1, 1, 0.7));
      out.push(IM.p(G.cone(0.06, 0.09, 6), C.hairTip, 0, -0.008, 0.118, Math.PI - 0.1, 0, 0, 1, 1, 0.68));
      // 天狗面具（挂在左侧鬓角）
      const mx = -0.16, my = 0.225, mz = 0.0;
      out.push(IM.p(G.sph(0.082, 12, 10), C.red, mx, my, mz, 0, 0.2, 0, 0.34, 1.02, 0.9));
      out.push(IM.p(G.sph(0.07, 10, 8), C.red2, mx - 0.004, my, mz - 0.01, 0, 0.2, 0, 0.3, 0.94, 0.84));
      out.push(IM.p(G.cone(0.028, 0.1, 5), 0x2a1620, mx - 0.035, my - 0.005, mz - 0.075, Math.PI / 2 + 0.1, 0.2, 0));
      out.push(IM.p(G.sph(0.021, 8, 6), C.gold, mx - 0.02, my + 0.026, mz - 0.026, 0, 0, 0, 0.45, 1, 1));
      out.push(IM.p(G.sph(0.019, 8, 6), 0x1b1520, mx - 0.02, my - 0.03, mz - 0.026, 0, 0, 0, 0.45, 1, 1));
      out.push(IM.p(G.cyl(0.052, 0.052, 0.024, 8), C.gold, mx, my + 0.115, mz, 0, 0, 0.1));
      // 面具系带（绕向脑后）
      out.push(IM.p(G.box(0.018, 0.026, 0.2), C.ink, mx + 0.008, my + 0.05, mz + 0.1));
      out.push(IM.p(G.box(0.014, 0.02, 0.16), C.white, mx + 0.011, my + 0.024, mz + 0.09));
      // 脑后金饰 + 紫白缎带
      out.push(IM.p(G.cyl(0.058, 0.058, 0.016, 8), C.gold, 0, 0.255, 0.192, Math.PI / 2, 0, 0));
      out.push(IM.p(G.cyl(0.036, 0.036, 0.02, 8), C.white, 0, 0.255, 0.198, Math.PI / 2, 0, 0));
      out.push(IM.p(G.box(0.085, 0.17, 0.022), C.white, 0.052, 0.325, 0.186, 0.2, 0, -0.3));
      out.push(IM.p(G.box(0.065, 0.15, 0.018), C.purple, -0.032, 0.318, 0.196, 0.2, 0, 0.25));
    }
    return out;
  }

  /* 宵宫高马尾：发梢如烟花散开，单独成组以便摆动 */
  function hairTailParts(C) {
    const out = [];
    out.push(IM.p(G.cyl(0.048, 0.052, 0.05, 10), C.red, 0, 0.006, 0.02));
    out.push(IM.p(G.cyl(0.052, 0.052, 0.012, 10), C.gold, 0, 0.03, 0.02));
    out.push(IM.p(G.sph(0.062, 12, 10), C.hair, 0, 0.03, 0.035, 0, 0, 0, 1, 1, 1.05));
    const strands = [
      [0.0, 2.15, 0.44, 0.06, 0], [-0.22, 2.2, 0.46, 0.052, 1],
      [0.22, 2.22, 0.46, 0.052, 1], [-0.36, 2.28, 0.42, 0.046, 2],
      [0.36, 2.3, 0.42, 0.046, 2], [0.0, 2.42, 0.38, 0.05, 0],
      [-0.14, 2.52, 0.34, 0.04, 1], [0.14, 2.54, 0.34, 0.04, 1],
      [-0.05, 1.65, 0.26, 0.038, 2], [0.06, 1.7, 0.25, 0.036, 2]
    ];
    for (let i = 0; i < strands.length; i++) {
      const s = strands[i];
      const e = new T.Euler(s[1], 0, s[0], 'XYZ');
      const v = new T.Vector3(0, 1, 0).applyEuler(e).multiplyScalar(s[2] * 0.5);
      const col = s[4] === 0 ? C.hair : (s[4] === 1 ? C.hair2 : C.hair3);
      out.push(IM.p(G.cone(s[3], s[2], 5), col, v.x, v.y + 0.02, v.z + 0.03,
        s[1], 0, s[0], 1, 1, 0.72));
      // 发梢（暖橙）
      const v2 = new T.Vector3(0, 1, 0).applyEuler(e).multiplyScalar(s[2] * 0.93);
      out.push(IM.p(G.cone(s[3] * 0.5, s[2] * 0.24, 5), C.hairTip,
        v2.x, v2.y + 0.02, v2.z + 0.03, s[1], 0, s[0], 1, 1, 0.7));
    }
    return out;
  }

  function wingParts(C, dir) {
    // dir: -1 左翼（-x），+1 右翼（+x）
    const out = [];
    const feathers = [
      [0.42, 0.056, 1.98], [0.56, 0.066, 1.86], [0.7, 0.075, 1.73],
      [0.82, 0.081, 1.58], [0.85, 0.08, 1.43], [0.79, 0.075, 1.29],
      [0.67, 0.066, 1.15]
    ];
    for (let i = 0; i < feathers.length; i++) {
      const f = feathers[i];
      const rz = -dir * f[2];
      const ry = -dir * (0.26 + i * 0.075);
      const e = new T.Euler(0.16, ry, rz, 'XYZ');
      const v = new T.Vector3(0, 1, 0).applyEuler(e).multiplyScalar(f[0] * 0.5);
      out.push(IM.p(G.cone(f[1], f[0], 4), i % 2 ? C.ink : C.black,
        v.x, 0.04 + v.y, 0.04 + v.z, 0.16, ry, rz, 1, 1, 0.32));
      // 紫色羽尖
      const tip = new T.Vector3(0, 1, 0).applyEuler(e).multiplyScalar(f[0] * 0.94);
      out.push(IM.p(G.sph(f[1] * 0.48, 6, 5), C.purple,
        tip.x, 0.04 + tip.y, 0.04 + tip.z, 0.16, ry, rz, 1, 1.35, 0.36));
      // 羽轴
      if (i % 2 === 0) {
        const mid = new T.Vector3(0, 1, 0).applyEuler(e).multiplyScalar(f[0] * 0.58);
        out.push(IM.p(G.box(0.011, f[0] * 0.46, 0.011), C.purple2,
          mid.x, 0.04 + mid.y, 0.04 + mid.z, 0.16, ry, rz, 1, 1, 0.45));
      }
    }
    // 覆羽
    out.push(IM.p(G.sph(0.065, 12, 10), C.ink, 0, 0.03, 0.02, 0, 0, 0, 1, 1, 0.75));
    for (let i = 0; i < 3; i++) {
      out.push(IM.p(G.cone(0.046, 0.19 - i * 0.03, 4), C.navy3,
        dir * (0.05 + i * 0.035), 0.075 - i * 0.05, 0.055,
        0.12, -dir * 0.22, -dir * (1.05 + i * 0.18), 1, 1, 0.46));
    }
    // 翼膜
    out.push(IM.p(G.box(0.5, 0.2, 0.028), C.navy2, dir * 0.3, 0.17, 0.07, 0.08, 0, -dir * 0.5));
    out.push(IM.p(G.box(0.4, 0.16, 0.024), C.navy3, dir * 0.35, -0.01, 0.09, 0.08, 0, -dir * 0.28));
    return out;
  }

  /* =========================================================
     角色装配
     ========================================================= */
  IM.createCharacter = function (kind) {
    const isYo = kind === 'yoimiya';
    const C = PAL[kind];
    const root = new T.Group();
    const pivot = new T.Group();
    root.add(pivot);

    const legs = {};
    [-1, 1].forEach(function (dir) {
      const key = dir < 0 ? 'L' : 'R';
      const g = new T.Group();
      g.position.set(dir * 0.098, 0.94, 0);
      g.scale.y = 1.07;
      pivot.add(g);
      g.add(buildGroup(legParts(C, isYo, dir), 0.007));
      legs[key] = g;
    });

    const body = new T.Group();
    body.position.y = 0.06;
    pivot.add(body);
    body.add(buildGroup(torsoParts(C, isYo), 0.0075));

    // 背负长弓（菜单中隐藏，跑酷时显示）
    const bowGroup = buildGroup(bowParts(C, C.gold), 0.006);
    bowGroup.visible = false;
    body.add(bowGroup);

    const arms = {};
    [-1, 1].forEach(function (dir) {
      const key = dir < 0 ? 'L' : 'R';
      const g = new T.Group();
      g.position.set(dir * 0.202, 1.34, 0);
      body.add(g);
      g.add(buildGroup(armParts(C, isYo, dir), 0.006));
      arms[key] = g;
    });

    const head = new T.Group();
    head.position.set(0, 1.435, 0);
    head.scale.setScalar(0.9);
    body.add(head);
    head.add(buildGroup(headParts(C, isYo), 0.005));

    let tail = null;
    if (isYo) {
      tail = new T.Group();
      tail.position.set(0, 0.29, 0.082);
      head.add(tail);
      tail.add(buildGroup(hairTailParts(C), 0.005));
    }

    let wings = null;
    if (!isYo) {
      wings = {};
      [-1, 1].forEach(function (dir) {
        const key = dir < 0 ? 'L' : 'R';
        const g = new T.Group();
        g.position.set(dir * 0.1, 1.22, 0.155);
        g.scale.setScalar(0.88);
        g.add(buildGroup(wingParts(C, dir), 0.005));
        body.add(g);
        wings[key] = g;
      });
    }

    const model = {
      kind: kind,
      root: root,
      pivot: pivot,
      body: body,
      head: head,
      legL: legs.L, legR: legs.R,
      armL: arms.L, armR: arms.R,
      wingL: wings ? wings.L : null,
      wingR: wings ? wings.R : null,
      tail: tail,
      bow: bowGroup,
      phase: 0,
      _cur: { legL: 0, legR: 0, armLx: 0, armRx: 0, armLz: 0, armRz: 0, bodyX: 0, bodyY: 0, headX: 0, rootY: 0 },

      update: function (dt, mode, speedK) {
        const self = this;
        speedK = speedK || 0;
        self.phase += dt * (mode === 'run' ? 8.2 + speedK * 8 : 2.0);
        const s = Math.sin(self.phase);
        const c = Math.cos(self.phase);
        const tgt = {
          legL: 0, legR: 0, armLx: 0, armRx: 0, armLz: 0.06, armRz: -0.06,
          bodyX: 0, bodyY: 0, headX: 0, rootY: 0
        };
        if (mode === 'run') {
          tgt.legL = s * 0.95;
          tgt.legR = -s * 0.95;
          tgt.armLx = -s * 0.85;
          tgt.armRx = s * 0.85;
          tgt.armLz = -0.13;
          tgt.armRz = 0.13;
          tgt.bodyX = 0.16;
          tgt.bodyY = Math.abs(c) * 0.028;
          tgt.headX = -0.07;
        } else if (mode === 'jump') {
          tgt.legL = -0.5;
          tgt.legR = 0.8;
          tgt.armLx = -0.55;
          tgt.armRx = -0.55;
          tgt.armLz = -2.0;
          tgt.armRz = 2.0;
          tgt.bodyX = -0.08;
          tgt.headX = -0.12;
        } else if (mode === 'fall') {
          tgt.legL = -0.28;
          tgt.legR = 0.38;
          tgt.armLz = -1.75;
          tgt.armRz = 1.75;
          tgt.bodyX = 0.05;
          tgt.headX = 0.06;
        } else if (mode === 'slide') {
          tgt.rootY = -0.6;
          tgt.bodyX = 0.96;
          tgt.legL = 1.2;
          tgt.legR = 1.36;
          tgt.armLx = 1.1;
          tgt.armRx = 1.1;
          tgt.armLz = -0.42;
          tgt.armRz = 0.42;
          tgt.headX = -0.52;
        } else if (mode === 'hit') {
          tgt.rootY = 0.08;
          tgt.bodyX = -0.5;
          tgt.legL = -0.65;
          tgt.legR = 0.42;
          tgt.armLz = -1.15;
          tgt.armRz = 1.15;
          tgt.headX = -0.3;
        } else {
          tgt.bodyY = Math.sin(self.phase * 0.8) * 0.012;
          tgt.armLx = Math.sin(self.phase * 0.8) * 0.05;
          tgt.armRx = -Math.sin(self.phase * 0.8) * 0.05;
          tgt.armLz = -0.12;
          tgt.armRz = 0.12;
          tgt.headX = Math.sin(self.phase * 0.62) * 0.05;
        }

        const k = 1 - Math.exp(-dt * 15);
        const cur = self._cur;
        function ease(key, target) { cur[key] += (target - cur[key]) * k; return cur[key]; }

        self.legL.rotation.x = ease('legL', tgt.legL);
        self.legR.rotation.x = ease('legR', tgt.legR);
        self.armL.rotation.x = ease('armLx', tgt.armLx);
        self.armR.rotation.x = ease('armRx', tgt.armRx);
        self.armL.rotation.z = ease('armLz', tgt.armLz);
        self.armR.rotation.z = ease('armRz', tgt.armRz);
        self.body.rotation.x = ease('bodyX', tgt.bodyX);
        self.body.position.y = ease('bodyY', tgt.bodyY);
        self.head.rotation.x = ease('headX', tgt.headX);
        self.pivot.position.y = ease('rootY', tgt.rootY);

        // 发丝 / 翅膀的细微摆动
        self.head.rotation.z = Math.sin(self.phase * (mode === 'run' ? 1.6 : 0.9)) * 0.035;
        if (self.tail) {
          const sway = Math.sin(self.phase * (mode === 'run' ? 1.9 : 1.0));
          self.tail.rotation.x = -0.06 + sway * 0.1 - speedK * 0.06;
          self.tail.rotation.z = sway * 0.07;
          self.tail.rotation.y = Math.cos(self.phase * 0.7) * 0.05;
        }
        if (self.wingL) {
          const flap = Math.sin(self.phase * (mode === 'run' ? 2.2 : 1.1)) * 0.09;
          self.wingL.rotation.z = 0.1 + flap;
          self.wingR.rotation.z = -0.1 - flap;
          self.wingL.rotation.y = 0.1 + flap * 0.5;
          self.wingR.rotation.y = -0.1 - flap * 0.5;
        }
      }
    };
    if (isYo && IM.attachYoimiyaMMD) IM.attachYoimiyaMMD(model);
    if (!isYo && IM.attachSaraMMD) IM.attachSaraMMD(model);
    return model;
  };

  /* =========================================================
     障碍物模型
     ========================================================= */
  const stone = 0x6f6879, stoneDark = 0x4c4659, wood = 0x8a5c3b, woodDark = 0x5c3a26;

  IM.props = {
    /* 木箱：需要跳跃 */
    crate: function () {
      const solid = [], glow = [];
      solid.push(IM.p(G.box(1.16, 0.98, 0.92), 0x9a6340, 0, 0.49, 0));
      solid.push(IM.p(G.box(1.2, 0.1, 0.96), 0x6f4229, 0, 0.06, 0));
      solid.push(IM.p(G.box(1.2, 0.1, 0.96), 0x6f4229, 0, 0.92, 0));
      solid.push(IM.p(G.box(0.08, 0.98, 0.08), 0x5a3422, -0.54, 0.49, -0.44));
      solid.push(IM.p(G.box(0.08, 0.98, 0.08), 0x5a3422, 0.54, 0.49, -0.44));
      solid.push(IM.p(G.box(0.08, 0.98, 0.08), 0x5a3422, -0.54, 0.49, 0.44));
      solid.push(IM.p(G.box(0.08, 0.98, 0.08), 0x5a3422, 0.54, 0.49, 0.44));
      solid.push(IM.p(G.box(0.95, 0.07, 0.03), 0x6a3f28, 0, 0.5, -0.47, 0, 0, 0.65));
      solid.push(IM.p(G.box(0.95, 0.07, 0.03), 0x6a3f28, 0, 0.5, -0.47, 0, 0, -0.65));
      // 稻妻风封条
      solid.push(IM.p(G.box(0.34, 0.12, 0.02), 0xe9dcc0, 0.15, 0.72, -0.47));
      solid.push(IM.p(G.box(0.34, 0.12, 0.02), 0xe9dcc0, -0.15, 0.28, -0.47));
      solid.push(IM.p(G.box(0.17, 0.035, 0.024), 0xb03a2e, 0.15, 0.72, -0.485));
      return { solid: solid, glow: glow };
    },

    /* 提灯横梁：需要滑铲 */
    beamSlide: function () {
      const solid = [], glow = [];
      [-1.02, 1.02].forEach(function (x) {
        solid.push(IM.p(G.box(0.13, 1.85, 0.13), 0x4d3326, x, 0.925, 0));
        solid.push(IM.p(G.box(0.2, 0.1, 0.2), 0x35221a, x, 1.88, 0));
        solid.push(IM.p(G.box(0.26, 0.08, 1.0), 0x5c3d2c, x, 1.78, 0));
        solid.push(IM.p(G.box(0.18, 0.06, 0.18), 0x6b4a34, x, 0.03, 0));
      });
      solid.push(IM.p(G.box(2.3, 0.22, 0.24), 0x4d3326, 0, 1.62, 0));
      solid.push(IM.p(G.box(2.36, 0.1, 0.3), 0x7a5138, 0, 1.48, 0));
      solid.push(IM.p(G.box(2.1, 0.26, 0.03), 0xb43a2c, 0, 1.44, -0.16));
      solid.push(IM.p(G.box(2.1, 0.05, 0.035), 0xe6c07a, 0, 1.55, -0.17));
      // 白色纸垂
      [-0.78, -0.26, 0.26, 0.78].forEach(function (x, i) {
        solid.push(IM.p(G.box(0.12, 0.26, 0.02), 0xf2ead8, x, 1.28, -0.02, 0, 0, 0.05 * (i % 2 ? 1 : -1)));
        solid.push(IM.p(G.box(0.1, 0.07, 0.022), 0xd8cdb4, x + 0.02, 1.16, -0.02, 0, 0, 0.35));
      });
      // 提灯
      [-0.62, 0.62].forEach(function (x) {
        solid.push(IM.p(G.box(0.02, 0.2, 0.02), 0x3a2a20, x, 1.37, 0));
        solid.push(IM.p(G.cyl(0.105, 0.105, 0.02, 8), 0x3a2a20, x, 1.285, 0));
        solid.push(IM.p(G.cyl(0.105, 0.105, 0.02, 8), 0x3a2a20, x, 1.115, 0));
        glow.push(IM.p(G.cyl(0.098, 0.098, 0.17, 8), 0xffb45e, x, 1.2, 0));
      });
      return { solid: solid, glow: glow };
    },

    /* 石灯笼（春日式）：必须换道 */
    stoneLantern: function (s) {
      s = s || 1;
      const solid = [], glow = [];
      const c = 0x6d6678, cd = 0x4b4557, moss = 0x5c7a5e;
      // 基座 / 竿
      solid.push(IM.p(G.cyl(0.34, 0.39, 0.14, 6), cd, 0, 0.07, 0));
      solid.push(IM.p(G.cyl(0.28, 0.32, 0.08, 6), c, 0, 0.18, 0));
      solid.push(IM.p(G.cyl(0.145, 0.15, 0.05, 10), cd, 0, 0.245, 0));
      solid.push(IM.p(G.cyl(0.108, 0.14, 0.5, 10), c, 0, 0.46, 0, 0, 0.3, 0));
      solid.push(IM.p(G.cyl(0.145, 0.145, 0.045, 10), cd, 0, 0.7, 0));
      // 中台
      solid.push(IM.p(G.cyl(0.3, 0.23, 0.12, 6), cd, 0, 0.79, 0));
      // 火袋（六角框 + 透光）
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        solid.push(IM.p(G.box(0.05, 0.35, 0.05), c,
          Math.sin(a) * 0.235, 1.0, Math.cos(a) * 0.235, 0, a, 0));
      }
      glow.push(IM.p(G.cyl(0.185, 0.185, 0.3, 10), 0xffa94d, 0, 1.0, 0));
      solid.push(IM.p(G.cyl(0.27, 0.27, 0.025, 6), cd, 0, 1.18, 0));
      // 笠（六角屋顶 + 翘角）
      solid.push(IM.p(G.cyl(0.47, 0.28, 0.17, 6), 0x433d50, 0, 1.28, 0));
      solid.push(IM.p(G.cyl(0.49, 0.45, 0.045, 6), 0x3a3447, 0, 1.37, 0));
      for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2;
        solid.push(IM.p(G.sph(0.055, 6, 5), 0x4a4459,
          Math.sin(a) * 0.47, 1.35, Math.cos(a) * 0.47, 0, 0, 0, 1, 0.6, 1));
      }
      // 宝珠
      solid.push(IM.p(G.sph(0.085, 10, 8), 0x59526b, 0, 1.47, 0));
      solid.push(IM.p(G.sph(0.044, 8, 6), 0x6f6879, 0, 1.56, 0));
      solid.push(IM.p(G.cone(0.026, 0.07, 6), 0x6f6879, 0, 1.62, 0));
      // 苔痕
      solid.push(IM.p(G.sph(0.12, 7, 5), moss, 0.13, 0.11, 0.08, 0, 0, 0, 1.2, 0.3, 1));
      solid.push(IM.p(G.sph(0.07, 6, 5), moss, -0.2, 0.29, -0.06, 0, 0, 0, 0.9, 0.5, 1));
      if (s !== 1) {
        const g = new T.Group();
        glow.forEach(function (p) { p.glow = true; });
        g.add(buildGroup(solid.concat(glow)));
        g.scale.setScalar(s);
        return g;
      }
      return { solid: solid, glow: glow };
    },

    /* 雷晶簇：必须换道 */
    crystal: function () {
      const solid = [], glow = [];
      solid.push(IM.p(G.ico(0.42, 0), 0x2a2440, 0, 0.12, 0, 0, 0.4, 0, 1.5, 0.5, 1.1));
      const shards = [
        [0, 1.1, 0, 0.4, 0.1, 0],
        [-0.3, 0.75, 0.1, 0.27, 0.35, 0.2],
        [0.32, 0.62, -0.04, 0.23, -0.3, -0.15],
        [0.12, 0.5, 0.28, 0.19, 0.1, 0.5],
        [-0.18, 0.42, -0.24, 0.16, 0.2, -0.45]
      ];
      for (let i = 0; i < shards.length; i++) {
        const sh = shards[i];
        const geo = new T.ConeGeometry(sh[3], 1.5 * sh[3] * 2.6, 5);
        solid.push(IM.p(geo, 0x453a6b, sh[0], sh[1], sh[2], sh[4], 0, sh[5]));
        glow.push(IM.p(new T.ConeGeometry(sh[3] * 0.55, 1.5 * sh[3] * 2.2, 5),
          0x9d7bff, sh[0], sh[1] + 0.05, sh[2], sh[4], 0, sh[5]));
      }
      // 地面雷电环
      glow.push(IM.p(G.torus(0.62, 0.02, 4, 20), 0x8f6ce8, 0, 0.05, 0, Math.PI / 2, 0, 0));
      return { solid: solid, glow: glow };
    },

    /* 木栅栏：可以跳过 */
    fence: function () {
      const solid = [], glow = [];
      for (let i = -1; i <= 1; i++) {
        solid.push(IM.p(G.box(0.12, 1.26, 0.12), 0x5b3d2a, i * 0.62, 0.63, 0));
        solid.push(IM.p(G.box(0.14, 0.08, 0.14), 0x3d2a1f, i * 0.62, 1.29, 0));
      }
      solid.push(IM.p(G.box(1.5, 0.12, 0.09), 0x6d4a33, 0, 0.95, 0));
      solid.push(IM.p(G.box(1.5, 0.1, 0.08), 0x6d4a33, 0, 0.55, 0));
      solid.push(IM.p(G.box(1.55, 0.05, 0.14), 0x8a5f42, 0, 0.36, 0));
      // 注连绳 + 纸垂
      solid.push(IM.p(G.cyl(0.035, 0.035, 1.42, 6), 0xd8c79c, 0, 0.92, -0.03, 0, 0, Math.PI / 2));
      [-0.4, 0, 0.4].forEach(function (x, i) {
        solid.push(IM.p(G.box(0.1, 0.18, 0.015), 0xf4eddc, x, 0.8, -0.05, 0, 0, i % 2 ? 0.1 : -0.1));
      });
      return { solid: solid, glow: glow };
    },

    /* 樱树：树干挡路 */
    treeTrunk: function () {
      const solid = [], glow = [];
      solid.push(IM.p(G.cyl(0.26, 0.38, 2.3, 7), 0x4b3428, 0, 1.15, 0));
      solid.push(IM.p(G.cyl(0.2, 0.24, 0.5, 6), 0x5b4030, 0, 2.3, 0, 0, 0, 0.25));
      solid.push(IM.p(G.cyl(0.13, 0.17, 1.4, 6), 0x4b3428, -0.44, 2.5, 0.06, 0, 0, 0.7));
      solid.push(IM.p(G.cyl(0.12, 0.15, 1.2, 6), 0x4b3428, 0.4, 2.45, -0.05, 0, 0, -0.6));
      solid.push(IM.p(G.cyl(0.3, 0.34, 0.14, 7), 0x5f4433, 0, 0.07, 0));
      const canopy = [
        [0, 3.3, 0, 0.95, 0xf2a6c6],
        [-0.72, 3.0, 0.1, 0.68, 0xffc0d9],
        [0.7, 3.1, -0.1, 0.62, 0xe890b3],
        [-0.2, 3.7, 0.3, 0.55, 0xffd2e4],
        [0.42, 3.55, 0.2, 0.5, 0xf3b3cd]
      ];
      for (let i = 0; i < canopy.length; i++) {
        const c = canopy[i];
        solid.push(IM.p(G.ico(c[3], 0), c[4], c[0], c[1], c[2]));
      }
      return { solid: solid, glow: glow };
    },

    /* 祭典货摊（宽障碍） */
    stall: function (w) {
      w = w || 2.7;
      const solid = [], glow = [];
      const half = w / 2;
      solid.push(IM.p(G.box(w, 0.85, 1.35), 0x7b5138, 0, 0.52, 0));
      solid.push(IM.p(G.box(w + 0.12, 0.08, 1.45), 0x9a6b47, 0, 0.98, 0));
      [-half + 0.12, half - 0.12].forEach(function (x) {
        solid.push(IM.p(G.box(0.11, 2.2, 0.11), 0x513526, x, 1.1, -0.55));
        solid.push(IM.p(G.box(0.11, 2.2, 0.11), 0x513526, x, 1.1, 0.55));
      });
      // 条纹雨棚
      for (let i = 0; i < 6; i++) {
        const x = -half + 0.25 + i * (w - 0.5) / 5;
        solid.push(IM.p(G.box((w - 0.4) / 6, 0.07, 1.9), i % 2 ? 0xf2ead8 : 0xc5392f,
          x, 2.18, 0, 0.12, 0, 0));
      }
      solid.push(IM.p(G.box(w + 0.2, 0.14, 0.16), 0x5b3a28, 0, 2.28, -0.9));
      solid.push(IM.p(G.box(w + 0.2, 0.14, 0.16), 0x5b3a28, 0, 2.28, 0.9));
      // 商品与灯笼
      for (let i = 0; i < 3; i++) {
        solid.push(IM.p(G.box(0.3, 0.24, 0.3), 0x9a6b47, -0.7 + i * 0.7, 1.14, -0.15));
      }
      solid.push(IM.p(G.cyl(0.105, 0.105, 0.02, 8), 0x3a2a20, -half + 0.35, 2.03, -0.86));
      solid.push(IM.p(G.cyl(0.105, 0.105, 0.02, 8), 0x3a2a20, half - 0.35, 2.03, -0.86));
      solid.push(IM.p(G.cyl(0.105, 0.105, 0.02, 8), 0x3a2a20, -half + 0.35, 1.87, -0.86));
      solid.push(IM.p(G.cyl(0.105, 0.105, 0.02, 8), 0x3a2a20, half - 0.35, 1.87, -0.86));
      glow.push(IM.p(G.cyl(0.095, 0.095, 0.16, 8), 0xffb45e, -half + 0.35, 1.95, -0.86));
      glow.push(IM.p(G.cyl(0.095, 0.095, 0.16, 8), 0xffb45e, half - 0.35, 1.95, -0.86));
      glow.push(IM.p(G.box(w - 0.3, 0.1, 0.02), 0xffc27a, 0, 1.88, -0.7));
      solid.push(IM.p(G.box(w + 0.1, 0.03, 0.06), 0xd8b56a, 0, 1.82, -0.7));
      return { solid: solid, glow: glow };
    },

    /* 雷灵：需跳跃的浮空障碍 */
    raidenWisp: function () {
      const solid = [], glow = [];
      glow.push(IM.p(G.sph(0.2, 10, 8), 0xc4a6ff, 0, 1.05, 0));
      glow.push(IM.p(G.sph(0.1, 8, 6), 0xfff2ff, 0, 1.05, 0));
      solid.push(IM.p(G.torus(0.34, 0.025, 4, 18), 0x6b4fa8, 0, 1.05, 0, 0, 0, 0.3));
      solid.push(IM.p(G.torus(0.28, 0.02, 4, 16), 0x6b4fa8, 0, 1.05, 0, 0, 0, -0.8));
      return { solid: solid, glow: glow };
    },

    /* 二级平台：可跳上去奔跑，正面与侧面都是持续阻挡 */
    platform: function (withRamp) {
      const solid = [], glow = [];
      const L = 14.4, W = 2.08, H = 1.32;
      const RAMP = withRamp ? 3.2 : 0;
      const deckL = L - RAMP;     // 台面长度
      const cz = -RAMP / 2;       // 台面中心（斜坡在 +z 朝角色一侧）
      // 台体与台面（只铺到斜坡起点）
      solid.push(IM.p(G.box(W * 0.93, H, deckL * 0.96), 0x574b68, 0, H / 2, cz));
      solid.push(IM.p(G.box(W, 0.16, deckL), 0x8d7c9e, 0, H - 0.08, cz));
      for (let i = -3; i <= 3; i++) {
        solid.push(IM.p(G.box(0.018, 0.02, deckL * 0.97), 0x4a3f58, i * 0.3, H + 0.002, cz));
      }
      // 靠角色一侧：带斜坡的台可以直接跑上去
      if (withRamp) {
        const slope = Math.atan2(H, RAMP);
        const rampLen = Math.sqrt(RAMP * RAMP + H * H);
        solid.push(IM.p(G.box(W, 0.14, rampLen), 0x9a88ad, 0, H / 2, L / 2 - RAMP / 2, slope, 0, 0));
        [-1, 1].forEach(function (s) {
          solid.push(IM.p(G.box(0.07, 0.22, rampLen), 0x6b5e7c, s * (W / 2 - 0.03), H / 2 + 0.1, L / 2 - RAMP / 2, slope, 0, 0));
        });
      }
      // 前后檐
      [-1, 1].forEach(function (s) {
        const z = cz + s * deckL / 2;
        solid.push(IM.p(G.box(W + 0.18, 0.1, 0.24), 0x9280a4, 0, H - 0.18, z));
        solid.push(IM.p(G.box(W + 0.22, 0.06, 0.1), 0x3d3448, 0, H - 0.02, z));
      });
      // 侧板
      [-1, 1].forEach(function (s) {
        solid.push(IM.p(G.box(0.07, H * 0.66, deckL * 0.9), 0x6b5e7c, s * (W / 2 - 0.02), H * 0.42, cz));
      });
      // 支柱
      [-1, 1].forEach(function (sx) {
        [-1, 1].forEach(function (sz) {
          const z = cz + sz * (deckL / 2 - 0.4);
          solid.push(IM.p(G.box(0.16, H, 0.16), 0x3f354c, sx * (W / 2 - 0.17), H / 2, z));
          solid.push(IM.p(G.box(0.24, 0.1, 0.24), 0x2f2739, sx * (W / 2 - 0.17), 0.05, z));
        });
      });
      // 金色镶边 + 角灯
      glow.push(IM.p(G.box(W * 0.95, 0.02, 0.05), 0xffc778, 0, H + 0.012, cz + deckL / 2 - 0.12));
      glow.push(IM.p(G.box(W * 0.95, 0.02, 0.05), 0xffc778, 0, H + 0.012, cz - deckL / 2 + 0.12));
      [-1, 1].forEach(function (s) {
        const z = cz + deckL / 2 - 0.22;
        solid.push(IM.p(G.box(0.03, 0.16, 0.03), 0x3a2a20, s * (W / 2 + 0.02), H + 0.2, z));
        solid.push(IM.p(G.cyl(0.1, 0.1, 0.03, 8), 0x3a2a20, s * (W / 2 + 0.02), H + 0.29, z));
        glow.push(IM.p(G.cyl(0.082, 0.082, 0.16, 8), 0xffb45e, s * (W / 2 + 0.02), H + 0.19, z));
      });
      return { solid: solid, glow: glow };
    }
  };

  /* =========================================================
     街景道具（用于合并进区块）
     ========================================================= */
  IM.scenery = {
    /* 鸟居：横跨道路 */
    torii: function () {
      const solid = [], glow = [];
      const red = 0xc4422f, red2 = 0xa93526, ink = 0x2b2230, gold = 0xd0a954;
      [-4.05, 4.05].forEach(function (x) {
        solid.push(IM.p(G.cyl(0.23, 0.31, 4.6, 12), red, x, 2.3, 0, 0, 0, 0, 1, 1, 0.96));
        solid.push(IM.p(G.cyl(0.36, 0.4, 0.24, 12), ink, x, 0.12, 0));
        solid.push(IM.p(G.cyl(0.325, 0.345, 0.07, 12), gold, x, 0.27, 0));
        solid.push(IM.p(G.cyl(0.29, 0.29, 0.09, 12), gold, x, 2.52, 0));
        solid.push(IM.p(G.cyl(0.245, 0.245, 0.035, 12), gold, x, 1.2, 0));
        solid.push(IM.p(G.cyl(0.24, 0.24, 0.03, 12), gold, x, 4.46, 0));
      });
      // 笠木（上层，两端上翘）
      solid.push(IM.p(G.box(9.3, 0.26, 0.46), ink, 0, 4.86, 0));
      solid.push(IM.p(G.box(1.55, 0.24, 0.46), ink, -5.05, 4.95, 0, 0, 0, 0.14));
      solid.push(IM.p(G.box(1.55, 0.24, 0.46), ink, 5.05, 4.95, 0, 0, 0, -0.14));
      // 岛木 / 额束
      solid.push(IM.p(G.box(8.7, 0.2, 0.34), red2, 0, 4.6, 0));
      solid.push(IM.p(G.box(0.42, 0.34, 0.36), red, 0, 4.7, 0));
      // 贯（下层横梁）
      solid.push(IM.p(G.box(8.0, 0.24, 0.32), red, 0, 3.62, 0));
      // 匾额
      solid.push(IM.p(G.box(1.06, 0.64, 0.16), ink, 0, 4.02, 0));
      solid.push(IM.p(G.box(0.92, 0.5, 0.19), gold, 0, 4.02, 0));
      solid.push(IM.p(G.box(0.76, 0.34, 0.21), 0x2f2537, 0, 4.02, 0));
      solid.push(IM.p(G.box(0.58, 0.05, 0.22), gold, 0, 4.13, 0));
      // 注连绳 + 纸垂
      solid.push(IM.p(G.cyl(0.05, 0.05, 7.6, 8), 0xd8c79c, 0, 3.34, 0, 0, 0, Math.PI / 2));
      for (let i = -3; i <= 3; i++) {
        solid.push(IM.p(G.box(0.16, 0.3, 0.02), 0xf4eddc, i * 1.05, 3.16, -0.02, 0, 0, i % 2 ? 0.06 : -0.06));
        solid.push(IM.p(G.box(0.12, 0.09, 0.022), 0xd8cdb4, i * 1.05 + 0.03, 3.0, -0.02, 0, 0, 0.3));
      }
      // 提灯
      [-3.0, 3.0].forEach(function (x) {
        solid.push(IM.p(G.box(0.025, 0.32, 0.025), ink, x, 3.32, 0));
        solid.push(IM.p(G.cyl(0.18, 0.18, 0.025, 10), 0x3a2a20, x, 3.2, 0));
        solid.push(IM.p(G.cyl(0.18, 0.18, 0.025, 10), 0x3a2a20, x, 2.86, 0));
        glow.push(IM.p(G.cyl(0.165, 0.165, 0.32, 10), 0xffb45e, x, 3.03, 0));
        solid.push(IM.p(G.box(0.19, 0.02, 0.02), 0x3a2a20, x, 3.2, 0));
      });
      return { solid: solid, glow: glow };
    },

    /* 稻妻民居 / 店铺 */
    building: function (type) {
      const solid = [], glow = [];
      const walls = [0xe6d9c0, 0xdccfb4, 0xe9dcc6][type % 3];
      const beams = [0x5a3c2c, 0x4a3328, 0x6a4a34][type % 3];
      const roof = [0x36304f, 0x2b2842, 0x3b3552][type % 3];
      const w = [4.4, 3.8, 5.0][type % 3];
      const h = [3.0, 2.5, 3.4][type % 3];
      const d = 2.9;
      // 石基
      solid.push(IM.p(G.box(w + 0.3, 0.34, d + 0.3), 0x5f586b, 0, 0.17, 0));
      // 主体
      solid.push(IM.p(G.box(w, h, d), walls, 0, 0.34 + h / 2, 0));
      // 木构
      [-w / 2 + 0.1, w / 2 - 0.1].forEach(function (x) {
        solid.push(IM.p(G.box(0.17, h, 0.17), beams, x, 0.34 + h / 2, -d / 2 + 0.06));
        solid.push(IM.p(G.box(0.17, h, 0.17), beams, x, 0.34 + h / 2, d / 2 - 0.06));
      });
      solid.push(IM.p(G.box(w + 0.04, 0.16, 0.16), beams, 0, 0.4 + h, -d / 2 + 0.04));
      solid.push(IM.p(G.box(w + 0.04, 0.16, 0.16), beams, 0, 0.42, -d / 2 + 0.04));
      // 一层门窗
      solid.push(IM.p(G.box(1.2, 1.5, 0.1), 0x3a2b22, 0, 1.1, -d / 2 - 0.02));
      [-1.35, 1.35].forEach(function (x) {
        solid.push(IM.p(G.box(0.85, 0.95, 0.06), 0x2b2436, x, 1.35, -d / 2 - 0.03));
        glow.push(IM.p(G.box(0.72, 0.82, 0.03), 0xffb868, x, 1.35, -d / 2 - 0.06));
        for (let i = -1; i <= 1; i++) {
          solid.push(IM.p(G.box(0.035, 0.9, 0.04), 0x3d2c22, x + i * 0.24, 1.35, -d / 2 - 0.08));
        }
        solid.push(IM.p(G.box(0.8, 0.04, 0.04), 0x3d2c22, x, 1.35, -d / 2 - 0.08));
      });
      // 暖帘
      solid.push(IM.p(G.box(1.5, 0.55, 0.05), [0x2f3a63, 0x5a3040, 0x3a4a3c][type % 3], 0, 2.1, -d / 2 - 0.08));
      solid.push(IM.p(G.cyl(0.11, 0.11, 0.02, 10), 0xe9dfc8, 0, 2.1, -d / 2 - 0.11, Math.PI / 2, 0, 0));
      // 木招牌
      solid.push(IM.p(G.box(0.94, 0.5, 0.08), 0x2b2436, 0, 2.56, -d / 2 - 0.1));
      solid.push(IM.p(G.box(0.86, 0.42, 0.09), 0xd8b56a, 0, 2.56, -d / 2 - 0.105));
      solid.push(IM.p(G.box(0.74, 0.3, 0.1), 0x1f1a2c, 0, 2.56, -d / 2 - 0.11));
      solid.push(IM.p(G.box(0.04, 0.26, 0.11), 0xd8b56a, -0.19, 2.56, -d / 2 - 0.115));
      solid.push(IM.p(G.box(0.04, 0.26, 0.11), 0xd8b56a, 0.19, 2.56, -d / 2 - 0.115));
      solid.push(IM.p(G.box(0.02, 0.05, 0.015), 0x3a2a20, 0, 2.81, -d / 2 - 0.09));
      // 二层
      if (type !== 1) {
        solid.push(IM.p(G.box(w - 0.4, 1.25, d - 0.35), 0xd8c9ad, 0, 0.34 + h + 0.62, 0));
        solid.push(IM.p(G.box(w - 0.2, 0.12, d - 0.15), beams, 0, 0.34 + h + 1.24, 0));
        [-w / 4, w / 4].forEach(function (x) {
          solid.push(IM.p(G.box(0.9, 0.7, 0.05), 0x2b2436, x, 0.34 + h + 0.6, -(d - 0.35) / 2 - 0.02));
          glow.push(IM.p(G.box(0.76, 0.58, 0.03), 0xffc077, x, 0.34 + h + 0.6, -(d - 0.35) / 2 - 0.05));
          solid.push(IM.p(G.box(0.035, 0.66, 0.03), 0x3d2c22, x, 0.34 + h + 0.6, -(d - 0.35) / 2 - 0.06));
        });
        // 栏杆
        solid.push(IM.p(G.box(w - 0.2, 0.07, 0.07), beams, 0, 0.34 + h + 0.22, -(d - 0.35) / 2 - 0.1));
        for (let i = -2; i <= 2; i++) {
          solid.push(IM.p(G.box(0.05, 0.34, 0.05), beams, i * (w - 0.5) / 5, 0.34 + h + 0.06, -(d - 0.35) / 2 - 0.1));
        }
      }
      // 一层侧墙窗
      [-1, 1].forEach(function (s) {
        solid.push(IM.p(G.box(0.05, 0.8, 0.95), 0x2b2436, s * (w / 2 + 0.02), 1.5, 0));
        glow.push(IM.p(G.box(0.03, 0.66, 0.8), 0xffb868, s * (w / 2 + 0.05), 1.5, 0));
        for (let i = -1; i <= 1; i++) {
          solid.push(IM.p(G.box(0.035, 0.7, 0.04), 0x3d2c22, s * (w / 2 + 0.07), 1.5, i * 0.24));
        }
      });
      // 屋顶（双坡，中间高两侧低）
      const wallTop = 0.34 + h + (type === 1 ? 0 : 1.245);
      const rw = w + 1.0;
      const roofY = wallTop + 0.26;
      solid.push(IM.p(G.box(rw, 0.14, 2.15), roof, 0, roofY, -0.98, -0.46, 0, 0));
      solid.push(IM.p(G.box(rw, 0.14, 2.15), roof, 0, roofY, 0.98, 0.46, 0, 0));
      // 瓦垄与檐口瓦当
      for (let i = 0; i < 10; i++) {
        const x = -rw / 2 + 0.22 + i * (rw - 0.44) / 9;
        solid.push(IM.p(G.box(0.07, 0.05, 2.1), 0x2a2640, x, roofY + 0.072, -0.98, -0.46, 0, 0));
        solid.push(IM.p(G.box(0.07, 0.05, 2.1), 0x2a2640, x, roofY + 0.072, 0.98, 0.46, 0, 0));
        solid.push(IM.p(G.cyl(0.052, 0.052, 0.07, 8), 0x1e1a30, x, wallTop - 0.12, -1.99, Math.PI / 2, 0, 0));
        solid.push(IM.p(G.cyl(0.052, 0.052, 0.07, 8), 0x1e1a30, x, wallTop - 0.12, 1.99, Math.PI / 2, 0, 0));
      }
      // 檐下斗拱
      for (let i = -2; i <= 2; i++) {
        solid.push(IM.p(G.box(0.16, 0.16, 0.34), 0x4a3328, i * (rw - 0.8) / 4, wallTop + 0.02, -d / 2 - 0.42));
        solid.push(IM.p(G.box(0.16, 0.16, 0.34), 0x4a3328, i * (rw - 0.8) / 4, wallTop + 0.02, d / 2 + 0.42));
      }
      solid.push(IM.p(G.box(rw + 0.1, 0.16, 0.5), 0x221f36, 0, wallTop + 0.74, 0));
      solid.push(IM.p(G.box(rw + 0.06, 0.12, 0.14), 0x1c1930, 0, wallTop - 0.19, -1.98));
      solid.push(IM.p(G.box(rw + 0.06, 0.12, 0.14), 0x1c1930, 0, wallTop - 0.19, 1.98));
      [-rw / 2 + 0.06, rw / 2 - 0.06].forEach(function (x) {
        solid.push(IM.p(G.box(0.34, 0.15, 0.34), 0x221f36, x, wallTop - 0.06, -1.9, -0.3, 0, 0.08));
        solid.push(IM.p(G.box(0.34, 0.15, 0.34), 0x221f36, x, wallTop - 0.06, 1.9, 0.3, 0, -0.08));
      });
      // 檐下灯笼
      [-w / 2 + 0.35, w / 2 - 0.35].forEach(function (x) {
        solid.push(IM.p(G.box(0.02, 0.28, 0.02), 0x2c2020, x, wallTop - 0.16, -(d / 2 + 0.55)));
        solid.push(IM.p(G.cyl(0.115, 0.115, 0.02, 8), 0x3a2a20, x, wallTop - 0.29, -(d / 2 + 0.55)));
        solid.push(IM.p(G.cyl(0.115, 0.115, 0.02, 8), 0x3a2a20, x, wallTop - 0.51, -(d / 2 + 0.55)));
        glow.push(IM.p(G.cyl(0.105, 0.105, 0.22, 8), 0xffb761, x, wallTop - 0.4, -(d / 2 + 0.55)));
      });
      return { solid: solid, glow: glow };
    },

    /* 樱花树 */
    sakura: function (seed) {
      const solid = [], glow = [];
      const k = 0.85 + (seed % 5) * 0.08;
      solid.push(IM.p(G.cyl(0.22 * k, 0.34 * k, 2.7 * k, 7), 0x4a3126, 0, 1.35 * k, 0));
      solid.push(IM.p(G.cyl(0.16 * k, 0.2 * k, 1.5 * k, 6), 0x4a3126, -0.55 * k, 2.45 * k, 0, 0, 0, 0.55));
      solid.push(IM.p(G.cyl(0.14 * k, 0.18 * k, 1.35 * k, 6), 0x4a3126, 0.5 * k, 2.55 * k, 0, 0, 0, -0.5));
      solid.push(IM.p(G.cyl(0.1 * k, 0.13 * k, 1.0 * k, 6), 0x4a3126, 0.15 * k, 2.9 * k, 0.2, 0.5, 0, -0.2));
      const blobs = [
        [0, 3.55, 0, 1.25, 0xf0a4c4],
        [-1.25, 3.35, 0.15, 0.85, 0xffc1da],
        [1.2, 3.4, -0.1, 0.8, 0xe88fb0],
        [-0.4, 3.9, 0.4, 0.8, 0xffd3e5],
        [0.65, 3.95, 0.25, 0.7, 0xf6b6cf],
        [0.1, 3.2, -0.7, 0.7, 0xffbcd7],
        [-0.95, 3.95, -0.35, 0.6, 0xf3a9c9],
        [1.05, 3.8, 0.55, 0.58, 0xffcbe0],
        [0, 4.3, -0.1, 0.62, 0xffe0ec],
        [-1.62, 3.18, 0.1, 0.5, 0xf8b2ce],
        [1.56, 3.22, 0.2, 0.48, 0xf2a3c2]
      ];
      for (let i = 0; i < blobs.length; i++) {
        const b = blobs[i];
        solid.push(IM.p(G.ico(b[3] * k, 0), b[4], b[0] * k, b[1] * k, b[2] * k));
      }
      // 垂枝樱花
      const hang = [[-1.5, 3.05], [-0.92, 2.86], [-0.36, 2.76], [0.24, 2.8],
        [0.86, 2.76], [1.36, 2.96], [0.35, 2.95], [-0.7, 3.05]];
      for (let i = 0; i < hang.length; i++) {
        const x = hang[i][0] * k, y = hang[i][1] * k;
        solid.push(IM.p(G.cyl(0.032, 0.016, 0.58, 5), 0xc98aab, x, y - 0.25, 0.02, 0, 0, 0.06));
        solid.push(IM.p(G.ico(0.2, 0), 0xf7b9d2, x, y - 0.54, 0.03));
        solid.push(IM.p(G.ico(0.13, 0), 0xffd3e5, x + 0.06, y - 0.67, 0.01));
        solid.push(IM.p(G.ico(0.1, 0), 0xf2a3c2, x - 0.07, y - 0.62, 0.04));
      }
      return { solid: solid, glow: glow };
    },

    /* 红枫 */
    maple: function (seed) {
      const solid = [], glow = [];
      const k = 0.85 + (seed % 4) * 0.1;
      solid.push(IM.p(G.cyl(0.2 * k, 0.32 * k, 3.0 * k, 7), 0x4a3026, 0, 1.5 * k, 0));
      solid.push(IM.p(G.cyl(0.13 * k, 0.17 * k, 1.5 * k, 6), 0x4a3026, -0.5 * k, 2.7 * k, 0, 0, 0, 0.6));
      solid.push(IM.p(G.cyl(0.12 * k, 0.16 * k, 1.4 * k, 6), 0x4a3026, 0.48 * k, 2.75 * k, 0, 0, 0, -0.55));
      const blobs = [
        [0, 3.9, 0, 1.2, 0xd4573a],
        [-1.15, 3.65, 0.2, 0.85, 0xef7a45],
        [1.1, 3.7, -0.1, 0.82, 0xc44a33],
        [-0.35, 4.25, 0.35, 0.75, 0xf2925a],
        [0.55, 4.2, 0.3, 0.68, 0xe0713f]
      ];
      for (let i = 0; i < blobs.length; i++) {
        const b = blobs[i];
        solid.push(IM.p(G.ico(b[3] * k, 0), b[4], b[0] * k, b[1] * k, b[2] * k));
      }
      return { solid: solid, glow: glow };
    },

    /* 竹丛 */
    bamboo: function (seed) {
      const solid = [], glow = [];
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.28 + ((seed * 7 + i * 13) % 5) * 0.05;
        const h = 3.6 + ((seed + i) % 4) * 0.45;
        solid.push(IM.p(G.cyl(0.055, 0.075, h, 6), i % 2 ? 0x5c7a4a : 0x4d6b40, x, h / 2, (i % 3) * 0.2 - 0.2));
        solid.push(IM.p(G.cyl(0.065, 0.065, 0.07, 6), 0x3f5a35, x, h * 0.45, (i % 3) * 0.2 - 0.2));
        solid.push(IM.p(G.cyl(0.065, 0.065, 0.07, 6), 0x3f5a35, x, h * 0.72, (i % 3) * 0.2 - 0.2));
        for (let j = 0; j < 3; j++) {
          solid.push(IM.p(G.box(0.5, 0.02, 0.14), 0x6f8a52, x + (j - 1) * 0.18, h - 0.3 - j * 0.3, (i % 3) * 0.2 - 0.2, 0.1, j * 0.7, 0.35));
        }
      }
      return { solid: solid, glow: glow };
    },

    /* 石灯笼（街景） */
    lantern: function () {
      const parts = IM.props.stoneLantern();
      return parts;
    },

    /* 祭典摊位（街边） */
    festivalStall: function () {
      return IM.props.stall(3.3);
    },

    /* 幟旗 */
    nobori: function (color) {
      const solid = [], glow = [];
      solid.push(IM.p(G.cyl(0.05, 0.06, 3.4, 6), 0x4f3a2a, 0, 1.7, 0));
      solid.push(IM.p(G.box(0.62, 2.0, 0.03), color || 0xb43f33, 0, 2.1, 0.04));
      solid.push(IM.p(G.box(0.66, 0.07, 0.05), 0xd8b56a, 0, 3.12, 0.04));
      solid.push(IM.p(G.cyl(0.13, 0.13, 0.012, 12), 0xf3e7cf, 0, 2.18, 0.07, Math.PI / 2, 0, 0));
      solid.push(IM.p(G.box(0.36, 0.04, 0.014), 0xf3e7cf, 0, 1.78, 0.07));
      solid.push(IM.p(G.box(0.24, 0.04, 0.014), 0xf3e7cf, 0, 1.68, 0.07));
      return { solid: solid, glow: glow };
    },

    /* 岩石 */
    rock: function (seed) {
      const solid = [], glow = [];
      const k = 0.6 + (seed % 4) * 0.12;
      solid.push(IM.p(G.ico(0.75 * k, 0), 0x565064, 0, 0.45 * k, 0, 0.2, seed * 0.7, 0.1, 1.1, 0.8, 1.0));
      solid.push(IM.p(G.ico(0.5 * k, 0), 0x69627a, 0.55 * k, 0.3 * k, 0.2 * k, 0.1, seed, 0.2, 1, 0.7, 0.9));
      solid.push(IM.p(G.ico(0.4 * k, 0), 0x4c6b52, 0, 0.78 * k, 0, 0, 0, 0, 1.3, 0.28, 1.1));
      return { solid: solid, glow: glow };
    },

    /* 草丛 */
    grass: function (seed) {
      const solid = [], glow = [];
      for (let i = 0; i < 4; i++) {
        const a = (seed + i) * 0.9;
        solid.push(IM.p(G.cone(0.06, 0.42, 4), i % 2 ? 0x4e6b60 : 0x5f7a5a,
          Math.cos(a) * 0.18, 0.2, Math.sin(a) * 0.18, Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3));
      }
      return { solid: solid, glow: glow };
    },

    /* 灯笼串（横跨街道高处） */
    lanternString: function () {
      const solid = [], glow = [];
      solid.push(IM.p(G.box(9.6, 0.03, 0.03), 0x3a2a22, 0, 4.1, 0));
      for (let i = -4; i <= 4; i++) {
        const x = i * 1.05;
        solid.push(IM.p(G.box(0.015, 0.16, 0.015), 0x3a2a22, x, 4.0, 0));
        solid.push(IM.p(G.cyl(0.105, 0.105, 0.02, 8), 0x3a2a20, x, 3.92, 0));
        solid.push(IM.p(G.cyl(0.105, 0.105, 0.02, 8), 0x3a2a20, x, 3.72, 0));
        glow.push(IM.p(G.cyl(0.095, 0.095, 0.18, 8), 0xffb45e, x, 3.82, 0));
      }
      return { solid: solid, glow: glow };
    },

    /* 木桶 */
    barrel: function () {
      const solid = [], glow = [];
      solid.push(IM.p(G.cyl(0.32, 0.28, 0.8, 10), 0x8a5c3b, 0, 0.4, 0));
      solid.push(IM.p(G.cyl(0.335, 0.335, 0.06, 10), 0x3f3a44, 0, 0.2, 0));
      solid.push(IM.p(G.cyl(0.335, 0.335, 0.06, 10), 0x3f3a44, 0, 0.6, 0));
      solid.push(IM.p(G.cyl(0.3, 0.3, 0.04, 10), 0x5c3a26, 0, 0.81, 0));
      return { solid: solid, glow: glow };
    }
  };

  /* =========================================================
     收集物 / 道具
     ========================================================= */
  /* 摩拉：贴图贴到圆柱两面，做成真正的 3D 硬币 */
  const coinTex = (function () {
    const loader = new T.TextureLoader();
    const tex = loader.load('assets/coin/ml.png');
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  })();
  const coinFaceMat = new T.MeshBasicMaterial({ map: coinTex, toneMapped: false });
  const coinSideMat = new T.MeshToonMaterial({ color: 0xe0b456, gradientMap: gradientMap });
  const coinRimMat = new T.MeshBasicMaterial({ color: 0xffdc86, toneMapped: false });
  const coinHaloMat = new T.SpriteMaterial({
    map: softGlowTex, color: 0xffc855, transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, opacity: 0.55
  });

  IM.createCoin = function () {
    const g = new T.Group();
    const geo = new T.CylinderGeometry(0.27, 0.27, 0.062, 26);
    geo.rotateX(Math.PI / 2);
    const face = new T.Mesh(geo, [coinSideMat, coinFaceMat, coinFaceMat]);
    g.add(face);
    const rim = new T.Mesh(new T.TorusGeometry(0.272, 0.024, 6, 26), coinRimMat);
    g.add(rim);
    const halo = new T.Sprite(coinHaloMat);
    halo.scale.set(1.05, 1.05, 1);
    halo.position.z = -0.05;
    g.add(halo);
    g.scale.setScalar(0.92);
    return g;
  };
  IM.createOrb = IM.createCoin;

  const powerGlowMat = new T.SpriteMaterial({
    map: softGlowTex, color: 0xffb36b, transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, opacity: 0.95
  });
  IM.createPowerup = function () {
    const g = new T.Group();
    const parts = [
      IM.p(G.cyl(0.13, 0.15, 0.5, 8), 0xe0502c, 0, 0, 0),
      IM.p(G.cone(0.13, 0.26, 8), 0xe8b458, 0, 0.36, 0),
      IM.p(G.cyl(0.155, 0.155, 0.07, 8), 0xf3e7cf, 0, 0.1, 0),
      IM.p(G.box(0.04, 0.16, 0.24), 0xb8372a, 0, -0.2, 0, 0, 0, 0.3),
      IM.p(G.box(0.04, 0.16, 0.24), 0xb8372a, 0, -0.2, 0, 0, 0, -0.3),
      IM.p(G.torus(0.28, 0.02, 4, 16), 0xffd27a, 0, -0.12, 0, Math.PI / 2, 0, 0),
      IM.p(G.octa(0.09), 0xfff0c4, 0, 0.52, 0, 0, 0.2, 0.2),
      IM.p(G.octa(0.05), 0xffc06a, 0.15, 0.6, 0.05),
      IM.p(G.octa(0.04), 0xffc06a, -0.12, 0.62, -0.05)
    ];
    g.add(new T.Mesh(buildGeom(parts), glowMat));
    const halo = new T.Sprite(powerGlowMat);
    halo.scale.set(1.35, 1.35, 1);
    g.add(halo);
    g.scale.setScalar(0.82);
    return g;
  };

  /* 吸铁石：U 形磁铁，红蓝两极 */
  const magnetGlowMat = new T.SpriteMaterial({
    map: softGlowTex, color: 0x7fd0ff, transparent: true,
    blending: T.AdditiveBlending, depthWrite: false, opacity: 0.9
  });
  IM.createMagnet = function () {
    const g = new T.Group();
    const parts = [
      IM.p(G.torus(0.21, 0.075, 8, 18, Math.PI), 0xd8503c, 0, 0.06, 0),
      IM.p(G.box(0.15, 0.3, 0.15), 0xd8503c, -0.21, -0.08, 0),
      IM.p(G.box(0.15, 0.3, 0.15), 0xd8503c, 0.21, -0.08, 0),
      IM.p(G.box(0.152, 0.13, 0.152), 0xcfd6e8, -0.21, -0.29, 0),
      IM.p(G.box(0.152, 0.13, 0.152), 0x8fa8ff, 0.21, -0.29, 0),
      IM.p(G.torus(0.31, 0.016, 4, 20), 0x9ad8ff, 0, 0.06, 0, 0, 0, 0),
      IM.p(G.octa(0.055), 0xd6f2ff, 0.28, 0.3, 0.04),
      IM.p(G.octa(0.04), 0xffffff, -0.3, 0.24, -0.05)
    ];
    g.add(new T.Mesh(buildGeom(parts), glowMat));
    const halo = new T.Sprite(magnetGlowMat);
    halo.scale.set(1.4, 1.4, 1);
    g.add(halo);
    g.scale.setScalar(0.9);
    return g;
  };

  /* 双倍摩拉：两枚叠起的金币 */
  IM.createMora2 = function () {
    const g = new T.Group();
    const parts = [
      IM.p(G.cyl(0.19, 0.19, 0.045, 18), 0xe8b95c, -0.1, -0.06, 0, Math.PI / 2, 0, 0.12),
      IM.p(G.cyl(0.19, 0.19, 0.045, 18), 0xffd98a, 0.11, 0.05, 0.02, Math.PI / 2, 0, -0.12),
      IM.p(G.torus(0.2, 0.017, 4, 18), 0xffeec2, -0.1, -0.06, 0.03, Math.PI / 2, 0, 0.12),
      IM.p(G.torus(0.2, 0.017, 4, 18), 0xfff4d6, 0.11, 0.05, 0.05, Math.PI / 2, 0, -0.12),
      IM.p(G.octa(0.05), 0xfff6dd, 0.3, 0.26, 0.04)
    ];
    g.add(new T.Mesh(buildGeom(parts), glowMat));
    const halo = new T.Sprite(magnetGlowMat.clone());
    halo.material.color.setHex(0xffd58a);
    halo.scale.set(1.5, 1.5, 1);
    g.add(halo);
    g.scale.setScalar(0.9);
    return g;
  };

  /* 疾风冲刺：风环 + 雷晶 */
  IM.createDash = function () {
    const g = new T.Group();
    const parts = [
      IM.p(G.octa(0.19), 0x8fe6ff, 0, 0.04, 0),
      IM.p(G.box(0.09, 0.24, 0.09), 0xbdefff, 0, -0.2, 0),
      IM.p(G.box(0.07, 0.16, 0.07), 0x9ad8ff, 0, 0.26, 0),
      IM.p(G.torus(0.29, 0.017, 4, 20), 0x9ad8ff, 0, 0.02, 0, Math.PI / 2, 0, 0),
      IM.p(G.torus(0.23, 0.014, 4, 18), 0xe6fbff, 0, 0.02, 0)
    ];
    g.add(new T.Mesh(buildGeom(parts), glowMat));
    const halo = new T.Sprite(magnetGlowMat.clone());
    halo.material.color.setHex(0x9fe3ff);
    halo.scale.set(1.5, 1.5, 1);
    g.add(halo);
    g.scale.setScalar(0.9);
    return g;
  };

  /* 头顶转圈的星星 */
  function starTex() {    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const cx = 64, cy = 64, R = 56, r = 24;
    const grd = g.createRadialGradient(cx, cy, 2, cx, cy, 62);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.35, 'rgba(255,236,150,.85)');
    grd.addColorStop(1, 'rgba(255,190,80,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + i * Math.PI / 5;
      const rad = i % 2 === 0 ? R : r;
      const x = cx + Math.cos(a) * rad;
      const y = cy + Math.sin(a) * rad;
      if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.closePath();
    g.fillStyle = '#fff3b8';
    g.fill();
    g.strokeStyle = 'rgba(255,214,110,.9)';
    g.lineWidth = 5;
    g.stroke();
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }
  const starSprMat = new T.SpriteMaterial({
    map: starTex(), transparent: true, depthWrite: false,
    blending: T.AdditiveBlending, toneMapped: false
  });
  IM.createStar = function () {
    const s = new T.Sprite(starSprMat);
    s.scale.set(0.4, 0.4, 1);
    return s;
  };

  /* 烟花特效粒子 */
  IM.createBurst = function (color) {
    const g = new T.Group();
    const parts = [];
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      parts.push(IM.p(G.box(0.03, 0.12, 0.03), color, Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0, 0, 0, -a));
    }
    g.add(new T.Mesh(buildGeom(parts), glowMat));
    return g;
  };
})();
