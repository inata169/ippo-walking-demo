import { pads, shoePosition, marker } from './shoe.js?v=0.6.4';
import * as THREE from 'three';
import { OrbitControls } from '../../assets/OrbitControls.js';
import { samplePose, groundAt, caneElbowBetween, timingFor } from './gait.js?v=0.6.4';
const V = (x, y, z) => new THREE.Vector3(x, y, z),
  up = V(0, 1, 0);
const material = (color, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
export function buildAvatar(scene) {
  const navy = material('#203653'),
    blue = material('#187e9e'),
    light = material('#b7d4e6'),
    skin = material('#ffbf92'),
    hair = material('#482f30'),
    orange = material('#f77324'),
    white = material('#fafafa'),
    rubber = material('#243346'),
    metal = material('#42637a', 0.35);
  const meshes = [];
  function mesh(geometry, mat, parent = scene) {
    const m = new THREE.Mesh(geometry, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    meshes.push(m);
    return m;
  }
  const ball = new THREE.SphereGeometry(1, 24, 16);
  function oval(parent, mat, x, y, z, w, h, d) {
    const m = mesh(ball, mat, parent);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    return m;
  }
  // Rings run from bottom to top. Limb profiles use fractions of segment length.
  function form(parent, mat, rings, depth = 1) {
    const points = rings.map(([y, r]) => new THREE.Vector2(r, y));
    const m = mesh(new THREE.LatheGeometry(points, 28), mat, parent);
    m.scale.z = depth;
    return m;
  }
  function group(parent = scene) {
    const g = new THREE.Group();
    parent.add(g);
    return g;
  }
  function orient(m, a, b) {
    const d = b.clone().sub(a);
    m.position.copy(a);
    m.scale.y = d.length();
    m.quaternion.setFromUnitVectors(up, d.normalize());
  }
  const pelvis = group(),
    body = group(),
    head = group();
  oval(pelvis, navy, 0, 0, -0.01, 0.18, 0.13, 0.132);
  form(
    body,
    blue,
    [
      [0.026, 0],
      [0.026, 0.173],
      [0.06, 0.17],
      [0.15, 0.151],
      [0.21, 0.153],
      [0.32, 0.186],
      [0.39, 0.203],
      [0.425, 0.19],
      [0.453, 0.144],
      [0.473, 0.075],
      [0.47, 0],
    ],
    0.69,
  );
  form(
    body,
    light,
    [
      [0.027, 0.174],
      [0.044, 0.174],
    ],
    0.7,
  );
  form(
    body,
    navy,
    [
      [0.46, 0.123],
      [0.477, 0.076],
      [0.48, 0.058],
    ],
    0.71,
  );
  oval(body, skin, 0, 0.498, 0, 0.059, 0.083, 0.055);
  // Friendly, handmade figure: swept fringe, arched brows, eye glints and a smile.
  const ink = material('#302138'),
    rose = material('#fa8e79'),
    cocoa = material('#634238');
  function arc(parent, mat, r, pts) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)));
    return mesh(new THREE.TubeGeometry(curve, 16, r, 8, false), mat, parent);
  }
  head.scale.setScalar(1.17);
  oval(head, skin, 0, 0, 0, 0.126, 0.132, 0.115);
  oval(head, hair, 0, 0.062, -0.021, 0.137, 0.098, 0.121);
  oval(head, hair, 0, 0.018, -0.061, 0.133, 0.114, 0.078);
  oval(head, hair, -0.05, 0.103, 0.063, 0.094, 0.048, 0.06).rotation.z = 0.36;
  oval(head, hair, 0.079, 0.089, 0.054, 0.071, 0.044, 0.053).rotation.z = -0.68;
  oval(head, cocoa, -0.048, 0.142, 0.013, 0.077, 0.026, 0.04).rotation.z = 0.27;
  oval(head, skin, 0, -0.033, 0.112, 0.012, 0.011, 0.012);
  arc(head, ink, 0.004, [
    [-0.027, -0.052, 0.103],
    [-0.016, -0.061, 0.102],
    [0, -0.064, 0.102],
    [0.016, -0.061, 0.102],
    [0.027, -0.052, 0.103],
  ]);
  const eyes = [];
  for (const sign of [-1, 1]) {
    oval(head, skin, 0.124 * sign, -0.019, 0, 0.022, 0.03, 0.02);
    oval(head, rose, 0.136 * sign, -0.019, 0.012, 0.009, 0.016, 0.007);
    oval(head, hair, 0.119 * sign, 0.047, 0, 0.018, 0.054, 0.039);
    const eye = group(head);
    eyes.push(eye);
    eye.position.set(0.046 * sign, -0.011, 0.107);
    oval(eye, ink, 0, 0, 0, 0.015, 0.021, 0.009);
    oval(eye, white, -0.004, 0.008, 0.008, 0.0047, 0.005, 0.002);
    const cheek = oval(head, rose, 0.077 * sign, -0.04, 0.085, 0.022, 0.011, 0.006);
    cheek.rotation.y = sign * 0.64;
    cheek.rotation.x = 0.27;
    arc(head, hair, 0.004, [
      [sign * 0.027, 0.028, 0.109],
      [sign * 0.045, 0.034, 0.104],
      [sign * 0.066, 0.029, 0.096],
    ]);
  }
  // Jacket trim and a small embroidered sprout.
  const mint = material('#89e7c6');
  arc(body, navy, 0.003, [
    [0, 0.04, 0.12],
    [0, 0.18, 0.107],
    [0, 0.346, 0.136],
    [0, 0.39, 0.142],
    [0, 0.414, 0.138],
    [0, 0.454, 0.105],
  ]);
  oval(body, white, 0, 0.39, 0.145, 0.006, 0.012, 0.004);
  for (const side of [-1, 1])
    oval(body, mint, 0.085 + side * 0.011, 0.349, 0.119, 0.01, 0.019, 0.007).rotation.z = -side * 0.68;
  const legs = {},
    arms = {};
  for (const side of ['right', 'left']) {
    const sign = side === 'right' ? -1 : 1;

    const thigh = form(scene, navy, [
      [-0.15, 0],
      [-0.1, 0.065],
      [0, 0.087],
      [0.22, 0.091],
      [0.46, 0.082],
      [0.76, 0.065],
      [0.97, 0.06],
      [1.08, 0.046],
      [1.12, 0],
    ]);
    const shin = form(scene, light, [
      [0, 0.052],
      [0.15, 0.059],
      [0.32, 0.065],
      [0.48, 0.06],
      [0.74, 0.043],
      [0.93, 0.036],
      [1, 0.04],
    ]);
    const knee = oval(scene, blue, 0, 0, 0, 0.062, 0.061, 0.064);
    const foot = group(),
      front = group(foot);
    front.position.set(0, -0.063, 0.104);
    oval(foot, white, 0, 0.002, 0, 0.05, 0.048, 0.058);
    oval(foot, white, 0, -0.016, 0.018, 0.059, 0.044, 0.103);
    oval(foot, white, 0, -0.023, 0.076, 0.061, 0.035, 0.061);
    const toe = oval(front, blue, 0, 0.032, 0.036, 0.06, 0.026, 0.052);
    for (let i = 0; i < 3; i++)
      oval(foot, navy, 0, 0.021 - i * 0.006, 0.038 + i * 0.021, 0.036, 0.005, 0.006);
    // Two watertight pads share a hinge on the bottom plane.
    for (const moving of [false, true]) {
      const outline = pads.filter((p) => (moving ? p.z >= 0.104 : p.z <= 0.104));
      const pts = [
        ...outline.map((p) => [-p.width, p.z]),
        ...outline
          .slice()
          .reverse()
          .map((p) => [p.width, p.z]),
      ];
      const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z - (moving ? 0.104 : 0))));
      const base = mesh(
        new THREE.ExtrudeGeometry(shape, { depth: 0.021, bevelEnabled: false }),
        rubber,
        moving ? front : foot,
      );
      base.rotation.x = Math.PI / 2;
      base.position.y = moving ? 0.021 : -0.042;
    }
    legs[side] = { thigh, shin, knee, foot, front, toe };
    const upper = group();
    form(upper, blue, [
      [-0.21, 0],
      [-0.18, 0.038],
      [-0.09, 0.06],
      [0.04, 0.066],
      [0.49, 0.057],
      [0.55, 0.056],
      [0.56, 0],
    ]);
    const band = form(upper, light, [
      [0.44, 0.059],
      [0.54, 0.058],
    ]);
    form(upper, skin, [
      [0.53, 0.048],
      [0.9, 0.041],
      [1, 0.04],
    ]);
    const lower = form(scene, skin, [
      [0, 0.04],
      [0.23, 0.045],
      [0.5, 0.039],
      [0.94, 0.028],
      [1, 0.029],
    ]);
    const hand = group();
    oval(hand, skin, 0, 0, 0, 0.034, 0.059, 0.04);
    oval(hand, skin, -sign * 0.025, 0.004, 0.025, 0.015, 0.035, 0.017);
    arms[side] = { upper, lower, band, hand, elbow: oval(scene, skin, 0, 0, 0, 0.041, 0.042, 0.041) };
  }
  const cane = group();
  const caneLength = 0.925;
  form(cane, metal, [
    [0.015, 0.012],
    [caneLength, 0.014],
  ]);
  form(cane, rubber, [
    [0, 0],
    [0, 0.024],
    [0.03, 0.022],
    [0.047, 0.014],
  ]);
  oval(cane, rubber, 0, caneLength, -0.008, 0.022, 0.022, 0.088);
  form(cane, orange, [
    [0.047, 0.014],
    [0.073, 0.014],
  ]);
  function update(p, c) {
    const h = V(p.hip.x, p.hip.y, p.hip.z);
    pelvis.position.copy(h);
    pelvis.rotation.set(p.pelvicPitch, p.pelvicYaw, p.pelvicRoll);
    body.position.copy(h);
    body.rotation.set(p.forwardLean, -p.pelvicYaw * 0.5, -p.lean);
    const bodyPoint = (x, y, z = 0) => V(x, y, z).applyQuaternion(body.quaternion).add(h);
    head.position.copy(bodyPoint(0, 0.64, 0.024));
    head.rotation.set(0.24 * p.event.lean, -p.pelvicYaw * 0.5, -p.lean * 0.4);
    const blink = Math.max(0, Math.cos(p.phase * 0.5 + 1.3)) ** 240;
    for (const eye of eyes) eye.scale.y = 1 - 0.91 * blink;
    for (const side of ['right', 'left']) {
      const s = p[side],
        sign = side === 'right' ? -1 : 1,
        leg = legs[side],
        a = V(s.x, s.y, s.z),
        hip = V(...s.hip),
        k = V(...s.knee);
      orient(leg.thigh, hip, k);
      orient(leg.shin, k, a);
      leg.knee.position.copy(k);
      leg.foot.position.copy(a);
      leg.foot.rotation.set(s.pitch, 0, s.roll);
      leg.front.rotation.x = s.toeBend;
      leg.foot.position.y = shoePosition(s);
      leg.shin.material = s.affected ? orange : light;
      leg.knee.material = leg.toe.material = s.affected ? orange : blue;
      const detail = s.affected && c.mode === 'detail' ? c.detail : null;
      const elevation = (detail?.shoulderRaise ?? 0) * 0.00037;
      const arm = arms[side],
        shoulder = bodyPoint(sign * 0.21, 0.398 + elevation);
      arm.band.material = s.affected ? orange : light;
      let elbow, hand;
      if (c.cane && p.cane.side === side) {
        const tip = V(p.cane.x, p.cane.y, p.cane.z);
        // Keep a rigid cane and incline it toward the shoulder when needed.
        const axis = shoulder.clone().sub(tip);
        const span = axis.length(),
          tilt = axis.angleTo(up);
        const allowed = Math.acos(
          THREE.MathUtils.clamp(
            (span * span + caneLength * caneLength - 0.555 ** 2) / (2 * span * caneLength),
            -1,
            1,
          ),
        );
        const rotation = new THREE.Quaternion().setFromUnitVectors(up, axis.normalize());
        cane.quaternion.identity().slerp(rotation, tilt > 0 ? Math.max(0, 1 - allowed / tilt) : 0);
        hand = V(0, caneLength, 0).applyQuaternion(cane.quaternion).add(tip);
        elbow = V(...caneElbowBetween(shoulder.toArray(), hand.toArray()));
      } else {
        // The ipsilateral arm is behind at foot contact, on either side.
        const swing = 0.39 * p.event.lean - Math.cos(2 * Math.PI * s.phase) * (s.affected ? 0.11 : 0.32);
        const flexion = s.affected ? 0.57 + (detail?.elbowBend ?? 0) * 0.011 : 0.29;
        elbow = shoulder.clone().add(V(sign * 0.016, -Math.cos(swing), Math.sin(swing)).setLength(0.29));
        hand = elbow
          .clone()
          .add(V(sign * 0.01, -Math.cos(swing + flexion), Math.sin(swing + flexion)).setLength(0.28));
      }
      orient(arm.upper, shoulder, elbow);
      orient(arm.lower, elbow, hand);
      arm.elbow.position.copy(elbow);
      arm.hand.position.copy(hand);
      arm.hand.rotation.x = c.cane && p.cane.side === side ? 1.35 : 0;
    }
    cane.visible = c.cane;
    cane.position.set(p.cane.x, p.cane.y, p.cane.z);
  }
  return { update, meshes };
}
export function createScene(canvas, config) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#d4eff6');
  scene.fog = new THREE.Fog('#d4eff6', 4, 20);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  scene.add(new THREE.HemisphereLight('#e8f4ff', '#b6ac9d', 2.2));
  const sun = new THREE.DirectionalLight('#fff5e6', 2.23);
  sun.position.set(-4, 7, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -4;
  sun.shadow.camera.right = 4;
  sun.shadow.camera.top = 4;
  sun.shadow.camera.bottom = -4;
  sun.shadow.camera.near = 0.1;
  sun.shadow.camera.far = 20;
  sun.shadow.bias = -0.0007;
  sun.shadow.normalBias = 0.015;
  scene.add(sun);
  scene.add(sun.target);
  const camera = new THREE.PerspectiveCamera(39, 1, 0.05, 180),
    controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.enablePan = false;
  controls.minDistance = 1.1;
  controls.maxDistance = 9;
  controls.minPolarAngle = 0.06;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.target.set(0, 0.9, 0);
  camera.position.set(-1.42, 1.47, 2.93);
  controls.update();
  const world = new THREE.Group();
  scene.add(world);
  let ground = config.ground;
  function plane(width, length, z, color, yOffset = 0) {
    const g = new THREE.PlaneGeometry(width, length, 1, 60);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const zz = pos.getZ(i) + z;
      pos.setY(i, groundAt(zz, ground) + yOffset);
      pos.setZ(i, zz);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material(color));
    m.receiveShadow = true;
    world.add(m);
    return m;
  }
  function label(text, z) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 60px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 64);
    const t = new THREE.CanvasTexture(c);
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(0.55, 0.275),
      new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(0.95, groundAt(z, ground) + 0.009, z);
    world.add(m);
  }
  function buildGround() {
    while (world.children.length) {
      const m = world.children[0];
      world.remove(m);
      m.geometry?.dispose();
      if (m.material) {
        m.material.map?.dispose();
        m.material.dispose();
      }
    }
    plane(200, 240, 35, '#a7ce89', -0.006);
    plane(3.2, 46, 15, '#c1bbb0', 0.001);
    plane(0.045, 46, 15, '#fff9ea', 0.002).position.x = -1.42;
    plane(0.045, 46, 15, '#fff9ea', 0.002).position.x = 1.42;
    for (let z = 0; z <= 20; z += 5) {
      plane(2.8, 0.022, z, '#fff9ea', 0.0011);
      label(z === 20 ? 'GOAL' : `${z} m`, z + 0.35);
    }
    // Faint, regular surface detail supports depth perception; no photo-dependent art.
    const detailG = new THREE.BufferGeometry(),
      points = [];
    let seed = 97;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 2400; i++) {
      const x = (rand() - 0.5) * 2.75,
        z = rand() * 40 - 5;
      points.push(x, groundAt(z, ground) + 0.004, z);
    }
    detailG.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const dot = new THREE.Points(
      detailG,
      new THREE.PointsMaterial({ color: '#aab6bc', size: 0.013, transparent: true, opacity: 0.36 }),
    );
    world.add(dot);
    // A single instanced mesh keeps the park inexpensive on phones.
    const garden = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material('#ffffff'), 640);
    const matrix = new THREE.Object3D();
    let count = 0;
    function clump(x, y, z, w, h, d, color) {
      matrix.position.set(x, y, z);
      matrix.scale.set(w, h, d);
      matrix.updateMatrix();
      garden.setMatrixAt(count, matrix.matrix);
      garden.setColorAt(count++, new THREE.Color(color));
    }
    for (const side of [-1, 1]) {
      for (let i = 0; i < 17; i++) {
        const z = -13 + i * 3.1 + rand(),
          x = side * (5 + rand() * 3.8),
          h = 1.8 + rand() * 1.6;
        clump(x, h * 0.39, z, 0.13, h * 0.53, 0.13, '#94745e');
        clump(x, h * 0.87, z, 0.8, h * 0.44, 0.77, i % 2 ? '#6caf89' : '#8fc877');
        clump(x + 0.48, h * 0.87, z + 0.34, 0.61, h * 0.32, 0.64, '#9ccc78');
        clump(side * 9, 0.1, z, 3, 1.1, 2.8, '#7bb497');
      }
      for (let i = 0; i < 97; i++) {
        const z = rand() * 41 - 10,
          x = side * (2.6 + rand() * 1.85);
        clump(x, 0.015, z, 0.42, 0.15 + rand() * 0.32, 0.38, i % 2 ? '#9acb82' : '#74b694');
        clump(x - side * 0.43, 0.07, z, 0.05, 0.065, 0.05, i % 3 ? '#fff4ce' : '#ffa95c');
      }
    }
    garden.count = count;
    world.add(garden);
  }
  buildGround();
  const avatar = buildAvatar(scene);
  let previousZ = 0,
    lastConfig,
    lastCycles,
    dirty = true;
  controls.addEventListener('change', () => {
    dirty = true;
  });
  const ro = new ResizeObserver(() => {
    dirty = true;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  ro.observe(canvas);
  const w = canvas.clientWidth || 800,
    h = canvas.clientHeight || 500;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  // World-space ankle path for the selected stride. No recorded user data.
  const trace = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.009, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#a83908', depthTest: false, transparent: true, opacity: 0.85 }),
    25,
  );
  trace.frustumCulled = false;
  trace.renderOrder = 2;
  trace.visible = false;
  scene.add(trace);
  let traceConfig,
    traceStart,
    tracePoint = 'toe',
    example = 'usual';
  const contactRing = new THREE.Mesh(
    new THREE.RingGeometry(0.058, 0.079, 36),
    new THREE.MeshBasicMaterial({ color: '#d64a15', side: THREE.DoubleSide }),
  );
  contactRing.rotation.x = -Math.PI / 2;
  scene.add(contactRing);
  function setExample(kind) {
    example = kind;
    lastConfig = null;
    traceConfig = null;
    dirty = true;
  }
  function updateTrace(c, cycles) {
    const start = Math.floor(cycles);
    if (!trace.visible || (traceConfig === c && traceStart === start)) return;
    traceConfig = c;
    traceStart = start;
    const off = timingFor(c).affected;
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < trace.count; i++) {
      const leg = samplePose(c, start + off + ((1 - off) * i) / (trace.count - 1), example)[c.side];
      trace.setMatrixAt(i, matrix.makeTranslation(...marker(leg, tracePoint)));
    }
    trace.instanceMatrix.needsUpdate = true;
  }
  function showTrace(visible, point) {
    tracePoint = point;
    traceConfig = null;
    trace.visible = visible;
    dirty = true;
    if (lastConfig) updateTrace(lastConfig, lastCycles);
  }
  let pose,
    following = false;
  // Translate the camera and its orbit centre together, preserving pinch zoom and azimuth.
  function footTarget(leg) {
    return V(leg.x, 0.112 + 0.36 * (leg.y - 0.075), leg.z + 0.043);
  }
  function setTracking(enabled) {
    following = enabled;
    controls.minDistance = enabled ? 0.62 : 1.1;
  }
  function track(enabled) {
    if (!pose) return;
    const offset = camera.position.clone().sub(controls.target);
    setTracking(enabled);
    if (enabled) {
      controls.target.copy(footTarget(pose[lastConfig.side]));
      offset.setLength(Math.min(1.25, offset.length()));
    } else {
      controls.target.set(0, 0.9, pose.distance);
      offset.setLength(3.4);
    }
    camera.position.copy(controls.target).add(offset);
    controls.update();
    dirty = true;
  }
  function render(c, cycles) {
    if (lastConfig === c && lastCycles === cycles) {
      controls.update();
      if (dirty) {
        renderer.render(scene, camera);
        dirty = false;
      }
      return pose;
    }
    lastConfig = c;
    lastCycles = cycles;
    updateTrace(c, cycles);
    const p = (pose = samplePose(c, cycles, example)),
      distance = p.distance;
    avatar.update(p, c);
    contactRing.visible = p.event.contact;
    if (p.event.contact) {
      const [x, , z] = marker(p[c.side], 'toe');
      contactRing.position.set(x, 0.004, z);
    }
    if (following) {
      const target = footTarget(p[c.side]);
      camera.position.add(target.clone().sub(controls.target));
      controls.target.copy(target);
    } else {
      const dz = distance - previousZ;
      camera.position.z += dz;
      controls.target.z += dz;
    }
    previousZ = distance;
    sun.position.set(-4, 7, distance + 4);
    sun.target.position.set(0, 0, distance);
    controls.update();
    renderer.render(scene, camera);
    dirty = false;
    return p;
  }
  function view(name, c, distance) {
    const base = groundAt(distance, c.ground),
      looks = {
        face: [0.22, 1.67, 1.11],
        angle: [-1.42, 1.47, 2.93],
        side: [c.side === 'right' ? -3.32 : 3.32, 1.14, 0],
        front: [0, 1.28, 3.4],
        back: [0, 1.28, -3.4],
        feet: [c.side === 'right' ? -0.99 : 0.99, 0.28, 0.7],
      };
    const a = looks[name] || looks.angle;
    setTracking(name === 'feet');
    if (following) {
      controls.target.copy(footTarget(pose[c.side]));
      camera.position.copy(controls.target).add(V(...a));
    } else {
      controls.target.set(0, base + (name === 'face' ? 1.56 : 0.9), distance);
      camera.position.set(a[0], base + a[1], distance + a[2]);
    }
    dirty = true;
    controls.update();
  }
  function zoom(factor) {
    const offset = camera.position.clone().sub(controls.target);
    offset.multiplyScalar(factor);
    offset.setLength(THREE.MathUtils.clamp(offset.length(), controls.minDistance, controls.maxDistance));
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }
  function cameraState() {
    return {
      position: camera.position.clone(),
      target: controls.target.clone(),
      distance: previousZ,
      following,
    };
  }
  function restoreCamera(saved) {
    camera.position.copy(saved.position);
    controls.target.copy(saved.target);
    previousZ = saved.distance;
    setTracking(saved.following);
    controls.update();
    dirty = true;
  }
  return {
    render,
    view,
    zoom,
    track,
    get following() {
      return following;
    },
    cameraState,
    restoreCamera,
    setExample,
    showTrace,
    controls,
    dispose() {
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
    },
  };
}
