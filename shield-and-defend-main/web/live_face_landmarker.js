(function () {
  const NOSE_LANDMARKS = [6, 197, 195, 5, 4, 1, 19, 94, 2, 168, 98, 327];

  const state = {
    stageEl: null,
    videoEl: null,
    dimEl: null,
    glCanvasEl: null,
    offscreenCanvas: null,
    offscreenCtx: null,
    resizeObserver: null,
    stream: null,
    landmarker: null,
    visionModule: null,
    threeModule: null,
    renderer: null,
    scene: null,
    camera: null,
    pointsMesh: null,
    geometry: null,
    material: null,
    posArray: null,
    intensityArray: null,
    sizeArray: null,
    samples: null,
    activePointCount: 5200,
    lowFpsStreak: 0,
    highFpsStreak: 0,
    warmupWindows: 0,
    smoothedLandmarks: null,
    depthNormalized: null,
    rafId: 0,
    running: false,
    starting: false,
    mirrored: true,
    showOriginalVideo: false,
    selectedDeviceId: '',
    cameras: [],
    config: null,
    onStatus: null,
    onError: null,
    lastVideoTime: -1,
    lastQualityTime: 0,
    lastMetrics: null,
    fpsFrames: 0,
    fpsWindowStart: 0,
    currentFps: 0,
    activeModelUrl: '',
  };

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function emitError(type, message) {
    if (typeof state.onError === 'function') {
      state.onError(JSON.stringify({ type, message }));
    }
  }

  function emitStatus(payload) {
    if (typeof state.onStatus === 'function') {
      state.onStatus(JSON.stringify(payload));
    }
  }

  function applyVideoTransform() {
    if (!state.videoEl) return;
    state.videoEl.style.transform = state.mirrored ? 'scaleX(-1)' : 'none';
  }

  function applyVideoDim() {
    if (!state.dimEl || !state.config) return;
    const dimOpacity = state.config.videoDimOpacity ?? 0.8;
    state.dimEl.style.backgroundColor = 'rgba(4, 9, 18, ' + dimOpacity + ')';
    state.dimEl.style.opacity = state.showOriginalVideo ? '0' : '1';
  }

  function syncRendererSize() {
    if (!state.stageEl || !state.renderer || !state.camera) return;
    const rect = state.stageEl.getBoundingClientRect();
    const cw = Math.max(1, rect.width);
    const ch = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.renderer.setPixelRatio(dpr);
    state.renderer.setSize(cw, ch, false);
    state.camera.left = 0;
    state.camera.right = cw;
    state.camera.top = 0;
    state.camera.bottom = ch;
    state.camera.updateProjectionMatrix();
  }

  function clearPointCloud() {
    if (state.geometry) {
      state.geometry.setDrawRange(0, 0);
    }
    if (state.renderer && state.scene && state.camera) {
      state.renderer.render(state.scene, state.camera);
    }
  }

  function stopStreamOnly() {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    state.running = false;
    state.lastVideoTime = -1;
    state.currentFps = 0;
    state.fpsFrames = 0;
    state.fpsWindowStart = 0;
    state.lowFpsStreak = 0;
    state.highFpsStreak = 0;
    state.warmupWindows = 0;
    state.smoothedLandmarks = null;
    if (state.stream) {
      for (const track of state.stream.getTracks()) {
        try {
          track.stop();
        } catch (_) {}
      }
      state.stream = null;
    }
    if (state.videoEl) {
      try {
        state.videoEl.pause();
      } catch (_) {}
      state.videoEl.srcObject = null;
    }
    clearPointCloud();
  }

  function buildTrianglesFromEdges(tessellation) {
    const adj = new Map();
    const addEdge = (u, v) => {
      if (u === v) return;
      const lo = u < v ? u : v;
      const hi = u < v ? v : u;
      if (!adj.has(lo)) adj.set(lo, new Set());
      adj.get(lo).add(hi);
    };

    for (let i = 0; i < tessellation.length; i++) {
      const c = tessellation[i];
      addEdge(c.start, c.end);
    }

    const triangles = [];
    for (const [a, neighborsA] of adj.entries()) {
      const arrA = Array.from(neighborsA);
      for (let i = 0; i < arrA.length; i++) {
        const b = arrA[i];
        const neighborsB = adj.get(b);
        for (let j = i + 1; j < arrA.length; j++) {
          const c = arrA[j];
          const lo = b < c ? b : c;
          const hi = b < c ? c : b;
          const setLo = lo === b ? neighborsB : adj.get(lo);
          if (setLo && setLo.has(hi)) {
            triangles.push([a, lo, hi]);
          }
        }
      }
    }
    return triangles;
  }

  function buildFeatureSet(FaceLandmarkerCtor) {
    const feat = new Set(NOSE_LANDMARKS);
    const groups = [
      FaceLandmarkerCtor.FACE_LANDMARKS_LEFT_EYE,
      FaceLandmarkerCtor.FACE_LANDMARKS_RIGHT_EYE,
      FaceLandmarkerCtor.FACE_LANDMARKS_LEFT_EYEBROW,
      FaceLandmarkerCtor.FACE_LANDMARKS_RIGHT_EYEBROW,
      FaceLandmarkerCtor.FACE_LANDMARKS_LIPS,
    ];
    for (const group of groups) {
      if (!group) continue;
      for (let i = 0; i < group.length; i++) {
        feat.add(group[i].start);
        feat.add(group[i].end);
      }
    }
    return feat;
  }

  function buildStaticPointSamples(FaceLandmarkerCtor, cfg) {
    if (state.samples) return state.samples;

    const tessellation =
      FaceLandmarkerCtor.FACE_LANDMARKS_TESSELATION ||
      FaceLandmarkerCtor.FACE_LANDMARKS_TESSELLATION ||
      [];
    const triangles = buildTrianglesFromEdges(tessellation);
    const featureSet = buildFeatureSet(FaceLandmarkerCtor);
    const maxPoints = cfg.maxPointCount || 5200;
    const boost = cfg.pointFeatureBrightnessBoost || 1.65;
    const rand = mulberry32(0x3fe0a8);

    const anchors = [];
    const interior = [];

    // 1. Canonical 468 landmark anchor points (feature landmarks prioritized first)
    for (let idx = 0; idx < 468; idx++) {
      const isFeat = featureSet.has(idx);
      const item = {
        i0: idx,
        i1: idx,
        i2: idx,
        w0: 1,
        w1: 0,
        w2: 0,
        boost: isFeat ? boost : 1.05,
        sizeScale: isFeat ? 1.15 : 0.95,
        alphaJitter: isFeat ? 1.0 : 0.88,
      };
      if (isFeat) {
        anchors.unshift(item);
      } else {
        anchors.push(item);
      }
    }

    // 2. Stratified barycentric sampling inside mesh triangles (computed ONCE)
    const remaining = Math.max(0, maxPoints - anchors.length);
    if (triangles.length > 0 && remaining > 0) {
      const perTri = Math.max(1, Math.ceil(remaining / triangles.length));
      for (let t = 0; t < triangles.length; t++) {
        const tri = triangles[t];
        const i0 = tri[0];
        const i1 = tri[1];
        const i2 = tri[2];
        const featHits =
          (featureSet.has(i0) ? 1 : 0) +
          (featureSet.has(i1) ? 1 : 0) +
          (featureSet.has(i2) ? 1 : 0);
        const triBoost =
          featHits >= 2
            ? boost * 0.96
            : featHits === 1
            ? 1.0 + (boost - 1.0) * 0.42
            : 1.0;

        for (let k = 0; k < perTri; k++) {
          const r1 = rand();
          const r2 = rand();
          const sr1 = Math.sqrt(r1);
          const w0 = 1 - sr1;
          const w1 = sr1 * (1 - r2);
          const w2 = sr1 * r2;
          interior.push({
            i0,
            i1,
            i2,
            w0,
            w1,
            w2,
            boost: triBoost,
            sizeScale: 0.78 + rand() * 0.42,
            alphaJitter: 0.72 + rand() * 0.28,
          });
        }
      }

      // Deterministic shuffle of interior points so adaptive drawRange reduces density uniformly
      for (let i = interior.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const tmp = interior[i];
        interior[i] = interior[j];
        interior[j] = tmp;
      }
    }

    const combined = anchors.concat(interior).slice(0, maxPoints);
    state.samples = combined;
    state.activePointCount = combined.length;
    return combined;
  }

  async function ensureThreePointCloud(cfg) {
    if (state.renderer && state.pointsMesh) {
      return;
    }
    try {
      if (!state.threeModule) {
        state.threeModule = await import(cfg.threeJsEsmUrl);
      }
      const THREE = state.threeModule;
      const canvas = state.glCanvasEl;
      if (!canvas) {
        throw new Error('Missing WebGL canvas');
      }

      const renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: false,
        powerPreference: 'high-performance',
        premultipliedAlpha: false,
      });
      renderer.setClearColor(0x000000, 0);

      const rect = state.stageEl
        ? state.stageEl.getBoundingClientRect()
        : { width: 640, height: 480 };
      const cw = Math.max(1, rect.width);
      const ch = Math.max(1, rect.height);

      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(0, cw, 0, ch, -1000, 1000);
      camera.position.z = 500;

      const maxCount = cfg.maxPointCount || 5200;
      const posArray = new Float32Array(maxCount * 3);
      const intensityArray = new Float32Array(maxCount);
      const sizeArray = new Float32Array(maxCount);

      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
      geometry.setAttribute(
        'aIntensity',
        new THREE.BufferAttribute(intensityArray, 1)
      );
      geometry.setAttribute(
        'aPointSize',
        new THREE.BufferAttribute(sizeArray, 1)
      );
      geometry.setDrawRange(0, 0);

      const color = new THREE.Color(cfg.pointColorHex || '#3FE0A8');
      const material = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: color },
          uBaseOpacity: { value: cfg.pointBaseOpacity ?? 0.62 },
        },
        vertexShader: [
          'attribute float aIntensity;',
          'attribute float aPointSize;',
          'varying float vIntensity;',
          'void main() {',
          '  vIntensity = aIntensity;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '  gl_PointSize = aPointSize;',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uColor;',
          'uniform float uBaseOpacity;',
          'varying float vIntensity;',
          'void main() {',
          '  vec2 d = gl_PointCoord - vec2(0.5);',
          '  float dist = length(d) * 2.0;',
          '  if (dist > 1.0) discard;',
          '  float falloff = pow(1.0 - dist, 1.75);',
          '  float alpha = clamp(falloff * uBaseOpacity * vIntensity, 0.0, 1.0);',
          '  gl_FragColor = vec4(uColor, alpha);',
          '}',
        ].join('\n'),
      });

      const pointsMesh = new THREE.Points(geometry, material);
      pointsMesh.frustumCulled = false;
      scene.add(pointsMesh);

      state.renderer = renderer;
      state.scene = scene;
      state.camera = camera;
      state.pointsMesh = pointsMesh;
      state.geometry = geometry;
      state.material = material;
      state.posArray = posArray;
      state.intensityArray = intensityArray;
      state.sizeArray = sizeArray;

      syncRendererSize();
    } catch (err) {
      throw {
        type: 'model_error',
        message:
          'Không thể khởi tạo Three.js WebGL để vẽ đám mây điểm 3D. ' +
          'Vui lòng kiểm tra kết nối mạng và WebGL của trình duyệt. (' +
          (err && err.message ? err.message : String(err)) +
          ')',
      };
    }
  }

  async function ensureLandmarker(config) {
    if (state.landmarker && state.activeModelUrl === config.faceLandmarkerModelUrl) {
      return state.landmarker;
    }
    try {
      if (!state.visionModule) {
        state.visionModule = await import(config.tasksVisionEsmUrl);
      }
      const { FaceLandmarker, FilesetResolver } = state.visionModule;
      const fileset = await FilesetResolver.forVisionTasks(config.wasmRootUrl);
      let landmarker;
      try {
        landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: config.faceLandmarkerModelUrl,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: config.maxDetectedFaces || 2,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
      } catch (_) {
        landmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: config.faceLandmarkerModelUrl,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numFaces: config.maxDetectedFaces || 2,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        });
      }
      state.landmarker = landmarker;
      state.activeModelUrl = config.faceLandmarkerModelUrl;
      buildStaticPointSamples(FaceLandmarker, config);
      return landmarker;
    } catch (err) {
      throw {
        type: 'model_error',
        message:
          'Không thể tải hoặc khởi tạo mô hình MediaPipe Face Landmarker. ' +
          'Vui lòng kiểm tra kết nối mạng và WebGL của trình duyệt. (' +
          (err && err.message ? err.message : String(err)) +
          ')',
      };
    }
  }

  async function refreshCameras() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return [];
    }
    const all = await navigator.mediaDevices.enumerateDevices();
    const videos = all.filter((d) => d.kind === 'videoinput');
    state.cameras = videos.map((d, idx) => ({
      deviceId: d.deviceId || '',
      label: d.label || 'Camera ' + (idx + 1),
    }));
    return state.cameras;
  }

  async function openStream(deviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw {
        type: 'no_camera',
        message:
          'Trình duyệt không hỗ trợ truy cập camera (cần chạy trên HTTPS hoặc localhost).',
      };
    }

    const videoConstraints = {
      width: { ideal: 1280 },
      height: { ideal: 720 },
    };
    if (deviceId) {
      videoConstraints.deviceId = { exact: deviceId };
    } else {
      videoConstraints.facingMode = 'user';
    }

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });
    } catch (err) {
      const name = err && err.name ? err.name : '';
      if (
        name === 'NotAllowedError' ||
        name === 'PermissionDeniedError' ||
        name === 'SecurityError'
      ) {
        throw {
          type: 'permission_denied',
          message:
            'Quyền truy cập camera bị từ chối. Vui lòng cho phép Camera trên thanh địa chỉ trình duyệt rồi thử lại.',
        };
      }
      if (
        name === 'NotFoundError' ||
        name === 'DevicesNotFoundError' ||
        name === 'OverconstrainedError'
      ) {
        throw {
          type: 'no_camera',
          message: 'Không tìm thấy camera phù hợp trên thiết bị.',
        };
      }
      throw {
        type: 'camera_error',
        message:
          'Không thể khởi động camera: ' +
          (err && err.message ? err.message : String(err)),
      };
    }

    const tracks = stream.getVideoTracks();
    const activeTrack = tracks.length > 0 ? tracks[0] : null;
    const settings =
      activeTrack && activeTrack.getSettings ? activeTrack.getSettings() : {};
    if (settings.deviceId) {
      state.selectedDeviceId = settings.deviceId;
    } else if (deviceId) {
      state.selectedDeviceId = deviceId;
    }
    if (settings.facingMode === 'environment') {
      state.mirrored = false;
    } else if (!deviceId) {
      state.mirrored = true;
    }
    applyVideoTransform();

    await refreshCameras();
    if (!state.selectedDeviceId && state.cameras.length > 0) {
      state.selectedDeviceId = state.cameras[0].deviceId;
    }

    state.stream = stream;
    if (state.videoEl) {
      state.videoEl.srcObject = stream;
      await state.videoEl.play();
    }
  }

  function smoothLandmarks(rawLandmarks) {
    const cfg = state.config || {};
    const minAlpha = cfg.smoothingMinAlpha ?? 0.36;
    const maxAlpha = cfg.smoothingMaxAlpha ?? 0.86;

    if (
      !state.smoothedLandmarks ||
      state.smoothedLandmarks.length !== rawLandmarks.length
    ) {
      state.smoothedLandmarks = rawLandmarks.map((lm) => ({
        x: lm.x,
        y: lm.y,
        z: lm.z || 0,
      }));
      return state.smoothedLandmarks;
    }

    for (let i = 0; i < rawLandmarks.length; i++) {
      const raw = rawLandmarks[i];
      const prev = state.smoothedLandmarks[i];
      const dx = raw.x - prev.x;
      const dy = raw.y - prev.y;
      const speed = Math.hypot(dx, dy);
      const t = Math.min(1, speed / 0.024);
      const alpha = minAlpha + (maxAlpha - minAlpha) * t;
      prev.x += alpha * dx;
      prev.y += alpha * dy;
      prev.z += alpha * ((raw.z || 0) - prev.z);
    }
    return state.smoothedLandmarks;
  }

  function evaluateQuality(landmarks, rawBounds, visibleBox, cw, ch) {
    const cfg = state.config;
    const video = state.videoEl;
    if (!video || !cfg) {
      return null;
    }

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw <= 0 || vh <= 0) {
      return null;
    }

    if (!state.offscreenCanvas) {
      state.offscreenCanvas = document.createElement('canvas');
      state.offscreenCanvas.width = 128;
      state.offscreenCanvas.height = 128;
      state.offscreenCtx = state.offscreenCanvas.getContext('2d', {
        willReadFrequently: true,
      });
    }

    let brightness = state.lastMetrics ? state.lastMetrics.brightness : 0;
    let sharpness = state.lastMetrics ? state.lastMetrics.sharpness : 0;
    const now = performance.now();

    if (
      state.offscreenCtx &&
      now - state.lastQualityTime >= (cfg.qualitySampleIntervalMs || 150)
    ) {
      state.lastQualityTime = now;
      const sx = Math.max(0, Math.floor(rawBounds.minX * vw));
      const sy = Math.max(0, Math.floor(rawBounds.minY * vh));
      const sw = Math.max(
        16,
        Math.min(vw - sx, Math.ceil((rawBounds.maxX - rawBounds.minX) * vw))
      );
      const sh = Math.max(
        16,
        Math.min(vh - sy, Math.ceil((rawBounds.maxY - rawBounds.minY) * vh))
      );

      state.offscreenCtx.drawImage(video, sx, sy, sw, sh, 0, 0, 128, 128);
      const data = state.offscreenCtx.getImageData(0, 0, 128, 128).data;
      const n = 128 * 128;
      const lumas = new Float32Array(n);
      let sumLuma = 0;
      for (let i = 0, p = 0; i < n; i++, p += 4) {
        const y = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        lumas[i] = y;
        sumLuma += y;
      }
      brightness = sumLuma / n;

      let lapSum = 0;
      let lapSqSum = 0;
      let count = 0;
      for (let y = 1; y < 127; y++) {
        const row = y * 128;
        for (let x = 1; x < 127; x++) {
          const idx = row + x;
          const lap =
            4 * lumas[idx] -
            lumas[idx - 1] -
            lumas[idx + 1] -
            lumas[idx - 128] -
            lumas[idx + 128];
          lapSum += lap;
          lapSqSum += lap * lap;
          count++;
        }
      }
      const meanLap = lapSum / count;
      sharpness = Math.max(0, lapSqSum / count - meanLap * meanLap);
    }

    const brightnessOk =
      brightness >= cfg.minBrightness && brightness <= cfg.maxBrightness;
    let brightnessHint = 'Đạt';
    if (brightness < cfg.minBrightness) {
      brightnessHint = 'Quá tối';
    } else if (brightness > cfg.maxBrightness) {
      brightnessHint = 'Quá sáng';
    }

    const sharpnessOk = sharpness >= cfg.minSharpness;
    const sharpnessHint = sharpnessOk ? 'Đạt' : 'Cần giữ yên / nét hơn';

    const widthRatio = (visibleBox.maxX - visibleBox.minX) / Math.max(1, cw);
    const centerNormX = (visibleBox.minX + visibleBox.maxX) / 2 / Math.max(1, cw);
    const centerNormY = (visibleBox.minY + visibleBox.maxY) / 2 / Math.max(1, ch);
    const visMinX = visibleBox.minX / Math.max(1, cw);
    const visMaxX = visibleBox.maxX / Math.max(1, cw);
    const visMinY = visibleBox.minY / Math.max(1, ch);
    const visMaxY = visibleBox.maxY / Math.max(1, ch);

    const notClipped =
      visMinX >= cfg.edgeMargin &&
      visMaxX <= 1 - cfg.edgeMargin &&
      visMinY >= cfg.edgeMargin &&
      visMaxY <= 1 - cfg.edgeMargin;

    const centered =
      Math.abs(centerNormX - 0.5) <= cfg.maxCenterOffsetX &&
      Math.abs(centerNormY - 0.5) <= cfg.maxCenterOffsetY;

    const distanceOk =
      widthRatio >= cfg.minFaceWidthRatio && widthRatio <= cfg.maxFaceWidthRatio;

    let poseOk = true;
    let poseHint = '';
    if (landmarks.length > 454) {
      const leftEye = landmarks[33];
      const rightEye = landmarks[263];
      const nose = landmarks[1];
      const forehead = landmarks[10];
      const chin = landmarks[152];
      const leftCheek = landmarks[234];
      const rightCheek = landmarks[454];

      const dxEye = (rightEye.x - leftEye.x) * vw;
      const dyEye = (rightEye.y - leftEye.y) * vh;
      const rollDeg = Math.abs((Math.atan2(dyEye, dxEye) * 180) / Math.PI);

      const dLeft = Math.hypot(
        (nose.x - leftCheek.x) * vw,
        (nose.y - leftCheek.y) * vh
      );
      const dRight = Math.hypot(
        (rightCheek.x - nose.x) * vw,
        (rightCheek.y - nose.y) * vh
      );
      const yawProxy = Math.abs(dLeft - dRight) / Math.max(1, dLeft + dRight);

      const eyeMidY = (leftEye.y + rightEye.y) / 2;
      const faceH = Math.max(0.01, chin.y - forehead.y);
      const noseRatio = (nose.y - eyeMidY) / faceH;
      const pitchProxy = Math.abs(noseRatio - 0.32);

      if (
        rollDeg > cfg.maxRollDegrees ||
        yawProxy > cfg.maxYawProxy ||
        pitchProxy > cfg.maxPitchProxy
      ) {
        poseOk = false;
        poseHint = 'Giữ mặt thẳng';
      }
    }

    let positionOk = true;
    let positionHint = 'Đạt';
    if (!notClipped) {
      positionOk = false;
      positionHint = 'Mặt bị cắt mép khung';
    } else if (widthRatio < cfg.minFaceWidthRatio) {
      positionOk = false;
      positionHint = 'Quá xa camera';
    } else if (widthRatio > cfg.maxFaceWidthRatio) {
      positionOk = false;
      positionHint = 'Quá gần camera';
    } else if (!centered) {
      positionOk = false;
      positionHint = 'Đưa mặt vào giữa khung';
    } else if (!poseOk) {
      positionOk = false;
      positionHint = poseHint;
    }

    const metrics = {
      brightness: Number(brightness.toFixed(1)),
      brightnessOk,
      brightnessHint,
      sharpness: Number(sharpness.toFixed(1)),
      sharpnessOk,
      sharpnessHint,
      positionOk,
      positionHint,
      distanceOk,
    };
    state.lastMetrics = metrics;
    return metrics;
  }

  function updateAdaptiveDensity() {
    const cfg = state.config || {};
    const targetFps = cfg.adaptiveTargetFps ?? 26.0;
    const minPts = cfg.minPointCount ?? 1800;
    const maxPts = state.samples ? state.samples.length : cfg.maxPointCount ?? 5200;

    state.warmupWindows++;
    if (state.warmupWindows < 3) return;

    if (state.currentFps > 0 && state.currentFps < targetFps) {
      state.lowFpsStreak++;
      state.highFpsStreak = 0;
      if (state.lowFpsStreak >= 2 && state.activePointCount > minPts) {
        state.activePointCount = Math.max(
          minPts,
          Math.round(state.activePointCount * 0.72)
        );
        state.lowFpsStreak = 0;
      }
    } else if (state.currentFps >= targetFps + 5) {
      state.highFpsStreak++;
      state.lowFpsStreak = 0;
      if (state.highFpsStreak >= 4 && state.activePointCount < maxPts) {
        state.activePointCount = Math.min(
          maxPts,
          Math.round(state.activePointCount * 1.18)
        );
        state.highFpsStreak = 0;
      }
    } else {
      state.lowFpsStreak = 0;
      state.highFpsStreak = 0;
    }
  }

  function renderPointCloud(landmarks, vw, vh, cw, ch) {
    if (!state.renderer || !state.geometry || !state.samples || !landmarks.length) {
      clearPointCloud();
      return;
    }

    const cfg = state.config || {};
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pointSizePx = cfg.pointSizePx ?? 1.75;
    const minDepth = cfg.pointMinDepthBrightness ?? 0.28;

    const scale = Math.max(cw / vw, ch / vh);
    const rw = vw * scale;
    const rh = vh * scale;
    const ox = (cw - rw) / 2;
    const oy = (ch - rh) / 2;

    // Normalize landmark Z relative to face Z span (negative Z is closer in MediaPipe)
    const countLm = Math.min(468, landmarks.length);
    if (!state.depthNormalized || state.depthNormalized.length !== countLm) {
      state.depthNormalized = new Float32Array(countLm);
    }
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < countLm; i++) {
      const z = landmarks[i].z || 0;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const zSpan = Math.max(0.02, maxZ - minZ);
    for (let i = 0; i < countLm; i++) {
      state.depthNormalized[i] = Math.max(
        0,
        Math.min(1, (maxZ - (landmarks[i].z || 0)) / zSpan)
      );
    }

    const samples = state.samples;
    const drawCount = Math.min(state.activePointCount, samples.length);
    const posArr = state.posArray;
    const intArr = state.intensityArray;
    const sizeArr = state.sizeArray;
    const dNormArr = state.depthNormalized;
    const mirrored = state.mirrored;

    for (let i = 0; i < drawCount; i++) {
      const s = samples[i];
      const l0 = landmarks[s.i0];
      const l1 = landmarks[s.i1];
      const l2 = landmarks[s.i2];

      const lx = s.w0 * l0.x + s.w1 * l1.x + s.w2 * l2.x;
      const ly = s.w0 * l0.y + s.w1 * l1.y + s.w2 * l2.y;
      const dNorm =
        s.w0 * dNormArr[s.i0] +
        s.w1 * dNormArr[s.i1] +
        s.w2 * dNormArr[s.i2];

      const px = ox + (mirrored ? 1 - lx : lx) * rw;
      const py = oy + ly * rh;

      const p3 = i * 3;
      posArr[p3] = px;
      posArr[p3 + 1] = py;
      posArr[p3 + 2] = dNorm * 60;

      const depthGain = minDepth + (1 - minDepth) * Math.pow(dNorm, 1.15);
      intArr[i] = depthGain * s.boost * s.alphaJitter;
      sizeArr[i] = Math.max(
        1.1 * dpr,
        Math.min(2.6 * dpr, pointSizePx * dpr * s.sizeScale * (0.85 + 0.25 * dNorm))
      );
    }

    state.geometry.attributes.position.needsUpdate = true;
    state.geometry.attributes.aIntensity.needsUpdate = true;
    state.geometry.attributes.aPointSize.needsUpdate = true;
    state.geometry.setDrawRange(0, drawCount);
    state.renderer.render(state.scene, state.camera);
  }

  function renderLoop() {
    if (!state.running) return;
    const video = state.videoEl;
    const stage = state.stageEl;
    const landmarker = state.landmarker;

    if (!video || !stage || !landmarker) {
      state.rafId = requestAnimationFrame(renderLoop);
      return;
    }

    syncRendererSize();
    const rect = stage.getBoundingClientRect();
    const cw = rect.width;
    const ch = rect.height;

    if (
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      video.videoHeight > 0 &&
      cw > 0 &&
      ch > 0
    ) {
      const now = performance.now();
      if (video.currentTime !== state.lastVideoTime) {
        state.lastVideoTime = video.currentTime;

        if (state.fpsWindowStart === 0) {
          state.fpsWindowStart = now;
        }
        state.fpsFrames++;
        const elapsed = now - state.fpsWindowStart;
        if (elapsed >= 500) {
          state.currentFps = Number(((state.fpsFrames * 1000) / elapsed).toFixed(1));
          state.fpsFrames = 0;
          state.fpsWindowStart = now;
          updateAdaptiveDensity();
        }

        const result = landmarker.detectForVideo(video, now);
        const faces = (result && result.faceLandmarks) || [];
        const faceCount = faces.length;

        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const scale = Math.max(cw / vw, ch / vh);
        const rw = vw * scale;
        const rh = vh * scale;
        const ox = (cw - rw) / 2;
        const oy = (ch - rh) / 2;

        let quality = null;

        if (faceCount > 0) {
          const primaryRaw = faces[0];
          const primarySmoothed = smoothLandmarks(primaryRaw);

          let minPx = Infinity;
          let maxPx = -Infinity;
          let minPy = Infinity;
          let maxPy = -Infinity;
          let rawMinX = 1;
          let rawMaxX = 0;
          let rawMinY = 1;
          let rawMaxY = 0;

          for (let i = 0; i < primarySmoothed.length; i++) {
            const lm = primarySmoothed[i];
            const px = ox + (state.mirrored ? 1 - lm.x : lm.x) * rw;
            const py = oy + lm.y * rh;
            if (px < minPx) minPx = px;
            if (px > maxPx) maxPx = px;
            if (py < minPy) minPy = py;
            if (py > maxPy) maxPy = py;
            if (lm.x < rawMinX) rawMinX = lm.x;
            if (lm.x > rawMaxX) rawMaxX = lm.x;
            if (lm.y < rawMinY) rawMinY = lm.y;
            if (lm.y > rawMaxY) rawMaxY = lm.y;
          }

          if (faceCount === 1) {
            quality = evaluateQuality(
              primarySmoothed,
              { minX: rawMinX, maxX: rawMaxX, minY: rawMinY, maxY: rawMaxY },
              { minX: minPx, maxX: maxPx, minY: minPy, maxY: maxPy },
              cw,
              ch
            );
          }

          renderPointCloud(primarySmoothed, vw, vh, cw, ch);
        } else {
          state.smoothedLandmarks = null;
          clearPointCloud();
        }

        const faceCountOk = faceCount === (state.config.requiredFaceCount || 1);
        const allPassed = Boolean(
          faceCountOk &&
            quality &&
            quality.brightnessOk &&
            quality.sharpnessOk &&
            quality.positionOk
        );

        emitStatus({
          running: true,
          fps: state.currentFps,
          activePointCount: state.activePointCount,
          faceCount,
          faceCountOk,
          faceCountHint:
            faceCount === 0
              ? 'Không thấy khuôn mặt'
              : faceCount === 1
              ? 'Đúng 1 khuôn mặt'
              : 'Phát hiện ' + faceCount + ' khuôn mặt',
          brightness: quality ? quality.brightness : 0,
          brightnessOk: quality ? quality.brightnessOk : false,
          brightnessHint: quality ? quality.brightnessHint : 'Chờ khuôn mặt',
          sharpness: quality ? quality.sharpness : 0,
          sharpnessOk: quality ? quality.sharpnessOk : false,
          sharpnessHint: quality ? quality.sharpnessHint : 'Chờ khuôn mặt',
          positionOk: quality ? quality.positionOk : false,
          positionHint: quality ? quality.positionHint : 'Chờ khuôn mặt',
          allPassed,
          mirrored: state.mirrored,
          showOriginalVideo: state.showOriginalVideo,
          cameras: state.cameras,
          selectedDeviceId: state.selectedDeviceId,
        });
      }
    }

    state.rafId = requestAnimationFrame(renderLoop);
  }

  window.DefendLiveFace = {
    attachStage(stageEl, configJson, onStatus, onError) {
      state.stageEl = stageEl;
      state.config = JSON.parse(configJson);
      state.onStatus = onStatus;
      state.onError = onError;
      state.activePointCount = state.config.maxPointCount || 5200;

      stageEl.innerHTML = '';
      stageEl.style.position = 'relative';
      stageEl.style.width = '100%';
      stageEl.style.height = '100%';
      stageEl.style.overflow = 'hidden';
      stageEl.style.backgroundColor = '#050A14';

      const video = document.createElement('video');
      video.playsInline = true;
      video.muted = true;
      video.autoplay = true;
      video.style.width = '100%';
      video.style.height = '100%';
      video.style.objectFit = 'cover';
      video.style.display = 'block';
      state.videoEl = video;
      applyVideoTransform();

      const dim = document.createElement('div');
      dim.style.position = 'absolute';
      dim.style.inset = '0';
      dim.style.pointerEvents = 'none';
      dim.style.transition = 'opacity 180ms ease';
      state.dimEl = dim;
      applyVideoDim();

      const glCanvas = document.createElement('canvas');
      glCanvas.style.position = 'absolute';
      glCanvas.style.inset = '0';
      glCanvas.style.width = '100%';
      glCanvas.style.height = '100%';
      glCanvas.style.pointerEvents = 'none';
      state.glCanvasEl = glCanvas;

      stageEl.appendChild(video);
      stageEl.appendChild(dim);
      stageEl.appendChild(glCanvas);

      if (state.resizeObserver) {
        state.resizeObserver.disconnect();
      }
      if (typeof ResizeObserver !== 'undefined') {
        state.resizeObserver = new ResizeObserver(() => syncRendererSize());
        state.resizeObserver.observe(stageEl);
      }
    },

    async start(deviceId) {
      if (state.starting) return false;
      state.starting = true;
      try {
        stopStreamOnly();
        await ensureThreePointCloud(state.config);
        await ensureLandmarker(state.config);
        await openStream(deviceId || state.selectedDeviceId || '');
        state.running = true;
        state.fpsWindowStart = 0;
        state.fpsFrames = 0;
        state.warmupWindows = 0;
        state.rafId = requestAnimationFrame(renderLoop);
        return true;
      } catch (err) {
        stopStreamOnly();
        const type = err && err.type ? err.type : 'camera_error';
        const message =
          err && err.message
            ? err.message
            : 'Không thể khởi động xác thực trực tiếp.';
        emitError(type, message);
        return false;
      } finally {
        state.starting = false;
      }
    },

    async switchCamera(deviceId) {
      if (!deviceId) return false;
      state.selectedDeviceId = deviceId;
      return this.start(deviceId);
    },

    setMirrored(mirrored) {
      state.mirrored = Boolean(mirrored);
      applyVideoTransform();
    },

    setShowOriginalVideo(showOriginal) {
      state.showOriginalVideo = Boolean(showOriginal);
      applyVideoDim();
    },

    captureSnapshot() {
      const video = state.videoEl;
      if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) {
        return '';
      }
      const cap = document.createElement('canvas');
      cap.width = video.videoWidth;
      cap.height = video.videoHeight;
      const ctx = cap.getContext('2d');
      if (!ctx) return '';
      if (state.mirrored) {
        ctx.translate(cap.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, cap.width, cap.height);
      return cap.toDataURL('image/png');
    },

    stop() {
      stopStreamOnly();
      emitStatus({
        running: false,
        fps: 0,
        activePointCount: state.activePointCount,
        faceCount: 0,
        faceCountOk: false,
        faceCountHint: 'Camera đã tắt',
        brightness: 0,
        brightnessOk: false,
        brightnessHint: 'Camera đã tắt',
        sharpness: 0,
        sharpnessOk: false,
        sharpnessHint: 'Camera đã tắt',
        positionOk: false,
        positionHint: 'Camera đã tắt',
        allPassed: false,
        mirrored: state.mirrored,
        showOriginalVideo: state.showOriginalVideo,
        cameras: state.cameras,
        selectedDeviceId: state.selectedDeviceId,
      });
    },

    disposeStage() {
      stopStreamOnly();
      if (state.resizeObserver) {
        state.resizeObserver.disconnect();
        state.resizeObserver = null;
      }
      if (state.geometry) {
        state.geometry.dispose();
        state.geometry = null;
      }
      if (state.material) {
        state.material.dispose();
        state.material = null;
      }
      if (state.renderer) {
        state.renderer.dispose();
        state.renderer = null;
      }
      state.stageEl = null;
      state.videoEl = null;
      state.dimEl = null;
      state.glCanvasEl = null;
      state.onStatus = null;
      state.onError = null;
    },
  };
})();
