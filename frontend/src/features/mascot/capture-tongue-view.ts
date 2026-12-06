import * as THREE from 'three';
import { tonguePoint, type CaptureFlight, type Point } from './capture-motion';
type Frame = NonNullable<ReturnType<CaptureFlight['snapshot']>>;
/** Transparent, pointer-free viewport layer; the existing header remains above it. */
export function createCaptureTongueView(host: HTMLElement, onLost: () => void) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);
  const camera = new THREE.OrthographicCamera(
    0,
    innerWidth,
    0,
    innerHeight,
    0.1,
    2000,
  );
  camera.position.z = 1000;
  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 2));
  scene.add(new THREE.HemisphereLight(0xffe9e8, 0x752c35, 2));
  const light = new THREE.DirectionalLight(0xffffff, 2.7);
  light.position.set(-300, -400, 800);
  scene.add(light);
  const rings = 48,
    sides = 12,
    positions = new Float32Array((rings + 1) * (sides + 1) * 3),
    indices: number[] = [];
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j,
        b = a + sides + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
  );
  geometry.setIndex(indices);
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xff9ba6,
    roughness: 0.35,
    metalness: 0,
    clearcoat: 0.4,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const token = document.createElement('span');
  token.className = 'mascot-capture-token';
  token.setAttribute('aria-hidden', 'true');
  host.append(token);
  let width = 0,
    height = 0;
  const lost = (event: Event) => {
    event.preventDefault();
    onLost();
  };
  renderer.domElement.addEventListener('webglcontextlost', lost);
  return {
    draw(frame: Frame, origin: Point, baseWidth: number, floor: number) {
      if (width !== innerWidth || height !== innerHeight) {
        width = innerWidth;
        height = innerHeight;
        renderer.setSize(width, height, false);
        camera.right = width;
        camera.bottom = height;
        camera.updateProjectionMatrix();
      }
      host.style.visibility = 'visible';
      const target = { x: frame.target.x * width, y: frame.target.y * height };
      mesh.visible = frame.extension > 0.0001;
      for (let i = 0; i <= rings; i++) {
        const fraction = i / rings,
          t = fraction * frame.extension;
        const p = tonguePoint(origin, target, t, floor),
          ahead = tonguePoint(origin, target, Math.min(1, t + 0.002), floor),
          behind = tonguePoint(origin, target, Math.max(0, t - 0.002), floor);
        const dx = ahead.x - behind.x,
          dy = ahead.y - behind.y,
          length = Math.max(0.001, Math.hypot(dx, dy));
        const profile =
            Math.min(1, 0.42 + fraction * 10) *
            Math.pow(Math.max(0, 1 - fraction * fraction), 0.6),
          half = baseWidth * 0.5 * profile;
        for (let j = 0; j <= sides; j++) {
          const angle = (j / sides) * Math.PI * 2,
            k = (i * (sides + 1) + j) * 3;
          positions[k] = p.x - (dy / length) * Math.cos(angle) * half;
          positions[k + 1] = p.y + (dx / length) * Math.cos(angle) * half;
          positions[k + 2] =
            Math.sin(angle) * half * 0.32 + Math.sin(fraction * Math.PI) * 2;
        }
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.computeVertexNormals();
      renderer.render(scene, camera);
      const tokenPoint = frame.carry
        ? tonguePoint(origin, target, frame.extension, floor)
        : target;
      token.textContent =
        (frame.target.kind === 'file' ? '파일' : '메모') +
        (frame.target.count > 1 ? ' ' + frame.target.count + '개' : '');
      token.style.transform = `translate(${tokenPoint.x}px,${tokenPoint.y}px) translate(-50%,-50%) scale(${frame.carry ? Math.max(0.2, frame.extension) : 1})`;
      token.style.opacity =
        frame.phase === 'closing' ||
        (frame.target.kind === 'text' && !frame.carry)
          ? '0'
          : '1';
      host.dataset.capturePhase = frame.phase;
      host.dataset.captureId = frame.id;
      host.dataset.captureCarry = String(frame.carry);
      host.dataset.captureExtension = String(frame.extension);
      host.dataset.captureTargetX = String(target.x);
      host.dataset.captureTargetY = String(target.y);
      host.dataset.captureOriginX = String(origin.x);
      host.dataset.captureOriginY = String(origin.y);
    },
    clear() {
      host.style.visibility = 'hidden';
      host.dataset.capturePhase = 'idle';
      host.dataset.captureCarry = 'false';
      renderer.clear();
    },
    dispose() {
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      token.remove();
      host.style.visibility = 'hidden';
    },
  };
}
