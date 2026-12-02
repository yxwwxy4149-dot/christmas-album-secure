/* 三维场景基础：渲染器、相机、星光、飘雪 */
const APP = (() => {
  let renderer = null;
  let scene = null;
  let camera = null;
  let starsFar = null;
  let starsNear = null;
  let snow = null;
  let snowSpeed = null;
  let clock = null;

  const pointer = { x: 0, y: 0 };
  const smooth = { x: 0, y: 0 };
  const base = { y: 0.55, z: 12.2 };
  let lookY = 0.3;
  let lookX = 0;

  function radialTexture(innerColor, midColor) {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d");
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, innerColor);
    g.addColorStop(0.3, midColor);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function init() {
    const canvas = document.getElementById("webgl");
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 260);
    layout();

    addLights();
    addStars();
    addSnow();

    clock = new THREE.Clock();
    renderer.setAnimationLoop(tick);

    window.addEventListener("resize", layout);
    window.addEventListener("pointermove", (e) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    });
  }

  function layout() {
    const aspect = window.innerWidth / window.innerHeight;
    camera.aspect = aspect;

    if (aspect < 0.85) {
      base.z = 21.0;
      base.y = 3.0;
      lookY = 1.9;
      lookX = 0;
    } else if (aspect < 1.2) {
      base.z = 20.5;
      base.y = 2.8;
      lookY = 1.9;
      lookX = 0;
    } else {
      base.z = 15.2;
      base.y = 0.7;
      lookY = -0.2;
      lookX = -2.0;
    }

    if (window.innerHeight < 640) base.z += 0.9;
    camera.updateProjectionMatrix();
  }

  function addLights() {
    scene.add(new THREE.AmbientLight(0x7a6a80, 1.45));

    const key = new THREE.DirectionalLight(0xffdcae, 2.9);
    key.position.set(6, 9, 8);
    scene.add(key);

    const rim = new THREE.DirectionalLight(0x8d63ff, 1.9);
    rim.position.set(-8, 3, -7);
    scene.add(rim);

    const front = new THREE.DirectionalLight(0xfff0d6, 1.1);
    front.position.set(-2, 2, 9);
    scene.add(front);

    const under = new THREE.PointLight(0xffb066, 32, 26, 2);
    under.position.set(0, -3.6, 4.2);
    scene.add(under);

    const back = new THREE.PointLight(0x9a6bff, 46, 34, 2);
    back.position.set(0, 3.2, -5.5);
    scene.add(back);
  }

  function addStars() {
    const sprite = radialTexture("rgba(255,255,255,1)", "rgba(255,242,206,.75)");

    const farCount = 2200;
    const farPos = new Float32Array(farCount * 3);
    const farCol = new Float32Array(farCount * 3);
    const palette = [
      [1.0, 0.96, 0.88],
      [0.82, 0.76, 1.0],
      [1.0, 0.89, 0.7],
      [0.88, 0.92, 1.0],
    ];
    for (let i = 0; i < farCount; i++) {
      const r = 20 + Math.random() * 55;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      farPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      farPos[i * 3 + 1] = r * Math.cos(phi) * 0.75;
      farPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      const c = palette[Math.floor(Math.random() * palette.length)];
      const k = 0.5 + Math.random() * 0.5;
      farCol[i * 3] = c[0] * k;
      farCol[i * 3 + 1] = c[1] * k;
      farCol[i * 3 + 2] = c[2] * k;
    }
    const farGeo = new THREE.BufferGeometry();
    farGeo.setAttribute("position", new THREE.BufferAttribute(farPos, 3));
    farGeo.setAttribute("color", new THREE.BufferAttribute(farCol, 3));
    const farMat = new THREE.PointsMaterial({
      size: 0.32,
      map: sprite,
      transparent: true,
      opacity: 0.85,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    starsFar = new THREE.Points(farGeo, farMat);
    scene.add(starsFar);

    const nearCount = 260;
    const nearPos = new Float32Array(nearCount * 3);
    const nearCol = new Float32Array(nearCount * 3);
    for (let i = 0; i < nearCount; i++) {
      const r = 9 + Math.random() * 14;
      const theta = Math.random() * Math.PI * 2;
      nearPos[i * 3] = Math.cos(theta) * r;
      nearPos[i * 3 + 1] = -6 + Math.random() * 17;
      nearPos[i * 3 + 2] = Math.sin(theta) * r * 0.8 - 3;
      const k = 0.55 + Math.random() * 0.45;
      nearCol[i * 3] = k;
      nearCol[i * 3 + 1] = k * 0.95;
      nearCol[i * 3 + 2] = k * 1.0;
    }
    const nearGeo = new THREE.BufferGeometry();
    nearGeo.setAttribute("position", new THREE.BufferAttribute(nearPos, 3));
    nearGeo.setAttribute("color", new THREE.BufferAttribute(nearCol, 3));
    const nearMat = new THREE.PointsMaterial({
      size: 0.5,
      map: sprite,
      transparent: true,
      opacity: 0.7,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    starsNear = new THREE.Points(nearGeo, nearMat);
    scene.add(starsNear);
  }

  function addSnow() {
    const count = 420;
    const pos = new Float32Array(count * 3);
    snowSpeed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = -11 + Math.random() * 22;
      pos[i * 3 + 1] = -7 + Math.random() * 18;
      pos[i * 3 + 2] = -7 + Math.random() * 16;
      snowSpeed[i] = 0.18 + Math.random() * 0.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.11,
      map: radialTexture("rgba(255,255,255,.95)", "rgba(255,250,240,.5)"),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    snow = new THREE.Points(geo, mat);
    scene.add(snow);
  }

  function tick() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    smooth.x += (pointer.x - smooth.x) * Math.min(1, dt * 2.6);
    smooth.y += (pointer.y - smooth.y) * Math.min(1, dt * 2.6);

    camera.position.x = smooth.x * 0.6;
    camera.position.y = base.y - smooth.y * 0.35;
    camera.position.z = base.z;
    camera.lookAt(lookX, lookY, 0);

    starsFar.rotation.y = t * 0.008;
    starsNear.rotation.y = -t * 0.011;
    starsFar.material.opacity = 0.72 + Math.sin(t * 0.7) * 0.1;

    const arr = snow.geometry.attributes.position.array;
    for (let i = 0; i < snowSpeed.length; i++) {
      arr[i * 3 + 1] -= snowSpeed[i] * dt;
      arr[i * 3] += Math.sin(t * 0.4 + i) * 0.002;
      if (arr[i * 3 + 1] < -7) {
        arr[i * 3 + 1] = 11;
        arr[i * 3] = -11 + Math.random() * 22;
      }
    }
    snow.geometry.attributes.position.needsUpdate = true;

    if (typeof TREE !== "undefined" && TREE.ready) TREE.update(dt, t);

    renderer.render(scene, camera);
  }

  return {
    init,
    radialTexture,
    get scene() { return scene; },
    get camera() { return camera; },
  };
})();
