import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Row } from './api';
import { go } from './api';
import { layoutLabels } from './features/space/labels';
import './features/space/space.css';

export default function Space({
  data,
  onSelect,
  selectedId = '',
}: {
  data: Row;
  onSelect: (id: string) => void;
  selectedId?: string;
}) {
  const host = useRef<HTMLDivElement>(null),
    select = useRef(onSelect);
  select.current = onSelect;
  const selected = useRef(selectedId);
  selected.current = selectedId;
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
    const geometry = new THREE.SphereGeometry(5.2, 12, 10);
    const materials: THREE.Material[] = [];
    const labels: {
      dom: HTMLButtonElement;
      position: THREE.Vector3;
      group: boolean;
      id: string;
    }[] = [];
    const label = (
      name: string,
      pos: THREE.Vector3,
      color: string,
      group: boolean,
      click: () => void,
      id: string,
    ) => {
      const dom = document.createElement('button');
      dom.className = group ? 'space-label group' : 'space-label';
      dom.textContent = name;
      dom.title = name;
      dom.style.setProperty('--node-color', color);
      dom.setAttribute('aria-label', (group ? '주제: ' : '자료: ') + name);
      dom.onclick = click;
      el.appendChild(dom);
      labels.push({ dom, position: pos, group, id });
    };
    const positions = new Map<string, THREE.Vector3>();
    for (const node of data.nodes || []) {
      const p = new THREE.Vector3(
        ...(node.position as [number, number, number]),
      );
      if (flat) p.z = 0;
      positions.set(node.id, p);
      const mat = new THREE.MeshBasicMaterial({
        color: node.color,
        transparent: true,
      });
      materials.push(mat);
      const m = new THREE.Mesh(geometry, mat);
      m.position.copy(p);
      m.userData.id = node.id;
      scene.add(m);
      meshes.push(m);
      label(
        node.title,
        p,
        node.color,
        false,
        () => select.current(node.id),
        node.id,
      );
    }
    for (const topic of data.topics || []) {
      if (!topic.count) continue;
      const p = new THREE.Vector3(
        ...(topic.position as [number, number, number]),
      );
      if (flat) p.z = 0;
      label(
        `${topic.name} · ${topic.count}`,
        p,
        topic.color,
        true,
        () => {
          controls.target.copy(p);
          camera.position.copy(p).add(new THREE.Vector3(0, 20, 240));
        },
        'topic:' + topic.id,
      );
    }
    const lines: number[] = [];
    const edges: {
      from: string;
      to: string;
      a: THREE.Vector3;
      b: THREE.Vector3;
    }[] = [];
    const seen = new Set<string>();
    for (const edge of data.relations || []) {
      const a = positions.get(edge.from_id),
        b = positions.get(edge.to_id);
      const key = [edge.from_id, edge.to_id].sort().join(':');
      if (a && b && !seen.has(key)) {
        seen.add(key);
        lines.push(...a.toArray(), ...b.toArray());
        edges.push({ from: edge.from_id, to: edge.to_id, a, b });
      }
    }
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(lines, 3),
    );
    const lineMaterial = new THREE.LineBasicMaterial({
      color: '#78918f',
      opacity: 0.16,
      transparent: true,
    });
    scene.add(new THREE.LineSegments(lineGeometry, lineMaterial));
    const activeGeometry = new THREE.BufferGeometry();
    const activeVertices = new Float32Array(lines.length);
    activeGeometry.setAttribute(
      'position',
      new THREE.BufferAttribute(activeVertices, 3),
    );
    activeGeometry.setDrawRange(0, 0);
    const activeMaterial = new THREE.LineBasicMaterial({
      color: '#c4eee1',
      transparent: true,
      opacity: 0.85,
    });
    scene.add(new THREE.LineSegments(activeGeometry, activeMaterial));
    let lastSelected: string | undefined,
      neighbors = new Set<string>();
    const bounds = new THREE.Box3();
    positions.forEach((p) => bounds.expandByPoint(p));
    let fitted = false;
    const resize = () => {
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
      if (!fitted && !bounds.isEmpty()) {
        const center = bounds.getCenter(new THREE.Vector3()),
          size = bounds.getSize(new THREE.Vector3());
        const distance = Math.max(
          280,
          (Math.max(size.y, size.x / Math.max(0.2, camera.aspect)) /
            (2 * Math.tan(THREE.MathUtils.degToRad(24)))) *
            1.35 +
            size.z,
        );
        controls.target.copy(center);
        camera.position
          .copy(center)
          .add(
            new THREE.Vector3(
              flat ? 0 : distance * 0.12,
              flat ? 0 : distance * 0.08,
              distance,
            ),
          );
        controls.maxDistance = Math.max(1800, distance * 3);
        fitted = true;
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    let frame = 0;
    const vector = new THREE.Vector3();
    const animate = () => {
      frame = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
      const top =
        el.parentElement
          ?.querySelector('.space-toolbar')
          ?.getBoundingClientRect().height || 44;
      const bottom =
        el.parentElement?.querySelector('.space-help')?.getBoundingClientRect()
          .height || 35;
      if (lastSelected !== selected.current) {
        lastSelected = selected.current;
        neighbors = new Set<string>();
        let offset = 0;
        for (const edge of edges)
          if (edge.from === lastSelected || edge.to === lastSelected) {
            neighbors.add(edge.from);
            neighbors.add(edge.to);
            activeVertices.set(
              [...edge.a.toArray(), ...edge.b.toArray()],
              offset,
            );
            offset += 6;
          }
        activeGeometry.setDrawRange(0, offset / 3);
        activeGeometry.attributes.position.needsUpdate = true;
        lineMaterial.opacity = lastSelected ? 0.07 : 0.16;
        for (const mesh of meshes) {
          const related =
            neighbors.has(mesh.userData.id) ||
            mesh.userData.id === lastSelected;
          mesh.scale.setScalar(
            mesh.userData.id === lastSelected ? 1.65 : related ? 1.15 : 1,
          );
          (mesh.material as THREE.MeshBasicMaterial).opacity =
            !lastSelected || related ? 1 : 0.4;
        }
      }
      const projected = labels.map((l) => {
        vector.copy(l.position).project(camera);
        return {
          id: l.id,
          group: l.group,
          x: ((vector.x + 1) * el.clientWidth) / 2,
          y: ((1 - vector.y) * el.clientHeight) / 2,
          z: vector.z,
        };
      });
      const slots = new Map(
        layoutLabels(
          projected,
          { width: el.clientWidth, height: el.clientHeight, top, bottom },
          selected.current,
          neighbors,
        ).map((slot) => [slot.id, slot]),
      );
      for (const l of labels) {
        const slot = slots.get(l.id);
        l.dom.hidden = !slot;
        l.dom.classList.toggle('is-selected', l.id === selected.current);
        l.dom.classList.toggle('is-related', neighbors.has(l.id));
        l.dom.setAttribute('aria-pressed', String(l.id === selected.current));
        if (slot) {
          l.dom.style.width = slot.w + 'px';
          l.dom.style.height = slot.h + 'px';
          l.dom.style.transform = `translate(${slot.x}px,${slot.y}px)`;
        }
      }
      el.dataset.visibleLabels = String(slots.size);
      el.dataset.selectedId = selected.current;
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
      activeGeometry.dispose();
      activeMaterial.dispose();
      renderer.dispose();
      el.replaceChildren();
    };
  }, [data, flat, reset]);
  return (
    <div className="space-wrapper">
      <div className="space-toolbar">
        <span>
          나의 자료 공간 <small>· {data.scope_total || 0}개</small>
          <small className="space-selection-help">
            {selectedId
              ? '선택한 자료의 연결을 강조했어요'
              : '주제별로 모인 자료를 선택해 보세요'}
          </small>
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
