import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import modelUrl from '../../../assets/mascot/export/gecko-22-web.glb?url';
import posterUrl from '../../../docs/history/evidence/gecko-web-export/web-neutral.png?url';
import { GeckoRig } from '../../src/features/mascot/gecko-rig';
import { GeckoScreenGaze } from '../../src/features/mascot/gecko-screen-gaze';
import {
  pointerTarget,
  type Target,
} from '../../src/features/mascot/gecko-motion';

const host = document.getElementById('model-host')!;
const status = document.getElementById('model-status')!;
const placeholder = document.getElementById('gecko-placeholder')!;
const targetMark = document.getElementById('gecko-target')!;
const buttons = [
  ...document.querySelectorAll<HTMLButtonElement>('#gecko-controls button'),
];
const button = (id: string) =>
  document.getElementById('gecko-' + id) as HTMLButtonElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const scenario = new URLSearchParams(location.search).get('state');
document.getElementById('legacy-controls')!.hidden = true;
document.getElementById('gecko-controls')!.hidden = false;
document.querySelector('header strong')!.textContent =
  '최신 캐릭터 동작 확인 · 시안';
document.title = 'dropmyinfo · 최신 캐릭터 확인';
host.tabIndex = 0;
host.setAttribute('aria-describedby', 'gecko-help');
host.setAttribute(
  'aria-keyshortcuts',
  'ArrowUp ArrowDown ArrowLeft ArrowRight Enter',
);
button('retry').onclick = () => {
  const url = new URL(location.href);
  url.searchParams.delete('state');
  location.href = url.href;
};

