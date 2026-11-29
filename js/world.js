/* =========================================================
   稻妻街道场景：天空 / 路面 / 町屋 / 鸟居 / 樱花 / 灯火
   ========================================================= */
(function () {
  'use strict';
  const T = THREE;
  const IM = window.IM;

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* ---------------- 程序化贴图 ---------------- */
  function roadTexture() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 1024;
    const g = c.getContext('2d');
    g.fillStyle = '#645c70';
    g.fillRect(0, 0, c.width, c.height);

    const rnd = mulberry32(7);
    const rows = 16, rowH = c.height / rows;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * 46;
      let x = -offset;
      while (x < c.width) {
        const w = 70 + rnd() * 60;
        const shade = 88 + Math.floor(rnd() * 34);
        g.fillStyle = 'rgb(' + (shade + 10) + ',' + (shade + 2) + ',' + (shade + 18) + ')';
        g.fillRect(x + 2, r * rowH + 2, w - 4, rowH - 4);
        // 石面高光
        g.fillStyle = 'rgba(255,255,255,' + (0.02 + rnd() * 0.045) + ')';
        g.fillRect(x + 6, r * rowH + 5, w - 14, 3);
        // 苔痕
        if (rnd() > 0.72) {
          g.fillStyle = 'rgba(74,110,92,' + (0.1 + rnd() * 0.18) + ')';
          g.beginPath();
          g.ellipse(x + w * 0.4, r * rowH + rowH * 0.7, w * 0.28, 5 + rnd() * 5, 0, 0, Math.PI * 2);
          g.fill();
        }
        x += w;
      }
      g.fillStyle = 'rgba(32,27,44,0.5)';
      g.fillRect(0, r * rowH, c.width, 2);
    }
    // 两侧排水石带
    g.fillStyle = 'rgba(52,46,66,0.85)';
    g.fillRect(0, 0, 26, c.height);
    g.fillRect(c.width - 26, 0, 26, c.height);
    g.fillStyle = 'rgba(120,112,138,0.5)';
    for (let i = 0; i < 20; i++) {
      g.fillRect(4, i * 52 + 6, 18, 3);
      g.fillRect(c.width - 22, i * 52 + 6, 18, 3);
    }
    // 细碎裂纹
    g.strokeStyle = 'rgba(38,32,50,0.34)';
    for (let i = 0; i < 60; i++) {
      g.beginPath();
      const x = rnd() * c.width, y = rnd() * c.height;
      g.moveTo(x, y);
      g.lineTo(x + rnd() * 30 - 15, y + rnd() * 26);
      g.stroke();
    }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }

  function groundTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#2c3040';
    g.fillRect(0, 0, 256, 256);
    const rnd = mulberry32(21);
    for (let i = 0; i < 900; i++) {
      const x = rnd() * 256, y = rnd() * 256;
      const v = rnd();
      if (v > 0.72) g.fillStyle = 'rgba(86,96,78,0.45)';
      else if (v > 0.45) g.fillStyle = 'rgba(48,42,70,0.5)';
      else g.fillStyle = 'rgba(34,32,50,0.55)';
      g.fillRect(x, y, 2 + rnd() * 4, 2 + rnd() * 3);
    }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }

  function skyTexture() {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 1024;
    const g = c.getContext('2d');
    const grd = g.createLinearGradient(0, 0, 0, 1024);
    grd.addColorStop(0.0, '#0d0a1c');
    grd.addColorStop(0.28, '#1d1533');
    grd.addColorStop(0.46, '#33204a');
    grd.addColorStop(0.6, '#58305c');
    grd.addColorStop(0.69, '#894862');
    grd.addColorStop(0.755, '#c4705f');
    grd.addColorStop(0.80, '#b06a63');
    grd.addColorStop(0.86, '#57335a');
    grd.addColorStop(1.0, '#1d1530');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 1024);

    // 云带
    const rnd = mulberry32(3);
    for (let i = 0; i < 24; i++) {
      const y = 480 + rnd() * 320;
      const w = 60 + rnd() * 240;
      const h = 6 + rnd() * 26;
      g.fillStyle = 'rgba(30,22,50,' + (0.1 + rnd() * 0.25) + ')';
      g.beginPath();
      g.ellipse(rnd() * 64, y, w / 2, h / 2, 0, 0, Math.PI * 2);
      g.fill();
    }
    for (let i = 0; i < 8; i++) {
      const y = 690 + rnd() * 110;
      g.fillStyle = 'rgba(255,190,150,' + (0.04 + rnd() * 0.07) + ')';
      g.beginPath();
      g.ellipse(rnd() * 64, y, 40 + rnd() * 80, 3 + rnd() * 8, 0, 0, Math.PI * 2);
      g.fill();
    }
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }

  /* ---------------- 场景 ---------------- */
  IM.World = function (scene) {
    const root = new T.Group();
    scene.add(root);
    this.group = root;
    this.scene = scene;
    this.chunks = [];
    this.flash = 0;
    this.flashTimer = 16 + Math.random() * 8;
    this.onThunder = null;
    this.menu = true;
    this.time = 0;

    scene.fog = new T.Fog(0x2c2044, 55, 300);

    /* ---- 灯光 ---- */
    const hemi = new T.HemisphereLight(0x9b84e0, 0x2a2338, 0.9);
    scene.add(hemi);
    this.hemi = hemi;

    const ambient = new T.AmbientLight(0x4a3a6b, 0.55);
    scene.add(ambient);
    this.ambient = ambient;

    const key = new T.DirectionalLight(0xffd6ac, 1.85);
    key.position.set(6, 13, 11);
    scene.add(key);
    this.key = key;

    const rim = new T.DirectionalLight(0x9a76ff, 0.85);
    rim.position.set(-7, 7, -14);
    scene.add(rim);

    /* ---- 天空 ---- */
    const skyMat = new T.MeshBasicMaterial({
      map: skyTexture(), side: T.BackSide, depthWrite: false, fog: false, toneMapped: false
    });
    this.skyMat = skyMat;
    const sky = new T.Mesh(new T.SphereGeometry(520, 24, 18), skyMat);
    sky.frustumCulled = false;
    scene.add(sky);

    // 月
    const moonTex = new T.SpriteMaterial({
      map: IM.softGlowTex, color: 0xf7e7cd, transparent: true,
      opacity: 0.85, depthWrite: false, fog: false, toneMapped: false
    });
    const moon = new T.Sprite(moonTex);
    moon.position.set(-150, 155, -430);
    moon.scale.set(95, 95, 1);
    scene.add(moon);
    const moonCore = new T.Sprite(moonTex.clone());
    moonCore.material.opacity = 0.95;
    moonCore.material.color.set(0xfff3dc);
    moonCore.position.copy(moon.position);
    moonCore.scale.set(34, 34, 1);
    scene.add(moonCore);

    /* ---- 路面 ---- */
    this.roadTex = roadTexture();
    this.roadTex.repeat.set(1, 34);
    const roadMat = new T.MeshBasicMaterial({ map: this.roadTex, color: 0xbcb3c9 });
    const road = new T.Mesh(new T.PlaneGeometry(7.8, 420), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, -170);
    root.add(road);

    const groundTex = groundTexture();
    groundTex.repeat.set(30, 60);
    const groundMat = new T.MeshBasicMaterial({ map: groundTex, color: 0x8e8898 });
    [-1, 1].forEach(function (s) {
      const p = new T.Mesh(new T.PlaneGeometry(70, 440), groundMat);
      p.rotation.x = -Math.PI / 2;
      p.position.set(s * 39.5, -0.04, -170);
      root.add(p);
    });

    // 路边石缘
    const kerbMat = new T.MeshBasicMaterial({ color: 0x50485f });
    [-1, 1].forEach(function (s) {
      const k = new T.Mesh(new T.BoxGeometry(0.32, 0.2, 420), kerbMat);
      k.position.set(s * 4.02, 0.09, -170);
      root.add(k);
    });

    /* ---- 远景 ---- */
    this.buildFarScenery(scene);

    /* ---- 街区 ---- */
    this.chunkLen = 26;
    this.chunkCount = 11;
    this.buildChunks();

    /* ---- 樱花花瓣 ---- */
    this.buildPetals();

    /* ---- 雷元素微光 ---- */
    this.buildWisps();
  };

  IM.World.prototype.buildFarScenery = function (scene) {
    // 远山
    const mountParts = [];
    const rnd = mulberry32(51);
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 62 + (rnd() - 0.5) * 30;
      const h = 50 + rnd() * 70;
      const z = -300 - rnd() * 40;
      mountParts.push(IM.p(new T.ConeGeometry(45 + rnd() * 38, h, 5), 0x2a2142, x, h / 2 - 6, z, 0, rnd() * 1.5, 0));
    }
    const mountGeo = IM.buildGeom(mountParts);
    const mountMat = new T.MeshBasicMaterial({ vertexColors: true, color: 0x8b7fae });
    scene.add(new T.Mesh(mountGeo, mountMat));

    // 天守阁（远眺）
    const solid = [], glow = [];
    const baseZ = -238;
    solid.push(IM.p(new T.CylinderGeometry(30, 44, 26, 6), 0x2c2547, 24, 8, baseZ));
    // 城墙
    solid.push(IM.p(new T.BoxGeometry(34, 7, 24), 0x2f2748, 24, 22, baseZ));
    solid.push(IM.p(new T.BoxGeometry(36, 1.2, 26), 0x3a3057, 24, 25.2, baseZ));
    for (let i = 0; i < 4; i++) {
      const w = 19 - i * 3.4;
      const y = 28 + i * 8.2;
      solid.push(IM.p(new T.BoxGeometry(w, 6.4, w * 0.72), 0x37305a, 24, y, baseZ));
      solid.push(IM.p(new T.BoxGeometry(w + 5.5, 1.1, w * 0.72 + 5), 0x1e1a36, 24, y + 3.9, baseZ, 0.16));
      solid.push(IM.p(new T.BoxGeometry(w + 4.5, 1.0, w * 0.72 + 4.2), 0x1e1a36, 24, y + 3.6, baseZ, -0.16));
      solid.push(IM.p(new T.BoxGeometry(w + 0.4, 0.6, 0.6), 0x171332, 24, y + 4.6, baseZ));
      for (let j = 0; j < 3; j++) {
        glow.push(IM.p(new T.BoxGeometry(1.6, 1.4, 0.3), 0xffc07a,
          24 - w * 0.28 + j * w * 0.28, y + 0.4, baseZ - w * 0.36 - 0.1));
      }
    }
    solid.push(IM.p(new T.ConeGeometry(6.5, 12, 4), 0x1c1835, 24, 62, baseZ, 0, Math.PI / 4, 0));
    solid.push(IM.p(new T.CylinderGeometry(0.4, 0.5, 6, 6), 0xd2a94f, 24, 70, baseZ));
    const castleSolid = IM.buildGeom(solid);
    const castleMat = new T.MeshBasicMaterial({ vertexColors: true, color: 0x9a8fc0 });
    scene.add(new T.Mesh(castleSolid, castleMat));
    const castleGlow = IM.buildGeom(glow);
    const glowMat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true, color: 0xffb066 });
    scene.add(new T.Mesh(castleGlow, glowMat));

    // 山头鸟居剪影
    const tParts = [];
    tParts.push(IM.p(new T.BoxGeometry(0.9, 7, 0.9), 0x2a2142, -58, 40, -268));
    tParts.push(IM.p(new T.BoxGeometry(0.9, 7, 0.9), 0x2a2142, -48, 40, -268));
    tParts.push(IM.p(new T.BoxGeometry(12, 1.1, 1.2), 0x2a2142, -53, 43.4, -268));
    tParts.push(IM.p(new T.BoxGeometry(9.5, 0.8, 1.1), 0x2a2142, -53, 41.4, -268));
    scene.add(new T.Mesh(IM.buildGeom(tParts), new T.MeshBasicMaterial({ vertexColors: true, color: 0x6e6390 })));
  };

  /* ---------------- 街区 ---------------- */
  IM.World.prototype.buildChunks = function () {
    const L = this.chunkLen, N = this.chunkCount;
    const self = this;
    for (let i = 0; i < N; i++) {
      const z = -i * L;
      const group = new T.Group();
      group.position.z = z;
      this.group.add(group);
      this.fillChunk(group, i);
      this.chunks.push(group);
    }
    this.totalLen = L * N;
  };

  IM.World.prototype.fillChunk = function (group, idx) {
    const rnd = mulberry32(9173 + idx * 613);
    const solidGeos = [], glowGeos = [];
    const S = IM.scenery;
    const self = this;

    function place(def, x, z, ry, scale) {
      if (!def) return;
      const m = new T.Matrix4().compose(
        new T.Vector3(x, 0, z),
        new T.Quaternion().setFromEuler(new T.Euler(0, ry || 0, 0)),
        new T.Vector3(scale || 1, scale || 1, scale || 1)
      );
      if (def.solid && def.solid.length) solidGeos.push(IM.buildGeom(def.solid, m));
      if (def.glow && def.glow.length) glowGeos.push(IM.buildGeom(def.glow, m));
    }

    // 建筑
    [-1, 1].forEach(function (side) {
      const count = rnd() > 0.42 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        const z = count === 2 ? (k === 0 ? -7.4 : 6.6) : (-3 + rnd() * 8);
        const x = side * (7.9 + rnd() * 0.9);
        const ry = side < 0 ? -Math.PI / 2 : Math.PI / 2;
        place(S.building(Math.floor(rnd() * 3)), x, z, ry + (rnd() - 0.5) * 0.05);
      }
      // 屋后树木
      const treeN = 1 + (rnd() > 0.45 ? 1 : 0);
      for (let k = 0; k < treeN; k++) {
        const x = side * (11.5 + rnd() * 3);
        const z = -9 + rnd() * 17;
        const pick = rnd();
        if (pick < 0.52) place(S.sakura(Math.floor(rnd() * 9)), x, z, rnd() * 6.28);
        else if (pick < 0.82) place(S.maple(Math.floor(rnd() * 9)), x, z, rnd() * 6.28);
        else place(S.bamboo(Math.floor(rnd() * 9)), x, z, rnd() * 6.28);
      }
      // 街边灯笼
      const lanternZ = -8 + rnd() * 15;
      place(S.lantern(), side * 4.72, lanternZ, 0);
      // 幟旗
      if (rnd() > 0.35) {
        place(S.nobori(rnd() > 0.5 ? 0xb43f33 : 0x33406b), side * 4.55, -10 + rnd() * 19, side < 0 ? -Math.PI / 2 : Math.PI / 2);
      }
      // 摊位
      if (rnd() > 0.6) {
        place(S.festivalStall(), side * 5.9, -8 + rnd() * 16, side < 0 ? -Math.PI / 2 : Math.PI / 2);
      }
      // 岩石与草
      if (rnd() > 0.4) place(S.rock(Math.floor(rnd() * 8)), side * (8.5 + rnd() * 3), -11 + rnd() * 22, rnd() * 6.28);
      for (let k = 0; k < 3; k++) {
        place(S.grass(Math.floor(rnd() * 9)), side * (4.6 + rnd() * 1.1), -12 + rnd() * 24, rnd() * 6.28);
      }
      if (rnd() > 0.55) place(S.barrel(), side * (5.2 + rnd() * 1.4), -10 + rnd() * 20, rnd() * 6.28);
    });

    // 横跨街道的鸟居（抬高放大，避免镜头从横梁中间穿过）
    if (idx > 0 && idx % 3 === 2) {
      place(S.torii(), 0, 0, 0, 1.5);
    }
    // 高挂灯笼串
    if (idx > 0 && idx % 4 === 1) {
      place(S.lanternString(), 0, 4, 0, 1.4);
    }

    const solidGeo = IM.mergeGeos(solidGeos);
    const solidMesh = new T.Mesh(solidGeo, IM.toonMat);
    group.add(solidMesh);
    if (glowGeos.length) {
      group.add(new T.Mesh(IM.mergeGeos(glowGeos), IM.glowMat));
    }
    solidGeos.length = 0;
    glowGeos.length = 0;
  };

  /* ---------------- 花瓣 ---------------- */
  IM.World.prototype.buildPetals = function () {
    const N = 150;
    const geo = new T.PlaneGeometry(0.11, 0.15);
    const mat = new T.MeshBasicMaterial({
      color: 0xffc0da, side: T.DoubleSide, transparent: true, opacity: 0.92,
      depthWrite: false, toneMapped: false
    });
    const mesh = new T.InstancedMesh(geo, mat, N);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    const colors = [0xffc0da, 0xffb0cd, 0xf6a3c2, 0xffd6e6];
    const c = new T.Color();
    this.petals = [];
    const rnd = mulberry32(88);
    for (let i = 0; i < N; i++) {
      this.petals.push({
        x: (rnd() - 0.5) * 22,
        y: rnd() * 8 + 0.6,
        z: -30 + rnd() * 40,
        vy: 0.25 + rnd() * 0.5,
        sway: rnd() * Math.PI * 2,
        rot: rnd() * Math.PI * 2,
        spin: (rnd() - 0.5) * 3
      });
      c.set(colors[i % colors.length]);
      mesh.setColorAt(i, c);
    }
    this.petalMesh = mesh;
    this.group.add(mesh);
    this.petalDummy = new T.Object3D();
    this.updatePetals(0, 0);
  };

  IM.World.prototype.updatePetals = function (dt, speed) {
    const d = this.petalDummy;
    const ps = this.petals;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.sway += dt * 1.6;
      p.y -= p.vy * dt;
      p.z += (speed * 0.16 + 0.7) * dt;
      p.x += Math.sin(p.sway) * dt * 0.5;
      p.rot += p.spin * dt;
      if (p.y < 0.1 || p.z > 12) {
        p.y = 5 + Math.random() * 5;
        p.z = -32 + Math.random() * 10;
        p.x = (Math.random() - 0.5) * 20;
      }
      d.position.set(p.x, p.y, p.z);
      d.rotation.set(p.rot * 0.7, p.rot, p.sway * 0.5);
      const s = 0.7 + (i % 5) * 0.12;
      d.scale.set(s, s, s);
      d.updateMatrix();
      this.petalMesh.setMatrixAt(i, d.matrix);
    }
    this.petalMesh.instanceMatrix.needsUpdate = true;
  };

  /* ---------------- 雷元素微光 ---------------- */
  IM.World.prototype.buildWisps = function () {
    const N = 26;
    const pos = new Float32Array(N * 3);
    this.wispData = [];
    for (let i = 0; i < N; i++) {
      this.wispData.push({
        x: (Math.random() - 0.5) * 26,
        y: 0.6 + Math.random() * 5,
        z: -30 + Math.random() * 34,
        ph: Math.random() * 6.28
      });
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const mat = new T.PointsMaterial({
      size: 0.16, map: IM.softGlowTex, color: 0xb388ff, transparent: true,
      opacity: 0.8, depthWrite: false, blending: T.AdditiveBlending,
      sizeAttenuation: true, toneMapped: false
    });
    this.wispPoints = new T.Points(geo, mat);
    this.wispPoints.frustumCulled = false;
    this.group.add(this.wispPoints);
  };

  IM.World.prototype.updateWisps = function (dt, speed) {
    const arr = this.wispPoints.geometry.attributes.position.array;
    for (let i = 0; i < this.wispData.length; i++) {
      const w = this.wispData[i];
      w.ph += dt;
      w.z += speed * 0.35 * dt;
      if (w.z > 8) {
        w.z = -34 - Math.random() * 8;
        w.x = (Math.random() - 0.5) * 24;
        w.y = 0.6 + Math.random() * 5;
      }
      arr[i * 3] = w.x + Math.sin(w.ph * 0.8) * 0.4;
      arr[i * 3 + 1] = w.y + Math.sin(w.ph * 1.3) * 0.25;
      arr[i * 3 + 2] = w.z;
    }
    this.wispPoints.geometry.attributes.position.needsUpdate = true;
  };

  /* ---------------- 每帧更新 ---------------- */
  IM.World.prototype.update = function (dt, speed) {
    this.time += dt;
    // 路面滚动
    this.roadTex.offset.y += speed * dt * 0.095;
    // 街区滚动
    const len = this.totalLen;
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      c.position.z += speed * dt;
      if (c.position.z > 30) c.position.z -= len;
    }
    this.updatePetals(dt, speed);
    this.updateWisps(dt, speed);

    // 雷电闪光（主界面不计时，避免开局瞬间凭空闪一次）
    if (!this.menu) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) {
        this.flashTimer = 14 + Math.random() * 16;
        this.flash = 1;
        if (this.onThunder) this.onThunder();
      }
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 2.6);
      const f = this.flash;
      this.skyMat.color.setRGB(1 + f * 0.55, 1 + f * 0.42, 1 + f * 0.95);
      this.hemi.intensity = 0.9 + f * 1.3;
      this.ambient.intensity = 0.55 + f * 0.9;
    } else {
      this.skyMat.color.setRGB(1, 1, 1);
      this.hemi.intensity = 0.9;
      this.ambient.intensity = 0.55;
    }
  };

  IM.World.prototype.setMenu = function (menu) {
    this.menu = menu;
    if (menu) this.flash = 0;
  };
})();
