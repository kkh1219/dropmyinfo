import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GeckoRig } from './gecko-rig';
import { GeckoScreenGaze } from './gecko-screen-gaze';
import type { HomeMood } from './home-feedback';
import type { CaptureSignal } from './capture-motion';
import { createHomeCapture } from './home-capture';
import { resolveExpressionMood } from './gecko-expression';
import { createHomeWalk } from './home-walk';
import { HomeSocialMotion } from './home-social';
import { GeckoTheme } from './gecko-theme';
import { paletteFor, readTheme, subscribeTheme } from '../theme/settings';

export function createHomeViewer(
  host: HTMLElement,
  url: string,
  onReady: () => void,
  onError: () => void,
  overlayHost?: HTMLElement,
) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.domElement.setAttribute('aria-hidden', 'true');
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(
    -0.875,
    0.875,
    0.875,
    -0.875,
    0.01,
    100,
  );
  camera.position.set(0, 0.867, 3.5);
  camera.lookAt(0, 0.867, 0);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xdde2ea, 2));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-3, 5, 5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xffffff, 1.1);
  fill.position.set(3, 2, -2);
  scene.add(fill);
  let disposed = false,
    broken = false,
    visible = false,
    paused = false,
    raf = 0,
    idleTimer = 0,
    last = 0,
    rig: GeckoRig | undefined,
    screenGaze: GeckoScreenGaze | undefined,
    root: THREE.Group | undefined,
    capture: ReturnType<typeof createHomeCapture> | undefined,
    walk: ReturnType<typeof createHomeWalk> | undefined,
    mood: HomeMood = 'idle',
    source: 'save' | 'job' = 'save';
  let pigment: GeckoTheme | undefined;
  const updateTheme = () => {
    const p = paletteFor(readTheme());
    pigment?.set(p);
    host.dataset.theme = p.id;
    wake();
  };
  const unsubscribeTheme = subscribeTheme(updateTheme);
  const social = new HomeSocialMotion();
  let away = false,
    greetingPlaying = false;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const release = (object: THREE.Object3D) =>
    object.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]) {
        for (const value of Object.values(material))
          if (value instanceof THREE.Texture) value.dispose();
        material.dispose();
      }
      if ((mesh as THREE.SkinnedMesh).isSkinnedMesh)
        (mesh as THREE.SkinnedMesh).skeleton.dispose();
    });
  const syncGaze = () => {
    if (!rig || !screenGaze) return;
    const sample = screenGaze.sample(host.getBoundingClientRect(), {
      width: innerWidth,
      height: innerHeight,
    });
    const target = paused || reduced.matches ? { x: 0, y: 0 } : sample.target;
    if (rig.gaze) rig.setTarget(target, sample.headTarget);
    host.dataset.gazeHeadTargetX = String(sample.headTarget.x);
    host.dataset.gazeOriginX = String(sample.origin.x);
    host.dataset.gazeOriginY = String(sample.origin.y);
    host.dataset.gazeRadius = String(sample.radius);
    host.dataset.gazeTargetX = String(target.x);
    host.dataset.gazeTargetY = String(target.y);
  };
  const frame = (now: number) => {
    raf = 0;
    if (disposed || broken || !visible || document.hidden) return;
    const elapsed = last ? Math.max(0, (now - last) / 1000) : 0;
    const delta = Math.min(elapsed, 0.05);
    last = now;
    if (rig && rig.reduced !== reduced.matches) apply(false, false);
    const activeInput = document.activeElement as HTMLInputElement | null;
    const typing =
      !!activeInput?.matches(
        'input:not([type=checkbox]),textarea,[contenteditable="true"]',
      ) &&
      (!!activeInput.value?.trim() || activeInput.isContentEditable);
    const editing =
      !!activeInput?.matches('.canvas-entry textarea') &&
      !!activeInput.value?.trim();
    if (greetingPlaying && !rig?.activeClip) greetingPlaying = false;
    const reaction = rig
      ? social.update(elapsed, {
          enabled: !away && !paused && !reduced.matches,
          editing,
          busy:
            !!(
              capture?.active ||
              rig?.activeClip ||
              rig?.mouthActive ||
              walk?.moving
            ) || !['idle', 'saved'].includes(mood),
        })
      : { wave: false, roll: 0 };
    rig?.setCuriousRoll(reaction.roll);
    if (reaction.wave && rig) {
      walk?.interrupt(true);
      rig.play('Wave_Left'); // Character left is screen right in the front view.
      greetingPlaying = true;
      host.dataset.greetingCount = String(
        Number(host.dataset.greetingCount || 0) + 1,
      );
    }
    host.dataset.socialRoll = String(reaction.roll);
    host.dataset.socialInputSeconds = String(social.inputSeconds);
    host.dataset.socialGreeting = String(greetingPlaying);
    walk?.before(
      delta,
      !paused &&
        !reduced.matches &&
        !typing &&
        !away &&
        !capture?.active &&
        !rig?.activeClip &&
        !rig?.mouthActive &&
        ['idle', 'saved'].includes(mood),
    );
    syncGaze();
    capture?.before(delta);
    rig?.setExpressionMood(resolveExpressionMood(mood, capture?.expression));
    rig?.update(delta);
    walk?.after();
    const look = rig?.currentLook;
    host.dataset.gazeLookX = String(look?.x ?? 0);
    host.dataset.gazeLookY = String(look?.y ?? 0);
    host.dataset.gazeHeadLookX = String(rig?.currentHeadLook.x ?? 0);
    host.dataset.ambientBreath = String(rig?.ambientState.breath ?? 0);
    host.dataset.ambientBlink = String(rig?.ambientState.blink ?? 0);
    host.dataset.ambientLids = String(rig?.ambientState.lids ?? 0);
    host.dataset.expressionMood = rig?.expressionState.mood ?? 'idle';
    host.dataset.expressionUpper = String(rig?.expressionState.upper ?? 0);
    host.dataset.expressionLower = String(rig?.expressionState.lower ?? 0);
    host.dataset.expressionSlant = String(rig?.expressionState.slant ?? 0);
    host.dataset.expressionRoll = String(rig?.expressionState.headRoll ?? 0);
    renderer.render(scene, camera);
    capture?.after();
    host.dataset.activeClip =
      rig?.activeClip ||
      (rig?.mouthActive
        ? 'Mouth_Tongue'
        : rig?.tailOn
          ? 'Tail_Orbit_Loop'
          : 'rest');
    host.dataset.renderCount = String(
      Number(host.dataset.renderCount || 0) + 1,
    );
    if (
      (walk?.moving || (capture?.active ? !capture.waiting : rig?.running)) &&
      !paused &&
      !reduced.matches
    )
      raf = requestAnimationFrame(frame);
    else if (rig?.ambientActive && !paused && !reduced.matches)
      idleTimer = window.setTimeout(() => {
        idleTimer = 0;
        raf = requestAnimationFrame(frame);
      }, 1000 / 24);
  };
  const wake = () => {
    clearTimeout(idleTimer);
    idleTimer = 0;
    if (!raf && !disposed && !broken && visible && !document.hidden) {
      raf = requestAnimationFrame(frame);
    }
  };
  const apply = (celebrate = false, redraw = true) => {
    if (!rig) return;
    walk?.interrupt(paused || reduced.matches);
    rig.setAmbient(!paused && !reduced.matches);
    rig.setExpressionMood(
      resolveExpressionMood(mood, capture?.expression),
      paused || reduced.matches || document.hidden,
    );
    if (paused || reduced.matches) capture?.cancel();
    if (capture?.active) {
      if (redraw) wake();
      return;
    }
    greetingPlaying = false;
    rig.stop(paused || reduced.matches);
    rig.reduced = reduced.matches;
    rig.gaze = !paused && !reduced.matches;
    if (!paused && !reduced.matches) {
      if (mood === 'saving' || mood === 'processing') rig.setTail(true);
      else if (mood === 'saved' && celebrate) {
        if (source === 'job') rig.play('Wave_Left');
        else rig.shoot({ x: 0, y: 0 });
      }
    }
    if (redraw) wake();
  };
  const resize = new ResizeObserver(() => {
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    renderer.setSize(rect.width, rect.height, false);
    walk?.measure();
    camera.left = (-0.875 * rect.width) / rect.height;
    camera.right = -camera.left;
    camera.updateProjectionMatrix();
    wake();
  });
  resize.observe(host);
  const visibility = new IntersectionObserver((entries) => {
    visible = entries[0]?.isIntersecting ?? false;
    if (!visible) {
      suspendSocial();
      walk?.interrupt(true);
      capture?.cancel();
      screenGaze?.clear();
      cancelAnimationFrame(raf);
      clearTimeout(idleTimer);
      idleTimer = 0;
      raf = 0;
      last = 0;
    } else wake();
  });
  visibility.observe(host);
  const pageVisibility = () => {
    cancelAnimationFrame(raf);
    clearTimeout(idleTimer);
    idleTimer = 0;
    raf = 0;
    last = 0;
    if (document.hidden) {
      away = true;
      suspendSocial();
    } else returnHome();
    if (document.hidden) screenGaze?.clear();
    if (document.hidden) walk?.interrupt(true);
    if (document.hidden)
      rig?.setExpressionMood(
        resolveExpressionMood(mood, capture?.expression),
        true,
      );
    if (document.hidden) capture?.hide();
    wake();
  };
  const move = (event: PointerEvent) => {
    if (!rig || paused || reduced.matches || !visible) return;
    walk?.interrupt();
    if (event.pointerType !== 'mouse') {
      if (screenGaze?.hasPointer) center();
      return;
    }
    screenGaze?.setPointer(event.clientX, event.clientY);
    wake();
  };
  const center = () => {
    screenGaze?.clear();
    rig?.setTarget({ x: 0, y: 0 });
    wake();
  };
  const lost = (event: Event) => {
    event.preventDefault();
    broken = true;
    walk?.interrupt(true);
    cancelAnimationFrame(raf);
    clearTimeout(idleTimer);
    idleTimer = 0;
    raf = 0;
    onError();
  };
  document.addEventListener('visibilitychange', pageVisibility);
  window.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', center);
  const suspendSocial = () => {
    social.suspend();
    rig?.setCuriousRoll(0);
    if (greetingPlaying && rig?.activeClip === 'Wave_Left') {
      rig.stop();
      rig.gaze = !paused && !reduced.matches;
    }
    greetingPlaying = false;
  };
  const leaveHome = () => {
    away = true;
    suspendSocial();
    walk?.interrupt(true);
    center();
  };
  const returnHome = () => {
    if (!away || document.hidden) return;
    away = false;
    social.requestGreeting();
    walk?.interrupt();
    last = 0;
    wake();
  };
  window.addEventListener('blur', leaveHome);
  window.addEventListener('focus', returnHome);
  const reproject = () => {
    walk?.measure();
    if (screenGaze?.hasPointer || capture?.active) wake();
  };
  window.addEventListener('resize', reproject);
  window.addEventListener('scroll', reproject, {
    capture: true,
    passive: true,
  });
  const motionChanged = () => {
    if (reduced.matches) screenGaze?.clear();
    apply();
  };
  const interact = () => {
    walk?.interrupt();
    wake();
  };
  window.addEventListener('pointerdown', interact, { passive: true });
  window.addEventListener('keydown', interact);
  window.addEventListener('input', interact);
  window.addEventListener('dragover', interact);
  reduced.addEventListener('change', motionChanged);
  renderer.domElement.addEventListener('webglcontextlost', lost);
  void new GLTFLoader()
    .register((parser) => {
      // Embedded GLB images use img-src blob:, already allowed by our CSP.
      // ImageBitmapLoader fetches blob: through connect-src instead.
      parser.textureLoader = new THREE.TextureLoader(
        parser.options.manager,
      ).setCrossOrigin('anonymous');
      return { name: 'Gecko_Embedded_Image_Loader' };
    })
    .loadAsync(url)
    .then((gltf) => {
      if (disposed) {
        release(gltf.scene);
        return;
      }
      root = gltf.scene;
      scene.add(root);
      rig = new GeckoRig(root, gltf);
      pigment = new GeckoTheme(root, rig);
      updateTheme();
      walk = createHomeWalk(root, rig, host);
      screenGaze = new GeckoScreenGaze(root, rig.bones, camera);
      if (overlayHost)
        capture = createHomeCapture(
          root,
          rig,
          camera,
          host,
          overlayHost,
          wake,
          () => {
            if (!rig) return;
            rig.gaze = !paused && !reduced.matches;
            if (
              !paused &&
              !reduced.matches &&
              ['saving', 'processing'].includes(mood)
            )
              rig.setTail(true);
          },
        );
      apply();
      onReady();
    })
    .catch(() => {
      if (!disposed) onError();
    });
  return {
    setCapture(signal?: CaptureSignal) {
      if (signal) {
        rig?.setCuriousRoll(0);
        walk?.interrupt();
        capture?.receive(
          signal,
          !paused && !reduced.matches && visible && !document.hidden,
        );
      }
    },
    setMood(next: HomeMood, origin: 'save' | 'job', celebrate = true) {
      if (next === mood && next !== 'saved') {
        source = origin;
        return;
      }
      mood = next;
      source = origin;
      if (celebrate && next === 'saved' && origin === 'job')
        social.acknowledgeGreeting();
      apply(celebrate);
      if (next === 'saved' && !celebrate) rig?.setExpressionMood('saved', true);
    },
    setPaused(value: boolean) {
      paused = value;
      apply();
    },
    dispose() {
      disposed = true;
      unsubscribeTheme();
      cancelAnimationFrame(raf);
      clearTimeout(idleTimer);
      idleTimer = 0;
      resize.disconnect();
      visibility.disconnect();
      document.removeEventListener('visibilitychange', pageVisibility);
      window.removeEventListener('pointerdown', interact);
      window.removeEventListener('keydown', interact);
      window.removeEventListener('input', interact);
      window.removeEventListener('dragover', interact);
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', center);
      window.removeEventListener('blur', leaveHome);
      window.removeEventListener('focus', returnHome);
      window.removeEventListener('resize', reproject);
      window.removeEventListener('scroll', reproject, true);
      reduced.removeEventListener('change', motionChanged);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      capture?.dispose();
      walk?.dispose();
      rig?.dispose();
      if (root) release(root);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
