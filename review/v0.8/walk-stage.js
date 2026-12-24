import * as THREE from 'three';
import { OrbitControls } from '../../assets/OrbitControls.js';
import { buildAvatar } from './scene.js';
import { samplePose } from './gait.js';
import { measuredPose } from './walk-motion.js';

// One canvas, camera and avatar. Reuse all three across the scissored views.
export function walkStage(canvas, redraw) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
  renderer.setScissorTest(true);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#eaf2f7');
  scene.fog = new THREE.Fog('#eaf2f7', 3.5, 8);
  const sun = new THREE.DirectionalLight('#fff6e9', 1.92);
  sun.position.set(-4, 7, 4);
  const rim = new THREE.DirectionalLight('#b5e0ff', 1.32);
  rim.position.set(2, 3, -4);
  scene.add(new THREE.HemisphereLight('#f6fbff', '#e4daec', 1.72), sun, rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(28, 28),
    new THREE.MeshBasicMaterial({ color: '#d9e6ef' }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  const grid = new THREE.GridHelper(18, 60, '#95aec4', '#95aec4');
  grid.material.transparent = true;
  grid.material.opacity = 0.4;
  const actor = new THREE.Group();
  const avatar = buildAvatar(actor);
  scene.add(actor, floor, grid);
  const image = document.createElement('canvas');
  image.width = image.height = 64;
  const ctx = image.getContext('2d');
  const shade = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  shade.addColorStop(0, '#172e49b0');
  shade.addColorStop(1, '#172e4900');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(image);
  const shadows = ['left', 'right'].map(() => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.59),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    actor.add(mesh);
    return mesh;
  });
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 32);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  orbit.minZoom = 0.7;
  orbit.maxZoom = 2.4;
  orbit.minPolarAngle = 0.25;
  orbit.maxPolarAngle = Math.PI * 0.495;
  orbit.addEventListener('change', redraw);
  let feet = false;
  function view(name) {
    // Keep the viewing direction independent of both the model and example.
    feet = name === 'feet';
    orbit.target.set(0, feet ? 0.28 : 0.86, 0);
    const offset = { side: [-3, 0.2, 0], front: [0, 0.23, 3], back: [0, 0.23, -3],
      angle: [-2.55, 0.43, 1.55], feet: [-2.7, 0.45, 1.3] }[name];
    camera.position.set(...offset).add(orbit.target);
    camera.zoom = 1;
    orbit.update();
    redraw();
  }
  const observer = new ResizeObserver(redraw);
  observer.observe(canvas);
  let width, height;
  function render(players, phase) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (width !== w || height !== h) {
      width = w;
      height = h;
      renderer.setSize(w, h, false);
    }
    const cell = w / players.length;
    const halfHeight = Math.max(feet ? 0.43 : 0.99, (feet ? 0.65 : 0.72) * h / cell);
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.right = halfHeight * cell / h;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    for (const [i, player] of players.entries()) {
      const { walk, config } = player;
      const pose = walk ? measuredPose(walk, phase) : samplePose(config, phase);
      avatar.update(pose, config);
      actor.position.z = -pose.distance;
      grid.position.z = -(pose.distance % 0.3);
      shadows.forEach((shadow, j) => {
        const leg = j ? pose.right : pose.left;
        shadow.position.set(leg.x, 0.0007, leg.z + 0.04);
        shadow.material.opacity = 0.62 * Math.exp(-12 * leg.soleClearance);
      });
      const start = Math.round(i * cell), size = Math.round((i+1) * cell) - start;
      renderer.setScissor(start, 0, size, h);
      renderer.setViewport(start, 0, size, h);
      renderer.render(scene, camera);
    }
  }
  return { view, render };
}