function showState(state: string, message: string) {
  document.documentElement.dataset.modelReady = state;
  status.textContent = message;
  placeholder.hidden = state === 'true';
  placeholder.replaceChildren();
  if (state !== 'true') {
    const image = new Image();
    image.src = posterUrl;
    image.alt = '';
    placeholder.append(image);
    const p = document.createElement('p');
    p.textContent = message;
    placeholder.append(p);
  }
  button('retry').hidden = !['error', 'empty'].includes(state);
}
showState('loading', '캐릭터를 준비하고 있어요.');
if (['empty', 'error', 'loading'].includes(scenario || '')) {
  showState(
    scenario!,
    scenario === 'empty'
      ? '선택한 캐릭터가 없어요. 다시 불러와 주세요.'
      : scenario === 'error'
        ? '캐릭터를 표시하지 못했어요. 다시 불러와 주세요.'
        : '캐릭터를 준비하고 있어요.',
  );
} else {
  let renderer: THREE.WebGLRenderer | undefined;
  try {
    renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    host.prepend(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
    scene.add(new THREE.HemisphereLight(0xf3f8ff, 0xd6c5a8, 2.1));
    const key = new THREE.DirectionalLight(0xfff2de, 2.5);
    key.position.set(-3, 5, 5);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 1.1);
    fill.position.set(3, 2, -2);
    scene.add(fill);
    const gltf = await new GLTFLoader().loadAsync(modelUrl);
    const root = gltf.scene;
    scene.add(root);
    const rig = new GeckoRig(root, gltf);
    const screenGaze = new GeckoScreenGaze(root, rig.bones, camera);
    rig.reduced = reduced.matches;
    let raf = 0,
      last = performance.now(),
      frames = 0,
      aiming = false,
      view = 'front';
    let pointer: Target = { x: 0, y: 0 };
    let pointerGaze = false;
    let announcedClip: string | null = null;
    const clipLabels: Record<string, string> = Object.fromEntries(
      [
        ...document.querySelectorAll<HTMLButtonElement>('[data-gecko-clip]'),
      ].map((b) => [b.dataset.geckoClip!, b.textContent!.trim()]),
    );
    const draw = () => {
      renderer!.render(scene, camera);
      frames++;
      host.dataset.renderCount = String(frames);
    };
    const syncGaze = () => {
      const sample = screenGaze.sample(host.getBoundingClientRect(), {
        width: innerWidth,
        height: innerHeight,
      });
      if (pointerGaze && rig.gaze)
        rig.setTarget(sample.target, sample.headTarget);
      host.dataset.gazeOriginX = String(sample.origin.x);
      host.dataset.gazeOriginY = String(sample.origin.y);
      host.dataset.gazeRadius = String(sample.radius);
    };
    const sync = () => {
      button('gaze').setAttribute('aria-pressed', String(rig.gaze));
      button('tail').setAttribute('aria-pressed', String(rig.tailOn));
      button('aim').setAttribute('aria-pressed', String(aiming));
      button('tongue').textContent = rig.reduced ? '입·혀 자세' : '혀 내밀기';
      const activeClip = rig.activeClip;
      host.dataset.activeClip =
        activeClip ??
        (rig.shooting
          ? 'Mouth_Tongue'
          : rig.tailOn
            ? 'Tail_Orbit_Loop'
            : 'rest');
      host.dataset.reducedMotion = String(rig.reduced);
      document
        .querySelectorAll<HTMLButtonElement>('[data-gecko-clip]')
        .forEach((b) =>
          b.setAttribute(
            'aria-pressed',
            String(b.dataset.geckoClip === activeClip),
          ),
        );
      if (activeClip !== announcedClip) {
        if (activeClip)
          status.textContent = rig.reduced
            ? `동작 줄이기: ${clipLabels[activeClip]}의 대표 자세를 보고 있어요.`
            : `${clipLabels[activeClip]} 동작을 재생하고 있어요.`;
        else if (announcedClip && !rig.mouthActive)
          status.textContent =
            '포즈 점검을 마쳤어요. 다른 동작을 선택해 보세요.';
        announcedClip = activeClip;
      }
      host.setAttribute(
        'aria-label',
        aiming
          ? '혀 목표 영역. 방향키로 이동하고 Enter로 내밀기'
          : '최신 캐릭터. 방향키로 시선을 옮길 수 있어요',
      );
    };
    const animate = (now: number) => {
      raf = 0;
      if (document.hidden) return;
      syncGaze();
      rig.update(Math.min((now - last) / 1000, 0.05));
      last = now;
      draw();
      sync();
      if (rig.running) raf = requestAnimationFrame(animate);
      if (!rig.shooting) mark();
    };
    const wake = () => {
      if (document.hidden) return;
      if (rig.reduced) {
        syncGaze();
        rig.update(0);
        draw();
        sync();
      } else if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(animate);
      }
    };
    const setView = (name: string) => {
      view = name;
      camera.position.set(
        name === 'side' ? 3 : 0,
        0.75,
        name === 'front' ? 3.5 : name === 'back' ? -3.5 : 0.15,
      );
      camera.lookAt(0, 0.72, 0);
      document
        .querySelectorAll<HTMLButtonElement>('[data-gecko-view]')
        .forEach((b) =>
          b.setAttribute('aria-pressed', String(b.dataset.geckoView === name)),
        );
      draw();
    };
    const resize = new ResizeObserver(() => {
      const { width, height } = host.getBoundingClientRect();
      renderer!.setSize(Math.max(1, width), Math.max(1, height), false);
      const h = 1.75;
      camera.left = (-h * width) / height / 2;
      camera.right = -camera.left;
      camera.top = h / 2;
      camera.bottom = -h / 2;
      camera.updateProjectionMatrix();
      syncGaze();
      draw();
      if (pointerGaze && rig.gaze) wake();
    });
    resize.observe(host);
    setView('front');
    const mark = () => {
      if (rig.shooting) return;
      targetMark.style.left = `${(pointer.x + 1) * 50}%`;
      targetMark.style.top = `${(1 - pointer.y) * 50}%`;
      targetMark.hidden = !aiming && !rig.shooting;
    };
    const move = (event: PointerEvent) => {
      pointer = pointerTarget(
        event.clientX,
        event.clientY,
        host.getBoundingClientRect(),
      );
      pointerGaze = event.pointerType === 'mouse';
      if (pointerGaze) {
        screenGaze.setPointer(event.clientX, event.clientY);
        syncGaze();
      } else {
        screenGaze.clear();
        rig.setTarget(pointer);
      }
      if (!rig.shooting) mark();
      if (rig.gaze) wake();
    };
    const shoot = () => {
      if (view !== 'front') setView('front');
      if (rig.shoot(pointer)) {
        status.textContent = rig.reduced
          ? '동작 줄이기: 선택한 방향의 입·혀 정지 자세예요.'
          : '선택한 방향으로 혀를 내밀고 돌아와요.';
        wake();
      }
    };
    host.addEventListener('pointermove', move);
    host.addEventListener('pointerleave', () => {
      pointerGaze = false;
      screenGaze.clear();
      pointer = { x: 0, y: 0 };
      rig.setTarget(pointer);
      if (!rig.shooting) mark();
      wake();
    });
    let down: { x: number; y: number } | undefined;
    host.addEventListener('pointerdown', (event) => {
      down = { x: event.clientX, y: event.clientY };
      move(event);
    });
    host.addEventListener('pointerup', (event) => {
      if (
        aiming &&
        down &&
        Math.hypot(event.clientX - down.x, event.clientY - down.y) < 8
      ) {
        move(event);
        shoot();
      }
      down = undefined;
    });
    host.addEventListener('pointercancel', () => {
      down = undefined;
    });
    host.addEventListener('keydown', (event) => {
      const arrows: Record<string, [number, number]> = {
        ArrowLeft: [-0.15, 0],
        ArrowRight: [0.15, 0],
        ArrowUp: [0, 0.15],
        ArrowDown: [0, -0.15],
      };
      if (arrows[event.key]) {
        event.preventDefault();
        pointerGaze = false;
        screenGaze.clear();
        const [x, y] = arrows[event.key];
        pointer = {
          x: Math.max(-1, Math.min(1, pointer.x + x)),
          y: Math.max(-1, Math.min(1, pointer.y + y)),
        };
        rig.gaze = true;
        rig.setTarget(pointer);
        if (view !== 'front') setView('front');
        mark();
        wake();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        shoot();
      } else if (event.key === 'Escape') {
        rig.stop();
        aiming = false;
        targetMark.hidden = true;
        wake();
      }
    });
    button('gaze').onclick = () => {
      rig.gaze = !rig.gaze;
      if (view !== 'front') setView('front');
      wake();
      sync();
      status.textContent = rig.gaze
        ? '시선 따라가기를 켰어요. 캐릭터 위에서 마우스를 움직여 보세요.'
        : '시선 따라가기를 껐어요.';
    };
    button('aim').onclick = () => {
      aiming = !aiming;
      if (view !== 'front') setView('front');
      mark();
      sync();
      status.textContent = aiming
        ? '혀 조준을 켰어요. 캐릭터 영역을 클릭하거나 탭해 주세요.'
        : '혀 조준을 껐어요.';
    };
    button('tongue').onclick = shoot;
    button('tail').onclick = () => {
      rig.setTail(!rig.tailOn);
      wake();
      sync();
      status.textContent = rig.tailOn
        ? rig.reduced
          ? '동작 줄이기: 꼬리의 대표 자세를 보고 있어요.'
          : '꼬리를 반복해서 흔들고 있어요.'
        : '꼬리 반복을 멈췄어요.';
    };
    button('stop').onclick = () => {
      rig.stop();
      aiming = false;
      targetMark.hidden = true;
      cancelAnimationFrame(raf);
      raf = 0;
      draw();
      sync();
      wake();
      status.textContent = '모든 동작을 멈췄어요.';
    };
    document.querySelectorAll<HTMLButtonElement>('[data-gecko-view]').forEach(
      (b) =>
        (b.onclick = () => {
          rig.stop();
          aiming = false;
          targetMark.hidden = true;
          sync();
          setView(b.dataset.geckoView!);
          wake();
          status.textContent = `${b.textContent!.trim()}에서 캐릭터를 보고 있어요.`;
        }),
    );
    document.querySelectorAll<HTMLButtonElement>('[data-gecko-clip]').forEach(
      (b) =>
        (b.onclick = () => {
          rig.play(b.dataset.geckoClip!);
          wake();
          sync();
        }),
    );
    const mediaChange = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      rig.setReduced(reduced.matches);
      wake();
      sync();
      status.textContent = rig.reduced
        ? '동작 줄이기: 버튼으로 정지 자세를 확인할 수 있어요.'
        : '자동 동작을 멈췄어요. 원하는 동작을 다시 선택해 주세요.';
    };
    reduced.addEventListener('change', mediaChange);
    const visibility = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = performance.now();
      if (document.hidden) {
        screenGaze.clear();
        pointerGaze = false;
        rig.setTarget({ x: 0, y: 0 });
      }
      if (!document.hidden) wake();
    };
    document.addEventListener('visibilitychange', visibility);
    const reproject = () => {
      if (pointerGaze && rig.gaze) wake();
    };
    window.addEventListener('scroll', reproject, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', reproject);
    renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      rig.stop();
      cancelAnimationFrame(raf);
      buttons.forEach((b) => (b.disabled = true));
      showState('error', '캐릭터 화면이 중단됐어요. 다시 불러와 주세요.');
    });
    window.addEventListener(
      'pagehide',
      () => {
        cancelAnimationFrame(raf);
        resize.disconnect();
        reduced.removeEventListener('change', mediaChange);
        document.removeEventListener('visibilitychange', visibility);
        window.removeEventListener('scroll', reproject, true);
        window.removeEventListener('resize', reproject);
        rig.dispose();
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.geometry.dispose();
            for (const material of Array.isArray(mesh.material)
              ? mesh.material
              : [mesh.material]) {
              for (const value of Object.values(material))
                if (value instanceof THREE.Texture) value.dispose();
              material.dispose();
            }
          }
        });
        renderer!.dispose();
      },
      { once: true },
    );
    const win = window as typeof window & { geckoReview?: object };
    win.geckoReview = {
      inspect: () => ({
        ...rig.inspect(),
        frames,
        view,
        aiming,
        visible: !document.hidden,
      }),
      png: () => {
        draw();
        return renderer!.domElement.toDataURL('image/png');
      },
      sample: (clip: string, seconds: number) => {
        const reducedSetting = rig.reduced;
        rig.stop();
        rig.reduced = true;
        rig.play(clip);
        const action = rig.mixer.existingAction(rig.clips.get(clip)!);
        if (action) {
          action.time = seconds;
          action.paused = true;
        }
        rig.update(0);
        draw();
        rig.reduced = reducedSetting;
        return rig.inspect();
      },
    };
    buttons.forEach((b) => (b.disabled = false));
    sync();
    draw();
    showState(
      'true',
      rig.reduced
        ? '동작 줄이기: 정지 자세로 확인하고 있어요.'
        : '최신 모델을 불러왔어요. 시선이나 동작을 선택해 보세요.',
    );
    if (scenario === 'long')
      status.textContent +=
        ' 긴 안내도 작은 화면 안에서 줄을 바꾸어 표시합니다.'.repeat(15);
  } catch (error) {
    renderer?.dispose();
    renderer?.domElement.remove();
    showState('error', '캐릭터를 표시하지 못했어요. 다시 불러와 주세요.');
    console.error(error);
  }
}
