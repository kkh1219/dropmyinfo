import * as THREE from 'three';
import { lidExpression, NEUTRAL_FACE, type FacePose } from './gecko-expression';

const ease = (v: number) => {
  const t = THREE.MathUtils.clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};
/** Local animation time pauses with visibility; no wall-clock catch-up. */
export class AmbientClock {
  breath = 0;
  blink = 0;
  private time = 0;
  private wait = 2.8;
  private blinkTime = -1;
  private weight = 0;
  constructor(private random: () => number = Math.random) {}
  update(delta: number, enabled: boolean, busy = false) {
    if (!enabled) {
      this.breath = this.blink = this.weight = this.time = 0;
      this.wait = 2.8;
      this.blinkTime = -1;
      return;
    }
    const dt = Number.isFinite(delta)
      ? THREE.MathUtils.clamp(delta, 0, 0.1)
      : 0;
    this.time += dt;
    this.weight = THREE.MathUtils.damp(this.weight, busy ? 0 : 1, 10, dt);
    this.breath = Math.sin((this.time * Math.PI * 2) / 4.4) * this.weight;
    if (this.blinkTime < 0) {
      this.wait -= dt;
      if (this.wait <= 0) this.blinkTime = 0;
    } else this.blinkTime += dt;
    const t = this.blinkTime;
    this.blink =
      t < 0
        ? 0
        : t < 0.09
          ? ease(t / 0.09)
          : t < 0.15
            ? 1
            : 1 - ease((t - 0.15) / 0.17);
    if (t >= 0.32) {
      this.blinkTime = -1;
      this.wait = 3.2 + THREE.MathUtils.clamp(this.random(), 0, 1) * 2.6;
      this.blink = 0;
    }
  }
}

type Lid = {
  mesh: THREE.Mesh;
  edge: { value: number };
  upper: boolean;
  curve: { value: number };
  slope: { value: number };
  side: 'L' | 'R';
};
/** Additive body offsets and head-attached eyelid shells; eyeballs stay intact. */
export class GeckoAmbientLife {
  private spine?: THREE.Bone;
  private authoredScale = new THREE.Vector3();
  private authoredRotation = new THREE.Quaternion();
  private applied = false;
  private lids: Lid[] = [];
  private groups: THREE.Group[] = [];
  constructor(root: THREE.Group, bones: Map<string, THREE.Bone>) {
    this.spine = bones.get('mixamorigSpine2');
    const head = bones.get('mixamorigHead');
    if (!head) return;
    root.updateMatrixWorld(true);
    for (const side of ['L', 'R'] as const) {
      const eye = bones.get('Eye' + side);
      const globe = root.getObjectByName('Eye' + side + '_1') as
        | THREE.Mesh
        | undefined;
      if (!eye || !globe?.isMesh) continue;
      const bounds = new THREE.Box3().setFromObject(globe);
      const center = eye.getWorldPosition(new THREE.Vector3());
      const radius =
        Math.max(...bounds.getSize(new THREE.Vector3()).toArray()) / 2;
      const group = new THREE.Group();
      group.name = 'BlinkLids' + side;
      group.position.copy(head.worldToLocal(center.clone()));
      group.quaternion
        .copy(head.getWorldQuaternion(new THREE.Quaternion()).invert())
        .multiply(root.getWorldQuaternion(new THREE.Quaternion()));
      group.scale
        .copy(head.getWorldScale(new THREE.Vector3()))
        .multiplyScalar(1 / (radius * 1.012));
      group.scale.set(1 / group.scale.x, 1 / group.scale.y, 1 / group.scale.z);
      head.add(group);
      this.groups.push(group);
      for (const upper of [true, false]) {
        const geometry = new THREE.SphereGeometry(1, 48, 32);
        const material = new THREE.MeshStandardMaterial({
          color: 0xf4bd62,
          roughness: 0.8,
          metalness: 0,
          side: THREE.FrontSide,
        });
        const edge = { value: upper ? 1.01 : -1.01 };
        const curve = { value: 0 };
        const slope = { value: 0 };
        material.onBeforeCompile = (shader) => {
          shader.uniforms.lidEdge = edge;
          shader.uniforms.lidCurve = curve;
          shader.uniforms.lidSlope = slope;
          shader.vertexShader =
            'varying float lidY;\nvarying float lidX;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\nlidY = position.y; lidX = position.x;',
            );
          shader.fragmentShader =
            'varying float lidY;\nvarying float lidX;\nuniform float lidEdge;\nuniform float lidCurve;\nuniform float lidSlope;\n' +
            shader.fragmentShader.replace(
              '#include <clipping_planes_fragment>',
              '#include <clipping_planes_fragment>\nif (' +
                (upper
                  ? 'lidY < lidEdge + lidCurve * lidX * lidX + lidSlope * lidX'
                  : 'lidY > lidEdge + lidCurve * lidX * lidX + lidSlope * lidX') +
                ') discard;',
            );
          shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            '#include <map_fragment>\ndiffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0, 0.015, abs(lidY - lidEdge - lidCurve * lidX * lidX - lidSlope * lidX)));',
          );
        };
        material.customProgramCacheKey = () =>
          upper ? 'gecko-upper-lid' : 'gecko-lower-lid';
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = 'Eyelid' + side + (upper ? 'Upper' : 'Lower');
        mesh.visible = false;
        group.add(mesh);
        this.lids.push({ mesh, edge, upper, curve, slope, side });
      }
    }
  }
  restore() {
    if (this.applied && this.spine) {
      this.spine.scale.copy(this.authoredScale);
      this.spine.quaternion.copy(this.authoredRotation);
    }
    this.applied = false;
  }
  setSkinColor(color: THREE.ColorRepresentation) {
    for (const lid of this.lids)
      (lid.mesh.material as THREE.MeshStandardMaterial).color.set(color);
  }
  update(breath: number, blink: number, face: FacePose = NEUTRAL_FACE) {
    if (this.spine) {
      this.authoredScale.copy(this.spine.scale);
      this.authoredRotation.copy(this.spine.quaternion);
      this.spine.scale.multiply(
        new THREE.Vector3(
          1 + breath * 0.006,
          1 + breath * 0.003,
          1 + breath * 0.009,
        ),
      );
      this.spine.quaternion.multiply(
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(1, 0, 0),
          breath * 0.004,
        ),
      );
      this.applied = true;
    }
    for (const lid of this.lids) {
      const pose = lidExpression(blink, face, lid.side);
      lid.mesh.visible = Math.max(pose.upper, pose.lower) > 0.001;
      lid.edge.value = lid.upper
        ? 1.01 - pose.upper * 1.13
        : -1.01 + pose.lower * 0.89;
      lid.curve.value = pose.curve;
      lid.slope.value = pose.slant;
    }
  }
  get lidCount() {
    return this.lids.length;
  }
  dispose() {
    this.restore();
    for (const lid of this.lids) {
      lid.mesh.geometry.dispose();
      (lid.mesh.material as THREE.Material).dispose();
    }
    for (const g of this.groups) g.removeFromParent();
    this.lids = [];
    this.groups = [];
  }
}
