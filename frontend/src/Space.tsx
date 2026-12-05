import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Row } from './api';
import { go } from './api';

export default function Space({
  data,
  onSelect,
}: {
  data: Row;
  onSelect: (id: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null),
    select = useRef(onSelect);
  select.current = onSelect;
  const [fallback, setFallback] = useState(false),
    [flat, setFlat] = useState(false),
    [reset, setReset] = useState(0);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      setFallback(true);
      return;
    }
    setFallback(false);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor('#14202a');
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2('#14202a', 0.00085);
    const camera = new THREE.PerspectiveCamera(48, 1, 1, 5000);
    camera.position.set(flat ? 0 : 180, flat ? 0 : 130, 800);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.minDistance = 35;
    controls.maxDistance = 1800;
    controls.enableRotate = !flat;
    controls.enablePan = true;
    controls.target.set(0, 0, 0);
    const meshes: THREE.Mesh[] = [];
    const geometry = new THREE.SphereGeometry(4, 12, 10);
    const materials: THREE.Material[] = [];
    const labels: {
      dom: HTMLButtonElement;
      position: THREE.Vector3;
      group: boolean;
    }[] = [];
    const label = (
      name: string,
      pos: THREE.Vector3,
      color: string,
      group: boolean,
      click: () => void,
    ) => {
      const dom = document.createElement('button');
      dom.className = group ? 'space-label group' : 'space-label';
      dom.textContent = name;
      dom.style.color = color;
      dom.onclick = click;
      el.appendChild(dom);
      labels.push({ dom, position: pos, group });
    };
    const positions = new Map<string, THREE.Vector3>();
    for (const node of data.nodes || []) {
      const p = new THREE.Vector3(
        ...(node.position as [number, number, number]),
      );
      if (flat) p.z = 0;
      positions.set(node.id, p);
      const mat = new THREE.MeshBasicMaterial({ color: node.color });
      materials.push(mat);
      const m = new THREE.Mesh(geometry, mat);
      m.position.copy(p);
      m.userData.id = node.id;
      scene.add(m);
      meshes.push(m);
      label(node.title, p, '#d4dfe4', false, () => select.current(node.id));
    }
    for (const topic of data.topics || []) {
      if (!topic.count) continue;
      const p = new THREE.Vector3(
        ...(topic.position as [number, number, number]),
      );
      if (flat) p.z = 0;
      label(`${topic.name} · ${topic.count}`, p, topic.color, true, () => {
        controls.target.copy(p);
        camera.position.copy(p).add(new THREE.Vector3(0, 20, 240));
      });
    }
    const lines: number[] = [];
    for (const edge of data.relations || []) {
      const a = positions.get(edge.from_id),
        b = positions.get(edge.to_id);
      if (a && b) lines.push(...a.toArray(), ...b.toArray());
    }
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(lines, 3),
    );
    const lineMaterial = new THREE.LineBasicMaterial({
      color: '#547f79',
      opacity: 0.3,
      transparent: true,
    });
    scene.add(new THREE.LineSegments(lineGeometry, lineMaterial));
    const stars = new Float32Array(1800);
    let seed = 42;
    for (let i = 0; i < stars.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      stars[i] = (seed / 4294967296 - 0.5) * 2200;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(stars, 3));
    const starMaterial = new THREE.PointsMaterial({
      size: 1,
      color: '#5d7684',
      opacity: 0.55,
      transparent: true,
    });
    scene.add(new THREE.Points(starGeometry, starMaterial));
    const observer = new ResizeObserver(() => {
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    });
    observer.observe(el);
    let frame = 0;
    const vector = new THREE.Vector3();
    const animate = () => {
      frame = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
      const occupied: { x: number; y: number; w: number; h: number }[] = [];
      const top =
        el.parentElement
          ?.querySelector('.space-toolbar')
          ?.getBoundingClientRect().height || 44;
      const bottom =
        el.parentElement?.querySelector('.space-help')?.getBoundingClientRect()
          .height || 35;
      for (const l of [...labels].sort(
        (a, b) => Number(b.group) - Number(a.group),
      )) {
        vector.copy(l.position).project(camera);
        const x = ((vector.x + 1) * el.clientWidth) / 2,
          y = ((1 - vector.y) * el.clientHeight) / 2;
        const w = l.group ? 140 : 150,
          h = 44;
        const visible =
          vector.z < 1 &&
          vector.z > -1 &&
          x > w / 2 + 8 &&
          x < el.clientWidth - w / 2 - 8 &&
          y > top + h / 2 + 8 &&
          y < el.clientHeight - bottom - h / 2 - 20 &&
          !occupied.some(
            (r) =>
              Math.abs(x - r.x) < (w + r.w) / 2 &&
              Math.abs(y - r.y) < (h + r.h) / 2,
          );
        l.dom.hidden = !visible;
        if (visible) {
          l.dom.style.transform = `translate(${x - w / 2}px,${y - h / 2}px)`;
          occupied.push({ x, y, w, h });
        }
      }
    };
    animate();
    const ray = new THREE.Raycaster(),
      pointer = new THREE.Vector2();
    let down = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const rect = el.getBoundingClientRect();
      pointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        (-(e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(meshes)[0];
      if (hit) select.current(hit.object.userData.id);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      geometry.dispose();
      materials.forEach((m) => m.dispose());
      lineGeometry.dispose();
      lineMaterial.dispose();
      starGeometry.dispose();
      starMaterial.dispose();
      renderer.dispose();
      el.replaceChildren();
    };
  }, [data, flat, reset]);
  return (
    <div className="space-wrapper">
      <div className="space-toolbar">
        <span>
          나의 자료 공간 <small>· {data.scope_total || 0}개</small>
        </span>
        <div className="row">
          <button onClick={() => setFlat(!flat)}>
            {flat ? '3D로 보기' : '2D로 보기'}
          </button>
          <button onClick={() => setReset((x) => x + 1)}>시점 초기화</button>
        </div>
      </div>
      <div ref={host} className="space-canvas" aria-label="자료 관계 3D 공간" />
      {fallback && (
        <div className="space-fallback">
          이 기기에서는 3D를 표시할 수 없습니다. 아래 목록으로 탐색하세요.
        </div>
      )}
      <div className="space-help">
        <span className="mouse-help">
          드래그 회전 · 휠 확대 · 우클릭 이동 · 점 또는 제목 선택
        </span>
        <span className="touch-help">
          한 손가락 회전 · 두 손가락 확대·이동 · 제목 선택
        </span>
      </div>
      {data.omitted > 0 && (
        <div className="notice">
          현재 {data.nodes.length}개 표시 · {data.omitted}개는 목록에서 찾을 수
          있습니다.
        </div>
      )}
      {!data.total && (
        <button className="space-empty" onClick={() => go('/capture')}>
          첫 자료를 넣으면 나만의 공간이 생깁니다. ↗
        </button>
      )}
    </div>
  );
}
