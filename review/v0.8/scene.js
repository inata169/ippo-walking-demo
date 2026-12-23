import { buildAfo } from './afo.js';
import { legSurface } from './leg-surface.js';
import { pads, solePoint, marker } from './foot.js';
import * as THREE from 'three';
import { OrbitControls } from '../../assets/OrbitControls.js';
import { samplePose, groundAt, caneElbowBetween, timingFor } from './gait.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z),
  up = V(0, 1, 0);
const material = (color, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });

// Keep the reference lines and clothed avatar on exactly the same joint centres.
function trunkPose(p) {
  const h = V(p.hip.x, p.hip.y, p.hip.z);
  const pelvisRotation = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(p.pelvicPitch, p.pelvicYaw, p.pelvicRoll, 'YZX'),
  );
  const chestRotation = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(p.forwardLean, p.chestYaw ?? -p.pelvicYaw * 0.5, -p.lean),
  );
  const lower = pelvisRotation.clone().slerp(chestRotation, 0.45);
  const waist = V(0, 0.127, 0).applyQuaternion(lower).add(h);
  const bodyPoint = (x, y, z = 0) =>
    V(x, y - 0.127, z)
      .applyQuaternion(chestRotation)
      .add(waist);
  return {
    h,
    pelvisRotation,
    chestRotation,
    waist,
    bodyPoint,
    thorax: bodyPoint(0, 0.398),
    skull: bodyPoint(0, 0.613, 0.024),
  };
}

function buildReference(scene) {
  const group = new THREE.Group();
  scene.add(group);
  group.visible = false;
  const ink = (opacity) =>
    new THREE.MeshBasicMaterial({
      color: '#47358b',
      transparent: true,
      opacity,
      depthTest: false,
      depthWrite: false,
    });
  const selected = ink(0.65),
    other = ink(0.31),
    trunk = ink(0.55);
  const shaft = new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0);
  const joint = new THREE.SphereGeometry(1, 12, 8);
  const head = new THREE.Mesh(new THREE.RingGeometry(0.089, 0.099, 40), trunk);
  group.add(head);
  head.renderOrder = 3;
  const parts = [];
  let index = 0;
  function part(geometry, mat, pos, radius) {
    let mesh = parts[index++];
    if (!mesh) {
      mesh = new THREE.Mesh(geometry, mat);
      mesh.renderOrder = 3;
      parts.push(mesh);
      group.add(mesh);
    }
    mesh.material = mat;
    mesh.position.copy(pos);
    mesh.scale.setScalar(radius);
    return mesh;
  }
  function segment(a, b, mat, radius) {
    const mesh = part(shaft, mat, a, radius);
    const direction = b.clone().sub(a);
    mesh.scale.y = direction.length();
    mesh.quaternion.setFromUnitVectors(up, direction.normalize());
  }
  function update(p, main) {
    // Remove accumulated travel along +Z. Keep the side-to-side and vertical
    // displacement of each pelvis, and keep both soles on their original floor.
    group.position.z = main.hip.z - p.hip.z;
    index = 0;
    const { h, waist, thorax, skull, bodyPoint } = trunkPose(p);
    head.position.copy(skull);
    head.scale.y = 1.2;
    segment(h, waist, trunk, 0.006);
    segment(waist, thorax, trunk, 0.006);
    segment(thorax, skull, trunk, 0.006);
    segment(bodyPoint(-0.21, 0.398), bodyPoint(0.21, 0.398), trunk, 0.005);
    segment(V(...p.left.hip), V(...p.right.hip), trunk, 0.005);
    for (const leg of [p.left, p.right]) {
      const mat = leg.affected ? selected : other;
      const radius = leg.affected ? 0.008 : 0.0045;
      const hip = V(...leg.hip),
        knee = V(...leg.knee),
        ankle = V(leg.x, leg.y, leg.z);
      const heel = V(...marker(leg, 'heel')),
        toe = V(...marker(leg, 'toe'));
      const pivot = V(...solePoint(leg, 0, 0.104));
      pivot.y += leg.y;
      segment(hip, knee, mat, radius);
      segment(knee, ankle, mat, radius);
      segment(ankle, heel, mat, radius * 0.72);
      segment(ankle, pivot, mat, radius * 0.72);
      segment(heel, pivot, mat, radius);
      segment(pivot, toe, mat, radius);
      for (const pt of [hip, knee, ankle]) part(joint, mat, pt, radius * 2.05);
    }
  }
  return { group, head, update };
}

