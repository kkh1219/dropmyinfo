import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import modelUrl from '../../../assets/mascot/export/gecko-22-web.glb?url';
import { GeckoRig } from '../../src/features/mascot/gecko-rig';
import palettes from './palettes.json';
type Palette = (typeof palettes)[number];

/** Review-only pigment approximation; the original GLB and texture stay intact. */
export default function Character({
  palette,
  scenario,
}: {
  palette: Palette;
  scenario: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const apply = useRef<(palette: Palette) => void>(() => {});
  const latestPalette = useRef(palette);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    latestPalette.current = palette;
    apply.current(palette);
  }, [palette]);
  useEffect(() => {
    if (!host.current) return;
    let stopped = false;
    let renderer: THREE.WebGLRenderer | undefined;
    let rig: GeckoRig | undefined;
    let observer: ResizeObserver | undefined;
    let model: THREE.Group | undefined;
    const dispose = () => {
      observer?.disconnect();
      rig?.dispose();
      model?.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const m of Array.isArray(mesh.material)
          ? mesh.material
          : [mesh.material]) {
          for (const value of Object.values(m))
            if (value instanceof THREE.Texture) value.dispose();
          m.dispose();
        }
      });
      renderer?.dispose();
      renderer?.domElement.remove();
    };
    setStatus('loading');
    if (['loading', 'error', 'empty'].includes(scenario)) {
      setStatus(scenario);
      return;
    }
    void (async () => {
      try {
        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          preserveDrawingBuffer: true,
        });
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        // Neutral studio illumination makes palette comparisons consistent across day/night.
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1;
        renderer.domElement.setAttribute('aria-hidden', 'true');
        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
        camera.position.set(0.32, 0.74, 3.5);
        camera.lookAt(0, 0.74, 0);
        scene.add(new THREE.HemisphereLight(0xffffff, 0xdde2ea, 2));
        const key = new THREE.DirectionalLight(0xffffff, 2.2);
        key.position.set(-3, 5, 5);
        scene.add(key);
        const fill = new THREE.DirectionalLight(0xffffff, 1.1);
        fill.position.set(3, 2, -2);
        scene.add(fill);
        const gltf = await new GLTFLoader().loadAsync(modelUrl);
        model = gltf.scene;
        if (stopped) {
          dispose();
          return;
        }
        scene.add(model);
        rig = new GeckoRig(model, gltf);
        rig.stop(true);
        const uniforms = {
          themeBody: { value: new THREE.Color() },
          themeCrest: { value: new THREE.Color() },
          themeBelly: { value: new THREE.Color() },
        };
        model.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const materials = Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material];
          for (const material of materials) {
            if (material.name !== 'BakedMaterial') continue;
            material.onBeforeCompile = (shader) => {
              Object.assign(shader.uniforms, uniforms);
              shader.vertexShader =
                'varying float themeHeight;\n' + shader.vertexShader;
              shader.vertexShader = shader.vertexShader.replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\nthemeHeight = position.y;',
              );
              shader.fragmentShader =
                'varying float themeHeight;\nuniform vec3 themeBody;\nuniform vec3 themeCrest;\nuniform vec3 themeBelly;\n' +
                shader.fragmentShader;
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <map_fragment>',
                `#include <map_fragment>
                vec3 originalPigment = diffuseColor.rgb;
                float gold = smoothstep(0.22, 0.46, (originalPigment.r-originalPigment.b)/max(originalPigment.r,0.01));
                vec3 cream = mix(themeBelly,themeCrest,smoothstep(1.00,1.08,themeHeight));
                vec3 pigment = mix(cream,themeBody,gold);
                pigment = mix(pigment,themeCrest,smoothstep(1.075,1.105,themeHeight));
                float detail = clamp(dot(originalPigment,vec3(.2126,.7152,.0722)) / mix(.77,.60,gold),.28,1.16);
                diffuseColor.rgb = pigment * detail;
              `,
              );
            };
            material.customProgramCacheKey = () => 'seasonal-review-pigment-v1';
          }
        });
        const draw = () => {
          if (!stopped) renderer!.render(scene, camera);
        };
        apply.current = (p) => {
          uniforms.themeBody.value.set(p.body);
          uniforms.themeCrest.value.set(p.crest);
          uniforms.themeBelly.value.set(p.belly);
          if (host.current) host.current.dataset.palette = p.id;
          draw();
        };
        host.current!.prepend(renderer.domElement);
        observer = new ResizeObserver(() => {
          const { width, height } = host.current!.getBoundingClientRect();
          renderer!.setSize(Math.max(width, 1), Math.max(height, 1), false);
          const h = 1.48;
          camera.left = (-h * width) / height / 2;
          camera.right = -camera.left;
          camera.top = h / 2;
          camera.bottom = -h / 2;
          camera.updateProjectionMatrix();
          draw();
        });
        observer.observe(host.current!);
        apply.current(latestPalette.current);
        setStatus('ready');
      } catch {
        if (!stopped) {
          dispose();
          setStatus('error');
        }
      }
    })();
    return () => {
      stopped = true;
      apply.current = () => {};
      dispose();
    };
  }, [scenario, attempt]);
  return (
    <div
      className="character"
      ref={host}
      data-model-state={status}
      role="img"
      aria-label={`${palette.name} 캐릭터 색상 배치 시안`}
    >
      {status !== 'ready' && (
        <div className="model-message" role="status">
          <p>
            {status === 'loading'
              ? '캐릭터를 불러오고 있어요.'
              : status === 'empty'
                ? '표시할 캐릭터가 없어요.'
                : '캐릭터를 불러오지 못했어요.'}
          </p>
          {status !== 'loading' && (
            <button
              onClick={() => {
                location.search = '';
                setAttempt(attempt + 1);
              }}
            >
              다시 불러오기
            </button>
          )}
        </div>
      )}
    </div>
  );
}
