/* 生日圣诞树：光点组成的树、金属挂饰、照片，支持散开与聚合 */
const TREE = (() => {
  const BASE_Y = -3.45;
  const HEIGHT = 7.5;
  const BASE_RADIUS = 2.55;
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  let group = null;
  let groundGroup = null;
  let ornamentGroup = null;
  let dotsMat = null;
  let photos = [];
  let photoMeshes = [];
  let photoTextures = [];
  let disposables = [];
  let ornamentMats = [];
  let starMesh = null;
  let starMat = null;
  let starGlow = null;
  let flareA = null;
  let flareB = null;
  let flareMat = null;
  let phase = 1;
  let target = 1;
  let spin = 0;
  let ready = false;

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const smoothstep = (t) => t * t * (3 - 2 * t);

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a += 0x6d2b79f5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function own(item) {
    disposables.push(item);
    return item;
  }

  const MAX_TEXTURE_SIDE = 1024;

  function fitTexture(tex, src) {
    const image = tex.image;
    const longSide = Math.max(image.width, image.height);
    const base = { colorSpace: THREE.SRGBColorSpace, anisotropy: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
    if (longSide <= MAX_TEXTURE_SIDE) {
      Object.assign(tex, base);
      tex.userData.source = src;
      return tex;
    }
    const scale = MAX_TEXTURE_SIDE / longSide;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    tex.dispose();
    const scaled = Object.assign(new THREE.CanvasTexture(canvas), base);
    scaled.userData.source = src;
    return scaled;
  }

  async function load(list) {
    if (!list || !list.length) {
      throw new Error("No photos yet.\nAdd some in the photos panel, or register images in js/photos.js.");
    }
    const loader = new THREE.TextureLoader();
    const failed = [];
    const textures = await Promise.all(
      list.map(async (src) => {
        try {
          const tex = await loader.loadAsync(src);
          return fitTexture(tex, src);
        } catch (err) {
          failed.push(src);
          return null;
        }
      })
    );
    if (failed.length) {
      throw new Error("These photos could not be loaded:\n" + failed.join("\n"));
    }
    return textures;
  }

  function makeStarGeometry(outer, inner, depth) {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.016,
      bevelSegments: 2,
      curveSegments: 2,
    });
    geo.center();
    return geo;
  }

  function build(textures, sources) {
    dispose();
    photoTextures = textures.filter(Boolean);
    ornamentMats = [];
    group = new THREE.Group();
    groundGroup = new THREE.Group();
    APP.scene.add(group, groundGroup);

    buildDots();
    buildOrnaments();
    buildPhotos(textures, sources || textures.map((tex) => tex.userData.source || tex.image.src));
    buildStar();
    buildGround();

    group.visible = false;
    groundGroup.visible = false;
    ready = true;
    phase = 1;
    target = 1;
  }

  function buildDots() {
    const count = 7600;
    const positions = new Float32Array(count * 3);
    const scatter = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const twinkles = new Float32Array(count);

    const palette = [
      [1.0, 0.95, 0.84, 16],
      [1.0, 0.86, 0.58, 6],
      [1.0, 0.74, 0.44, 3],
      [0.92, 0.9, 1.0, 2],
    ];
    const weighted = [];
    palette.forEach(([r, g, b, w]) => {
      for (let i = 0; i < w; i++) weighted.push([r, g, b]);
    });

    for (let i = 0; i < count; i++) {
      const t = 1 - Math.sqrt(1 - Math.random());
      const coneR = BASE_RADIUS * Math.pow(1 - t, 0.98);
      const shell = Math.random() < 0.86 ? 0.88 + Math.random() * 0.12 : 0.3 + Math.random() * 0.54;
      const r = coneR * shell;
      const a = Math.random() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const y = BASE_Y + 0.04 + t * HEIGHT + (Math.random() - 0.5) * 0.14;
      const z = Math.sin(a) * r;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      const dirLength = Math.hypot(x, z) || 1;
      const spread = 5.2 + Math.random() * 6.4;
      scatter[i * 3] = (x / dirLength) * spread + (Math.random() - 0.5) * 0.8;
      scatter[i * 3 + 1] = Math.min(8.2, Math.max(-5.4, y + (Math.random() - 0.3) * 6.4));
      scatter[i * 3 + 2] = (z / dirLength) * spread + (Math.random() - 0.5) * 0.8;

      const big = Math.random() < 0.035;
      const c = big
        ? Math.random() < 0.6
          ? [1.0, 0.8, 0.5]
          : [1.0, 0.66, 0.4]
        : weighted[Math.floor(Math.random() * weighted.length)];
      colors[i * 3] = c[0];
      colors[i * 3 + 1] = c[1];
      colors[i * 3 + 2] = c[2];

      sizes[i] = big ? 5.0 + Math.random() * 3.6 : 1.9 + Math.random() * 2.3;
      phases[i] = Math.random();
      twinkles[i] = 0.55 + Math.random() * 1.9;
    }

    const geo = own(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aScatter", new THREE.BufferAttribute(scatter, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geo.setAttribute("aTwinkle", new THREE.BufferAttribute(twinkles, 1));

    dotsMat = own(new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0 },
        uOpacity: { value: 1 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uProgress;
        uniform float uPixelRatio;
        attribute vec3 aScatter;
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        attribute float aTwinkle;
        varying vec3 vColor;
        varying float vBright;
        void main() {
          vec3 p = mix(position, aScatter, uProgress);
          p.x += sin(uTime * 0.45 + aPhase * 6.2831 + p.y * 0.35) * 0.09 * uProgress;
          p.z += cos(uTime * 0.38 + aPhase * 5.173 + p.y * 0.28) * 0.09 * uProgress;
          p.y += sin(uTime * 0.5 + aPhase * 4.71 + p.x * 0.4) * 0.07 * uProgress;
          float tw = 0.62 + 0.38 * sin(uTime * aTwinkle + aPhase * 6.2831);
          vBright = mix(tw, 0.72 + 0.28 * tw, uProgress);
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float depth = max(0.8, -mv.z);
          gl_PointSize = aSize * uPixelRatio * (16.0 / depth) * (0.82 + 0.3 * tw);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor;
        varying float vBright;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float a = smoothstep(0.5, 0.04, d);
          a = pow(a, 1.8);
          gl_FragColor = vec4(vColor * vBright, a * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));

    const points = new THREE.Points(geo, dotsMat);
    points.frustumCulled = false;
    group.add(points);

    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: own(APP.radialTexture("rgba(255,214,150,.9)", "rgba(255,178,110,.35)")),
      color: 0xffd9a6,
      transparent: true,
      opacity: 0.16,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    own(halo.material);
    halo.scale.set(11, 11, 1);
    halo.position.set(0, BASE_Y + HEIGHT * 0.42, 0);
    group.add(halo);
  }

  function buildOrnaments() {
    ornamentGroup = new THREE.Group();
    group.add(ornamentGroup);

    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd9b476,
      metalness: 0.95,
      roughness: 0.2,
      emissive: 0x2c1c06,
      emissiveIntensity: 0.4,
      transparent: true,
    });
    const ivoryMat = new THREE.MeshStandardMaterial({
      color: 0xf1e6cf,
      metalness: 0.18,
      roughness: 0.5,
      transparent: true,
    });
    const wineMat = new THREE.MeshStandardMaterial({
      color: 0x7a1620,
      metalness: 0.55,
      roughness: 0.26,
      emissive: 0x1c0305,
      emissiveIntensity: 0.3,
      transparent: true,
    });
    const mats = [goldMat, ivoryMat, wineMat];
    mats.forEach((mat) => {
      own(mat);
      ornamentMats.push(mat);
    });

    const sphereGeo = own(new THREE.SphereGeometry(1, 18, 14));
    const capGeo = own(new THREE.CylinderGeometry(0.018, 0.022, 0.028, 8));
    const threadGeo = own(new THREE.CylinderGeometry(0.0035, 0.0035, 0.2, 4));
    const capMat = own(new THREE.MeshStandardMaterial({
      color: 0xc9a86b,
      metalness: 0.9,
      roughness: 0.3,
      transparent: true,
    }));

    const count = 26;
    for (let i = 0; i < count; i++) {
      const t = 0.09 + Math.random() * 0.68;
      const a = Math.random() * Math.PI * 2;
      const radius = BASE_RADIUS * Math.pow(1 - t, 0.98) + 0.05;
      const y = BASE_Y + t * HEIGHT;

      const holder = new THREE.Group();
      holder.position.set(Math.cos(a) * radius, y, Math.sin(a) * radius);

      const ballR = 0.085 + Math.random() * 0.075;
      const mat = mats[Math.floor(Math.random() * mats.length)];
      const ball = new THREE.Mesh(sphereGeo, mat);
      ball.scale.setScalar(ballR);
      holder.add(ball);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.y = ballR + 0.012;
      holder.add(cap);

      const thread = new THREE.Mesh(threadGeo, capMat);
      thread.position.y = ballR + 0.11;
      holder.add(thread);

      ornamentGroup.add(holder);
    }
  }

  function photoSize(aspect, density) {
    const maxW = 0.86 * density;
    const maxH = 0.94 * density;
    let w = maxW;
    let h = w / aspect;
    if (h > maxH) {
      h = maxH;
      w = h * aspect;
    }
    return { w, h };
  }

  function buildPhotos(textures, sources) {
    const frameMat = own(new THREE.MeshStandardMaterial({
      color: 0xf7f1e3,
      roughness: 0.8,
      metalness: 0.04,
    }));

    const total = textures.length;
    const density = Math.min(1.12, Math.sqrt(56 / total));

    textures.forEach((tex, i) => {
      const aspect = tex ? tex.image.width / tex.image.height : 0.72;
      const { w, h } = photoSize(aspect, density);
      const border = 0.038;

      const holder = new THREE.Group();
      const t = total === 1 ? 0.5 : i / (total - 1);
      const yFrac = 0.1 + t * 0.8;
      const y = BASE_Y + yFrac * HEIGHT;
      const radius = BASE_RADIUS * Math.pow(1 - yFrac, 0.98) + 0.38;
      const angle = i * GOLDEN + 0.6;
      const r = radius * (0.96 + Math.random() * 0.08);
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const yj = y + (Math.random() - 0.5) * 0.16;

      holder.position.set(x, yj, z);
      holder.lookAt(x * 2.4, yj + 0.04, z * 2.4);
      holder.rotateZ((Math.random() - 0.5) * 0.42);
      holder.rotateX((Math.random() - 0.5) * 0.18);
      holder.rotateY((Math.random() - 0.5) * 0.12);
      holder.scale.setScalar((0.94 + Math.random() * 0.12) * (1.06 - t * 0.28));

      const source = sources[i];
      const frameGeo = own(new THREE.BoxGeometry(w + border * 2, h + border * 2, 0.026));
      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.userData.source = source;
      const photoGeo = own(new THREE.PlaneGeometry(w, h));
      const photoMat = own(new THREE.MeshBasicMaterial(tex
        ? { map: tex, toneMapped: false }
        : { color: 0x15110d, toneMapped: false }));
      const photo = new THREE.Mesh(photoGeo, photoMat);
      photo.position.z = 0.017;
      photo.userData.source = source;
      const photoBack = new THREE.Mesh(photoGeo, photoMat);
      photoBack.position.z = -0.017;
      photoBack.rotation.y = Math.PI;
      photoBack.userData.source = source;
      holder.add(frame, photo, photoBack);
      photoMeshes.push(frame, photo, photoBack);

      const dir = new THREE.Vector3(
        Math.random() * 2 - 1,
        Math.random() * 2 - 1,
        Math.random() * 2 - 1
      ).normalize();
      const dist = 4.8 + Math.random() * 2.8;
      const scatterPos = dir.multiplyScalar(dist);
      scatterPos.y = Math.max(-4.1, Math.min(4.5, scatterPos.y * 0.82));
      scatterPos.z = Math.max(-8.0, Math.min(5.2, scatterPos.z));

      const scatterQ = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.5,
          (Math.random() - 0.5) * 0.6
        )
      );

      group.add(holder);
      photos.push({
        obj: holder,
        source,
        frame,
        photo,
        photoBack,
        photoMat,
        density,
        home: holder.position.clone(),
        homeQ: holder.quaternion.clone(),
        scatter: scatterPos,
        scatterQ,
        delay: Math.random() * 0.3,
        seed: Math.random() * Math.PI * 2,
      });
    });
  }

  function setPhotoTexture(index, tex) {
    const item = photos[index];
    if (!item) return;
    const aspect = tex.image.width / tex.image.height;
    const { w, h } = photoSize(aspect, item.density);
    const border = 0.038;
    item.frame.geometry.dispose();
    item.frame.geometry = own(new THREE.BoxGeometry(w + border * 2, h + border * 2, 0.026));
    item.photo.geometry.dispose();
    item.photoBack.geometry.dispose();
    const photoGeo = own(new THREE.PlaneGeometry(w, h));
    item.photo.geometry = photoGeo;
    item.photoBack.geometry = photoGeo;
    const prev = item.photoMat.map;
    item.photoMat.map = tex;
    item.photoMat.color.set(0xffffff);
    item.photoMat.needsUpdate = true;
    if (prev && prev !== tex) {
      const at = photoTextures.indexOf(prev);
      if (at >= 0) photoTextures.splice(at, 1);
      prev.dispose();
    }
    photoTextures.push(tex);
  }

  function thumbFor(src) {
    const match = /^photos\/([^/]+\.jpg)$/i.exec(src);
    return match ? "photos/thumbs/" + match[1] : null;
  }

  async function loadOne(src) {
    const tex = await new THREE.TextureLoader().loadAsync(src);
    return fitTexture(tex, src);
  }

  function buildStar() {
    const geo = own(makeStarGeometry(0.4, 0.15, 0.08));
    starMat = own(new THREE.MeshBasicMaterial({
      color: 0xffe7ab,
      toneMapped: false,
      transparent: true,
    }));
    starMesh = new THREE.Mesh(geo, starMat);
    starMesh.position.set(0, BASE_Y + HEIGHT + 0.36, 0);
    group.add(starMesh);

    const glowTex = own(APP.radialTexture("rgba(255,248,222,1)", "rgba(255,214,132,.5)"));
    starGlow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xffe6ae,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.85,
    }));
    own(starGlow.material);
    starGlow.position.copy(starMesh.position);
    starGlow.scale.set(2.4, 2.4, 1);
    group.add(starGlow);

    const flareTex = own(APP.radialTexture("rgba(255,250,230,1)", "rgba(255,220,150,.3)"));
    flareMat = own(new THREE.MeshBasicMaterial({
      map: flareTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.4,
    }));
    const flareGeoA = own(new THREE.PlaneGeometry(2.3, 0.07));
    const flareGeoB = own(new THREE.PlaneGeometry(0.07, 2.3));
    flareA = new THREE.Mesh(flareGeoA, flareMat);
    flareB = new THREE.Mesh(flareGeoB, flareMat);
    flareA.position.copy(starMesh.position);
    flareB.position.copy(starMesh.position);
    flareA.position.z += 0.01;
    flareB.position.z += 0.011;
    group.add(flareA, flareB);
  }

  function buildGround() {
    const count = 1500;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const palette = [
      [1.0, 0.94, 0.8],
      [1.0, 0.82, 0.52],
      [0.82, 0.78, 1.0],
    ];
    const rand = mulberry32(20261225);
    for (let i = 0; i < count; i++) {
      const radius = 1.8 + Math.pow(rand(), 1.55) * 7.6;
      const angle = rand() * Math.PI * 2;
      pos[i * 3] = Math.cos(angle) * radius;
      pos[i * 3 + 1] = BASE_Y - 0.04 + rand() * 0.16;
      pos[i * 3 + 2] = Math.sin(angle) * radius;
      const c = palette[Math.floor(rand() * palette.length)];
      const k = 0.3 + rand() * 0.6;
      col[i * 3] = c[0] * k;
      col[i * 3 + 1] = c[1] * k;
      col[i * 3 + 2] = c[2] * k;
    }
    const geo = own(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const sprite = own(APP.radialTexture("rgba(255,255,255,.95)", "rgba(255,235,200,.5)"));
    const mat = own(new THREE.PointsMaterial({
      size: 0.06,
      map: sprite,
      transparent: true,
      opacity: 0.7,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    }));
    groundGroup.add(new THREE.Points(geo, mat));

    const glowTex = own(APP.radialTexture("rgba(255,198,120,.8)", "rgba(150,96,255,.22)"));
    const glowMat = own(new THREE.MeshBasicMaterial({
      map: glowTex,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }));
    const glowGeo = own(new THREE.PlaneGeometry(12, 12));
    const glowPlane = new THREE.Mesh(glowGeo, glowMat);
    glowPlane.rotation.x = -Math.PI / 2;
    glowPlane.position.y = BASE_Y - 0.1;
    groundGroup.add(glowPlane);
  }

  function update(dt, elapsed) {
    if (!ready) return;

    const diff = target - phase;
    if (diff !== 0) {
      const step = dt / 1.35;
      phase += Math.sign(diff) * Math.min(Math.abs(diff), step);
    }
    const eased = easeInOut(phase);
    const fade = 1 - eased;

    for (let i = 0; i < photos.length; i++) {
      const p = photos[i];
      const local = clamp01((eased - p.delay) / Math.max(0.0001, 1 - p.delay));
      const l = smoothstep(local);
      p.obj.position.lerpVectors(p.home, p.scatter, l);
      p.obj.quaternion.slerpQuaternions(p.homeQ, p.scatterQ, l);
      if (l > 0) {
        p.obj.position.y += Math.sin(elapsed * 0.55 + p.seed) * 0.06 * l;
        p.obj.position.x += Math.sin(elapsed * 0.42 + p.seed * 1.7) * 0.04 * l;
      }
    }

    group.rotation.y += dt * 0.1 * (1 - eased * 0.9);
    if (spin) {
      group.rotation.y += spin * dt;
      spin *= Math.exp(-2.4 * dt);
      if (Math.abs(spin) < 0.01) spin = 0;
    }
    groundGroup.rotation.y -= dt * 0.02;

    if (dotsMat) {
      dotsMat.uniforms.uTime.value = elapsed;
      dotsMat.uniforms.uProgress.value = eased;
    }

    if (ornamentGroup) {
      ornamentGroup.visible = fade > 0.03;
      ornamentMats.forEach((mat) => {
        mat.opacity = fade;
      });
    }

    const pulse = 1 + Math.sin(elapsed * 1.7) * 0.05;
    starMesh.scale.setScalar(pulse);
    starMesh.rotation.y = -group.rotation.y + elapsed * 0.22;
    starMat.opacity = fade;
    starGlow.material.opacity = (0.5 + Math.sin(elapsed * 1.7) * 0.1) * fade;
    starGlow.scale.setScalar(2.34 + Math.sin(elapsed * 1.4) * 0.14);
    starGlow.visible = fade > 0.01;
    flareMat.opacity = 0.38 * fade * (0.85 + Math.sin(elapsed * 1.3) * 0.15);
    flareA.visible = fade > 0.01;
    flareB.visible = fade > 0.01;
    flareA.rotation.z = elapsed * 0.1;
    flareB.rotation.z = elapsed * 0.1;
  }

  function dispose() {
    if (group) APP.scene.remove(group);
    if (groundGroup) APP.scene.remove(groundGroup);
    disposables.forEach((item) => {
      if (item && item.dispose) item.dispose();
    });
    photoTextures.forEach((tex) => tex.dispose());
    disposables = [];
    ornamentMats = [];
    photoTextures = [];
    photos = [];
    photoMeshes = [];
    dotsMat = null;
    ornamentGroup = null;
    starMesh = null;
    starMat = null;
    starGlow = null;
    flareA = null;
    flareB = null;
    flareMat = null;
    group = null;
    groundGroup = null;
    ready = false;
  }

  function pick(clientX, clientY) {
    if (!ready || !group || !group.visible || !photoMeshes.length) return null;
    const rect = document.getElementById("webgl").getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(pointerNdc, APP.camera);
    group.updateMatrixWorld(true);
    const hits = raycaster.intersectObjects(photoMeshes, false);
    return hits.length ? hits[0].object.userData.source : null;
  }

  function pickNear(clientX, clientY) {
    if (!ready || !group || !group.visible || !photos.length) return null;
    const rect = document.getElementById("webgl").getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    group.updateMatrixWorld(true);
    const radius = Math.min(rect.width, rect.height) * 0.14;
    const limit = radius * radius;
    const pos = new THREE.Vector3();
    let best = null;
    let bestDistance = limit;
    photos.forEach((item) => {
      item.obj.getWorldPosition(pos);
      pos.project(APP.camera);
      if (pos.z > 1) return;
      const sx = rect.left + ((pos.x + 1) / 2) * rect.width;
      const sy = rect.top + ((1 - pos.y) / 2) * rect.height;
      const dx = sx - clientX;
      const dy = sy - clientY;
      const d = dx * dx + dy * dy;
      if (d < bestDistance) {
        bestDistance = d;
        best = item.source;
      }
    });
    return best;
  }

  function pickCenter() {
    if (!ready || !group || !group.visible || !photos.length) return null;
    const rect = document.getElementById("webgl").getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    group.updateMatrixWorld(true);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const pos = new THREE.Vector3();
    let best = null;
    let bestDistance = Infinity;
    photos.forEach((item) => {
      item.obj.getWorldPosition(pos);
      pos.project(APP.camera);
      if (pos.z > 1) return;
      const sx = rect.left + ((pos.x + 1) / 2) * rect.width;
      const sy = rect.top + ((1 - pos.y) / 2) * rect.height;
      const dx = sx - cx;
      const dy = sy - cy;
      const d = dx * dx + dy * dy;
      if (d < bestDistance) {
        bestDistance = d;
        best = item.source;
      }
    });
    return best;
  }

  function setScattered(value) {
    target = value ? 1 : 0;
  }

  function impulseSpin(dir) {
    if (!ready) return;
    spin = Math.max(-5.5, Math.min(5.5, spin + dir * 2.4));
  }

  function toggle() {
    target = target === 1 ? 0 : 1;
    return target === 1;
  }

  function assemble() {
    phase = 1;
    target = 0;
  }

  function setVisible(value) {
    if (!ready) return;
    group.visible = value;
    groundGroup.visible = value;
  }

  return {
    load,
    loadOne,
    thumbFor,
    setPhotoTexture,
    build,
    dispose,
    update,
    setScattered,
    toggle,
    assemble,
    setVisible,
    pick,
    pickNear,
    pickCenter,
    impulseSpin,
    get scattered() { return target === 1; },
    get settled() { return Math.abs(target - phase) < 0.001; },
    get formed() { return phase <= 0.001; },
    get dispersed() { return phase >= 0.999; },
    get ready() { return ready; },
  };
})();