export function buildAvatar(scene) {
  const navy = material('#172e49'),
    blue = material('#008280'),
    light = material('#536e8a'),
    skin = material('#eeae82'),
    hair = material('#252032'),
    orange = material('#fb681c'),
    white = material('#fafafa'),
    rubber = material('#1e3145'),
    metal = material('#42637a', 0.35);
  const meshes = [];
  function mesh(geometry, mat, parent = scene) {
    const m = new THREE.Mesh(geometry, mat);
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
  oval(pelvis, navy, 0, 0, -0.01, 0.19, 0.123, 0.138);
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
  // The head is aligned to the neck. Its silhouette narrows towards the chin.
  const ink = material('#232133'),
    rose = material('#b56955');
  function arc(parent, mat, r, pts) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => V(...p)));
    return mesh(new THREE.TubeGeometry(curve, 16, r, 8, false), mat, parent);
  }
  const face = form(
    head,
    skin,
    [
      [-0.115, 0],
      [-0.113, 0.03],
      [-0.105, 0.047],
      [-0.08, 0.066],
      [-0.04, 0.084],
      [-0.018, 0.089],
      [0.021, 0.087],
      [0.067, 0.081],
      [0.094, 0.051],
      [0.11, 0],
    ],
    1.08,
  );
  const vertices = face.geometry.attributes.position;
  for (let i = 0; i < vertices.count; ++i) {
    const y = vertices.getY(i);
    vertices.setZ(i, vertices.getZ(i) + Math.max(0, -y - 0.034) * 0.56);
  }
  face.geometry.computeVertexNormals();
  oval(head, hair, 0, 0.028, -0.021, 0.098, 0.105, 0.11);
  oval(head, hair, 0, -0.016, -0.061, 0.086, 0.074, 0.067);
  oval(head, hair, -0.024, 0.088, 0.05, 0.082, 0.042, 0.056).rotation.z = 0.26;
  oval(head, hair, 0.051, 0.075, 0.044, 0.046, 0.036, 0.052).rotation.z = -0.51;
  oval(head, hair, 0.003, 0.105, 0.015, 0.074, 0.036, 0.062).rotation.z = 0.14;
  oval(head, skin, 0, -0.026, 0.093, 0.012, 0.024, 0.012).rotation.x = -0.3;
  oval(head, skin, 0, -0.041, 0.101, 0.012, 0.01, 0.012);
  arc(head, rose, 0.0024, [
    [-0.022, -0.063, 0.094],
    [0, -0.068, 0.099],
    [0.022, -0.063, 0.094],
  ]);
  for (const sign of [-1, 1]) {
    oval(head, skin, 0.089 * sign, -0.025, 0.001, 0.015, 0.025, 0.015);
    oval(head, rose, 0.099 * sign, -0.025, 0.006, 0.005, 0.014, 0.006);
    oval(head, hair, 0.081 * sign, 0.022, 0.024, 0.014, 0.043, 0.025);
    oval(head, ink, 0.036 * sign, -0.014, 0.087, 0.0065, 0.009, 0.0045);
    oval(head, white, 0.036 * sign, -0.011, 0.091, 0.002, 0.002, 0.001);
    arc(head, hair, 0.003, [
      [sign * 0.02, 0.009, 0.094],
      [sign * 0.036, 0.012, 0.089],
      [sign * 0.052, 0.008, 0.078],
    ]);
  }
  // Jacket trim and a small embroidered sprout.
  const mint = material('#83ffe1');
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

    const surface = legSurface();
    const sleeve = mesh(surface.geometry, [navy, light]);
    const foot = group(),
      front = group(foot);
    front.position.set(0, -0.063, 0.104);
    oval(foot, white, 0, 0.002, 0, 0.05, 0.048, 0.058);
    oval(foot, white, 0, -0.016, 0.018, 0.059, 0.044, 0.103);
    oval(foot, white, 0, -0.023, 0.076, 0.061, 0.035, 0.061);
    const toe = oval(front, blue, 0, 0.032, 0.036, 0.06, 0.026, 0.052);
    for (let i = 0; i < 3; i++) {
      const y = 0.03 - i * 0.006,
        z = 0.041 + i * 0.021;
      arc(foot, navy, 0.0036, [
        [-0.036, y - 0.013, z],
        [0, y, z],
        [0.036, y - 0.013, z],
      ]);
    }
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
        white,
        moving ? front : foot,
      );
      base.rotation.x = Math.PI / 2;
      base.scale.z = 0.7;
      base.position.y = moving ? 0.021 : -0.042;
      const tread = mesh(base.geometry, rubber, moving ? front : foot);
      tread.rotation.x = Math.PI / 2;
      tread.scale.z = 0.3;
      tread.position.y = (moving ? 0 : -0.063) + 0.0063;
    }
    const stripe = arc(foot, blue, 0.006, [
      [0.054 * sign, -0.02, -0.012],
      [0.059 * sign, -0.031, 0.029],
      [0.061 * sign, -0.007, 0.073],
    ]);
    // A narrow cuff distinguishes the shoe and ankle from the trouser leg.
    form(foot, white, [
      [-0.003, 0.042],
      [0.023, 0.044],
      [0.028, 0.039],
    ]);
    const afo = buildAfo(group(), group(foot), mesh, material);
    afo.shank.name = 'afo-shank-' + side;
    afo.shoe.name = 'afo-shoe-' + side;
    afo.shank.visible = afo.shoe.visible = false;
    legs[side] = { sleeve, surface, foot, front, toe, stripe, afo };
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
    oval(hand, skin, 0, -0.018, 0, 0.029, 0.05, 0.039);
    for (let i = 0; i < 4; ++i)
      oval(hand, skin, -sign * 0.006, -0.058, 0.024 - i * 0.016, 0.015, 0.033, 0.011);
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
  // Segment midlines and joint centres share the avatar's solved pose.
  // The lateral hip landmark is schematic, offset on the proximal femur.
  const skeleton = group();
  skeleton.visible = false;
  const overlay = (color) =>
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
  const selected = overlay('#bf4612'),
    other = overlay('#185776'),
    centre = overlay('#ffffff'),
    landmark = overlay('#7b3ecc');
  const shaft = new THREE.CylinderGeometry(0.007, 0.007, 1, 10).translate(0, 0.5, 0);
  const bones = [],
    points = [];
  let boneIndex, pointIndex;
  function addGeometry(shape, mat, order) {
    const m = new THREE.Mesh(shape, mat);
    m.renderOrder = order;
    skeleton.add(m);
    return m;
  }
  function link(a, b, mat = other) {
    const bone = (bones[boneIndex] ??= addGeometry(shaft, mat, 4));
    boneIndex++;
    bone.material = mat;
    orient(bone, a, b);
  }
  function node(position, mat) {
    const point = (points[pointIndex] ??= addGeometry(ball, mat, 5));
    pointIndex++;
    point.material = mat;
    point.position.copy(position);
    point.scale.setScalar(0.022);
    const dot = (points[pointIndex] ??= addGeometry(ball, centre, 6));
    pointIndex++;
    dot.position.copy(position);
    dot.scale.setScalar(0.011);
  }
  const clothing = new Set(meshes.flatMap((m) => m.material));
  function showSkeleton(enabled) {
    skeleton.visible = enabled;
    for (const mat of clothing) {
      mat.transparent = enabled;
      mat.opacity = enabled ? 0.26 : 1;
      mat.depthWrite = !enabled;
      mat.needsUpdate = true;
    }
  }
  let showBrace = false;
  function showAfo(enabled) {
    showBrace = enabled;
  }
  function update(p, c) {
    const { h, waist, thorax, skull, pelvisRotation, chestRotation, bodyPoint } = trunkPose(p);
    pelvis.position.copy(h);
    pelvis.quaternion.copy(pelvisRotation);
    body.quaternion.copy(chestRotation);
    body.position.copy(bodyPoint(0, 0));
    head.position.copy(skull);
    head.rotation.set(0.24 * p.event.lean, p.chestYaw ?? -p.pelvicYaw * 0.5, -p.lean * 0.4);
    if (skeleton.visible) {
      boneIndex = pointIndex = 0;
      link(h, waist);
      link(waist, thorax);
      link(thorax, head.position);
      node(thorax, other);
    }
    for (const side of ['right', 'left']) {
      const s = p[side],
        sign = side === 'right' ? -1 : 1,
        leg = legs[side],
        a = V(s.x, s.y, s.z),
        hip = V(...s.hip),
        k = V(...s.knee);
      leg.sleeve.position.copy(k);
      leg.surface.update(hip, k, a, s.kneeYaw, p.measured);
      leg.foot.position.copy(a);
      leg.foot.rotation.set(s.pitch, s.yaw, s.roll, 'YXZ');
      leg.front.rotation.x = s.toeBend;
      leg.afo.shank.visible = leg.afo.shoe.visible = showBrace && s.affected;
      if (leg.afo.shank.visible) leg.afo.update(a, k, s.kneeYaw, leg.foot.quaternion);
      leg.stripe.material = s.affected ? orange : blue;
      leg.sleeve.material[1] = s.affected ? orange : light;
      leg.toe.material = s.affected ? orange : blue;
      const detail = s.affected && c.mode === 'detail' ? c.detail : null;
      const elevation = (detail?.shoulderRaise ?? 0) * 0.00037;
      const arm = arms[side],
        shoulder = bodyPoint(sign * 0.21, 0.398 + elevation);
      arm.band.material = s.affected ? orange : light;
      let elbow, hand;
      if (s.arm) {
        // Use measured limb directions on the same jacket and arm lengths.
        elbow = shoulder.clone().add(V(...s.arm.upper).setLength(0.29));
        hand = elbow.clone().add(V(...s.arm.lower).setLength(0.28));
      } else if (c.cane && p.cane.side === side) {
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
        const swing =
          0.39 * p.event.lean - 0.12 - Math.cos(2 * Math.PI * s.phase) * (s.affected ? 0.24 : 0.32);
        const flexion = s.affected ? 0.32 + (detail?.elbowBend ?? 0) * 0.013 : 0.29;
        elbow = shoulder.clone().add(V(sign * 0.09, -Math.cos(swing), Math.sin(swing)).setLength(0.29));
        hand = elbow
          .clone()
          .add(V(-sign * 0.033, -Math.cos(swing + flexion), Math.sin(swing + flexion)).setLength(0.28));
      }
      orient(arm.upper, shoulder, elbow);
      orient(arm.lower, elbow, hand);
      if (skeleton.visible) {
        const mat = s.affected ? selected : other;
        const lateral = hip.clone().sub(h).normalize();
        const axis = k.clone().sub(hip).normalize();
        const trochanter = hip
          .clone()
          .addScaledVector(lateral.projectOnPlane(axis).normalize(), 0.069)
          .addScaledVector(axis, 0.026);
        link(h, hip);
        link(hip, trochanter, landmark);
        link(hip, k, mat);
        link(k, a, mat);
        link(a, V(...marker(s, 'toe')), mat);
        link(a, V(...marker(s, 'heel')), mat);
        link(thorax, shoulder);
        link(shoulder, elbow);
        link(elbow, hand);
        for (const point of [hip, k, a]) node(point, mat);
        for (const point of [shoulder, elbow, hand]) node(point, other);
        node(trochanter, landmark);
      }
      arm.elbow.position.copy(elbow);
      arm.hand.position.copy(hand);
      if (c.cane && p.cane?.side === side) arm.hand.rotation.set(1.35, 0, 0);
      else arm.hand.quaternion.setFromUnitVectors(V(0, -1, 0), hand.clone().sub(elbow).normalize());
    }
    cane.visible = c.cane && !!p.cane;
    if (p.cane) cane.position.set(p.cane.x, p.cane.y, p.cane.z);
  }
  return { update, meshes, showSkeleton, showAfo };
}
export function createScene(container, config) {
  const canvas = container.tagName === 'CANVAS' ? container : document.createElement('canvas');
  if (canvas !== container) {
    canvas.style.cssText = 'width:100%;height:100%;display:block';
    container.append(canvas);
  }
  const scene = new THREE.Scene();
  const sky = '#eaf2f7';
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, 3.1, 8.4);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene.add(new THREE.HemisphereLight('#f6fbff', '#e4daec', 1.72));
  const sun = new THREE.DirectionalLight('#fff6e9', 1.92);
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#b5e0ff', 1.32);
  rim.position.set(2, 3, -4);
  scene.add(rim);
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
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(64, 64),
    new THREE.MeshBasicMaterial({ color: '#d9e6ef' }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  const grid = new THREE.GridHelper(24, 80, '#95aec4', '#95aec4');
  grid.material.transparent = true;
  grid.material.opacity = 0.4;
  scene.add(floor, grid);
  // Fade the shadows with height, independently for each shoe.
  const shade = document.createElement('canvas');
  shade.height = shade.width = 128;
  const ctx = shade.getContext('2d');
  const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, 'rgba(24,46,68,0.87)');
  fade.addColorStop(0.53, 'rgba(24,46,68,0.29)');
  fade.addColorStop(1, 'rgba(24,46,68,0)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  const shadowMap = new THREE.CanvasTexture(shade);
  shadowMap.colorSpace = THREE.SRGBColorSpace;
  function shadow(w, d, opacity) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, opacity }),
    );
    m.rotation.x = -Math.PI / 2;
    scene.add(m);
    return m;
  }
  const shadeBody = shadow(0.94, 1.54, 0.21);
  const shades = { left: shadow(0.26, 0.56, 0.45), right: shadow(0.26, 0.56, 0.45) };
  const avatar = buildAvatar(scene);
  const reference = buildReference(scene);
  let referenceConfig = null;
  function showReference(next) {
    referenceConfig = next;
    reference.group.visible = !!next;
    if (next && pose) reference.update(samplePose(next, lastCycles), pose);
    dirty = true;
  }
  function draw() {
    if (referenceConfig) reference.head.quaternion.copy(camera.quaternion);
    renderer.render(scene, camera);
    dirty = false;
  }
  const contacts = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.012, 12, 8),
    new THREE.MeshBasicMaterial({ color: '#db3d18', transparent: true, depthTest: false, depthWrite: false }),
    4 * pads.length,
  );
  contacts.frustumCulled = false;
  contacts.visible = false;
  contacts.renderOrder = 7;
  scene.add(contacts);
  function updateContacts(pose) {
    if (!contacts.visible) return;
    const transform = new THREE.Matrix4();
    contacts.count = 0;
    for (const leg of [pose.left, pose.right]) {
      for (const { z, width } of pads) {
        for (const edge of [-width, width]) {
          const [x, y, forward] = solePoint(leg, edge, z);
          const height = leg.y + y;
          if (height < 0.0005)
            contacts.setMatrixAt(contacts.count++, transform.makeTranslation(x, height, forward));
        }
      }
    }
    contacts.instanceMatrix.needsUpdate = true;
  }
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
  const previousTrace = trace.clone();
  previousTrace.material = trace.material.clone();
  scene.add(trace, previousTrace);
  let traceConfig,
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
    if (!trace.visible) return;
    const off = timingFor(c).affected;
    // Cache one local trajectory. At heel strike the old dots remain at their
    // ground coordinates, then dissolve into the next path during stance.
    if (traceConfig !== c) {
      traceConfig = c;
      const matrix = new THREE.Matrix4();
      for (let i = 0; i < trace.count; i++) {
        const leg = samplePose(c, off + ((1 - off) * i) / (trace.count - 1), example)[c.side];
        matrix.makeTranslation(...marker(leg, tracePoint));
        trace.setMatrixAt(i, matrix);
        previousTrace.setMatrixAt(i, matrix);
      }
      trace.instanceMatrix.needsUpdate = previousTrace.instanceMatrix.needsUpdate = true;
    }
    const start = Math.floor(cycles);
    const stride = (c.detail.leftStep + c.detail.rightStep) / 100;
    const t = THREE.MathUtils.smoothstep((cycles - start) / off, 0.12, 0.75);
    trace.position.z = start * stride;
    previousTrace.position.z = (start - 1) * stride;
    trace.material.opacity = 0.85 * t;
    previousTrace.material.opacity = 0.85 * (1 - t);
    previousTrace.visible = t < 1;
  }
  function showTrace(visible, point) {
    tracePoint = point;
    traceConfig = null;
    trace.visible = visible;
    previousTrace.visible = false;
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
      if (dirty) draw();
      return pose;
    }
    lastConfig = c;
    lastCycles = cycles;
    updateTrace(c, cycles);
    const p = (pose = samplePose(c, cycles, example)),
      distance = p.distance;
    avatar.update(p, c);
    if (referenceConfig) reference.update(samplePose(referenceConfig, cycles), p);
    updateContacts(p);
    contactRing.visible = p.event.contact && contacts.visible;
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
    shadeBody.position.set(p.hip.x, 0.0004, distance);
    floor.position.z = distance;
    grid.position.z = Math.round(distance / 0.3) * 0.3;
    for (const side of ['left', 'right']) {
      const leg = p[side],
        shadow = shades[side];
      shadow.position.set(leg.x, 0.0007, leg.z + 0.04);
      shadow.material.opacity = 0.51 * Math.exp(-12 * leg.soleClearance);
    }
    sun.position.set(-4, 7, distance + 4);
    sun.target.position.set(0, 0, distance);
    controls.update();
    draw();
    return p;
  }
  function view(name, c = lastConfig ?? config ?? { side: 'right' }, distance = previousZ) {
    const base = groundAt(distance, c.ground),
      looks = {
        face: [0.22, 1.67, 1.11],
        angle: [-1.92, 1.27, 2.17],
        side: [c.side === 'right' ? -2.79 : 2.79, 1.046, 0],
        front: [0, 1.08, 2.89],
        back: [0, 1.08, -2.89],
        feet: [c.side === 'right' ? -0.99 : 0.99, 0.28, 0.7],
      };
    const a = looks[name] || looks.angle;
    setTracking(name === 'feet');
    if (following) {
      controls.target.copy(footTarget((pose ?? samplePose(c, 0))[c.side]));
      camera.position.copy(controls.target).add(V(...a));
    } else {
      controls.target.set(0, base + (name === 'face' ? 1.56 : 0.855), distance);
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
    showReference,
    showAfo(enabled) {
      avatar.showAfo(enabled);
      if (pose && lastConfig) avatar.update(pose, lastConfig);
      dirty = true;
    },
    showSkeleton(enabled) {
      avatar.showSkeleton(enabled);
      if (pose && lastConfig) avatar.update(pose, lastConfig);
      dirty = true;
    },
    showContact(enabled) {
      contacts.visible = enabled;
      contactRing.visible = enabled && !!pose?.event?.contact;
      if (pose) updateContacts(pose);
      dirty = true;
    },
    controls,
    dispose() {
      ro.disconnect();
      controls.dispose();
      const geometries = new Set(),
        materials = new Set();
      scene.traverse((node) => {
        if (node.geometry) geometries.add(node.geometry);
        if (Array.isArray(node.material)) node.material.forEach((mat) => materials.add(mat));
        else if (node.material) materials.add(node.material);
      });
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      shadowMap.dispose();
      contacts.dispose();
      trace.dispose();
      previousTrace.dispose();
      renderer.dispose();
      if (container !== canvas) canvas.remove();
    },
  };
}
