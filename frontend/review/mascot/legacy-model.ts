/* Local review/rendering utility; not imported by the production application. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import originalUrl from '../../../assets/mascot/source/mascot-original.glb?url';
import rigUrl from '../../../assets/mascot/export/mascot-rig.glb?url';
import articulatedUrl from '../../../assets/mascot/export/mascot-articulated.glb?url';
import { gazeAngles, tongueMotion } from '../../src/features/mascot/motion';
const params = new URLSearchParams(location.search);
const articulated = params.get('asset') === 'articulated';
const rigged = articulated || params.get('asset') === 'rig';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const host = document.getElementById('model-host')!;
const status = document.getElementById('model-status')!;
const size = 680;
const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: true,
});
renderer.setSize(size, size);
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.append(renderer.domElement);
renderer.domElement.setAttribute(
  'aria-label',
  articulated
    ? '동작용 3D 캐릭터 작업본'
    : rigged
      ? '기본 관절 3D 캐릭터'
      : '원본 3D 캐릭터',
);
const camera = new THREE.OrthographicCamera(-1.2, 1.2, 1.2, -1.2, 0.01, 100);
camera.position.set(0, 1.2, 6);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0);
controls.enableDamping = false;
controls.minZoom = 0.5;
controls.maxZoom = 3;
controls.update();
scene.add(new THREE.HemisphereLight(0xf3f8ff, 0xd6c5a8, 2.2));
const key = new THREE.DirectionalLight(0xfff2de, 3.0);
key.position.set(-3, 5, 5);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
key.shadow.camera.left = key.shadow.camera.bottom = -3;
key.shadow.camera.right = key.shadow.camera.top = 3;
key.shadow.normalBias = 0.025;
scene.add(key);
const fill = new THREE.DirectionalLight(0xffffff, 1.2);
fill.position.set(3, 2, -2);
scene.add(fill);
const plane = new THREE.Mesh(
  new THREE.PlaneGeometry(8, 8),
  new THREE.ShadowMaterial({ opacity: 0.13 }),
);
plane.rotation.x = -Math.PI / 2;
plane.position.y = -0.01;
plane.receiveShadow = true;
scene.add(plane);
const pivot = new THREE.Group();
scene.add(pivot);
const draw = () => renderer.render(scene, camera);
controls.addEventListener('change', draw);
const resize = new ResizeObserver(() => {
  const side = Math.max(1, Math.min(host.clientWidth, host.clientHeight, 680));
  renderer.setSize(side, side);
  draw();
});
resize.observe(host);
const scenario = params.get('state');
if (['empty', 'error', 'loading'].includes(scenario || '')) {
  document.documentElement.dataset.modelReady = scenario!;
  status.textContent =
    scenario === 'empty'
      ? '선택한 모델이 없습니다. 위에서 관절 모델을 선택하세요.'
      : scenario === 'error'
        ? '모델을 표시하지 못했습니다. 원본 파일은 보존되어 있습니다.'
        : '실제 모델을 불러오고 있습니다. 자료 저장·AI 사용은 없습니다.';
} else
  try {
    const gltf = await new GLTFLoader().loadAsync(
      articulated ? articulatedUrl : rigged ? rigUrl : originalUrl,
    );
    const root = gltf.scene;
    root.rotation.x = 0;
    root.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(root);
    root.scale.multiplyScalar(2 / box.getSize(new THREE.Vector3()).y);
    root.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(root);
    const center = box.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -box.min.y, -center.z);
    root.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) {
        const mesh = object as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = false;
      }
    });
    pivot.add(root);
    pivot.rotation.y = -0.12;
    const bones = new Map<string, THREE.Bone>();
    const rests = new Map<THREE.Bone, THREE.Quaternion>();
    const restScales = new Map<THREE.Bone, THREE.Vector3>();
    root.traverse((object) => {
      if ((object as THREE.Bone).isBone) {
        const b = object as THREE.Bone;
        bones.set(b.userData.name || b.name, b);
        rests.set(b, b.quaternion.clone());
        restScales.set(b, b.scale.clone());
      }
    });
    type Motion =
      | 'rest'
      | 'idle'
      | 'head'
      | 'tail'
      | 'jaw'
      | 'eyes'
      | 'arms'
      | 'spin'
      | 'tongue'
      | 'gaze';
    let motion: Motion = 'rest',
      frame = 0,
      last = 0;
    const pose = (mode: Motion, time: number) => {
      for (const [bone, q] of rests) {
        bone.quaternion.copy(q);
        bone.scale.copy(restScales.get(bone)!);
      }
      const rotate = (name: string, axis: THREE.Vector3, angle: number) => {
        const b = bones.get(name);
        if (b)
          b.quaternion.multiply(
            new THREE.Quaternion().setFromAxisAngle(axis, angle),
          );
      };
      const x = new THREE.Vector3(1, 0, 0),
        y = new THREE.Vector3(0, 1, 0),
        z = new THREE.Vector3(0, 0, 1);
      if (mode === 'idle') {
        rotate('body', x, Math.sin(time * 2.3) * 0.014);
        rotate('neck', x, -Math.sin(time * 2.3) * 0.01);
      }
      if (mode === 'head') rotate('head', y, Math.sin(time * 2) * 0.18);
      if (mode === 'tail') {
        rotate('tail.01', y, Math.sin(time * 5) * 0.25);
        rotate('tail.02', y, Math.sin(time * 5 - 0.3) * 0.12);
      }
      if (mode === 'jaw') rotate('jaw', x, (1 + Math.sin(time * 4)) * 0.14);
      if (mode === 'eyes' || mode === 'gaze') {
        const look =
          mode === 'gaze'
            ? pointer
            : gazeAngles(Math.sin(time * 3), Math.cos(time * 3));
        for (const name of ['eye.L', 'eye.R']) {
          rotate(name, z, look.yaw * 0.65);
          rotate(name, x, look.pitch * 0.65);
        }
      }
      if (mode === 'arms') {
        rotate('arm.L', x, Math.sin(time * 4) * 0.1);
        rotate('arm.R', x, -Math.sin(time * 4) * 0.1);
        rotate('arm.L', z, -Math.sin(time * 4) * 0.1);
        rotate('arm.R', z, Math.sin(time * 4) * 0.1);
      }
      if (mode === 'spin') rotate('tail.spin', y, time * 8);
      if (mode === 'tongue') {
        const sample = tongueMotion(time % 1.6);
        rotate('jaw', x, sample.jaw);
        const tongue = bones.get('tongue.extend');
        if (tongue) tongue.scale.y *= 1 + sample.extension * 18;
      }
      root.updateMatrixWorld(true);
    };
    let pointer = gazeAngles(0, 0);
    renderer.domElement.addEventListener('pointermove', (event) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer = gazeAngles(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        ((event.clientY - rect.top) / rect.height) * 2 - 1,
      );
      if (motion === 'gaze' && reduced.matches) {
        pose('gaze', 0);
        draw();
      }
    });
    const animate = (now: number) => {
      if (motion === 'rest' || document.hidden) return;
      if (now - last >= 1000 / (motion === 'tongue' ? 60 : 30)) {
        pose(motion, now / 1000);
        draw();
        last = now;
      }
      frame = requestAnimationFrame(animate);
    };
    const choose = (mode: Motion) => {
      cancelAnimationFrame(frame);
      motion = mode;
      pose('rest', 0);
      draw();
      document.documentElement.dataset.motion = mode;
      document
        .querySelectorAll<HTMLButtonElement>('[data-motion]')
        .forEach((b) =>
          b.setAttribute('aria-pressed', String(b.dataset.motion === mode)),
        );
      if (mode !== 'rest') {
        if (reduced.matches) {
          pose(mode, 0.16);
          draw();
        } else frame = requestAnimationFrame(animate);
      }
    };
    reduced.addEventListener('change', () => choose(motion));
    if (rigged) {
      document
        .querySelectorAll<HTMLButtonElement>('[data-motion]')
        .forEach((button) => {
          if (button.dataset.articulation && !articulated) return;
          button.disabled = false;
          button.onclick = () => choose(button.dataset.motion as Motion);
        });
    }
    document.addEventListener('visibilitychange', () => {
      cancelAnimationFrame(frame);
      if (!document.hidden && motion !== 'rest' && !reduced.matches)
        frame = requestAnimationFrame(animate);
    });
    window.addEventListener('pagehide', () => {
      cancelAnimationFrame(frame);
      controls.dispose();
      resize.disconnect();
      renderer.dispose();
    });
    const win = window as typeof window & {
      mascotRenderer?: {
        setView: (yaw: number) => void;
        png: () => string;
        setPose: (mode: Motion, time: number) => void;
        boneCount: number;
      };
    };
    win.mascotRenderer = {
      setView(yaw) {
        pivot.rotation.y = yaw;
        draw();
      },
      boneCount: bones.size,
      setPose(mode, time) {
        choose('rest');
        pose(mode, time);
        draw();
      },
      png() {
        draw();
        return renderer.domElement.toDataURL('image/png');
      },
    };
    draw();
    document.documentElement.dataset.modelReady = 'true';
    status.textContent = articulated
      ? '움직임 보완 작업본 · 입/눈/팔/혀/꼬리 시험 · 실제 저장·AI 분석과 연결하지 않은 시안입니다.'
      : rigged
        ? 'Blender에서 만든 10개 관절 · 머리/몸/꼬리 시험 · 자료 저장·AI 사용 없음'
        : '원본 정지 모델 · 뼈대 없음 · 드래그해서 회전 · 자료 저장·AI 사용 없음';
    if (scenario === 'long')
      status.textContent +=
        ' 긴 안내 문구의 줄바꿈과 화면 크기를 확인합니다.'.repeat(12);
  } catch (error) {
    document.documentElement.dataset.modelReady = 'error';
    status.textContent =
      '모델을 표시하지 못했습니다. 원본 파일은 보존되어 있습니다.';
    console.error(error);
  }
