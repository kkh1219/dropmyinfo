import * as THREE from 'three';

export type WalkPose = {
  x: number;
  yaw: number;
  weight: number;
  phase: number;
  speed: number;
  state: 'waiting' | 'turning' | 'walking' | 'settling';
};
const smooth = (v: number) => {
  const t = THREE.MathUtils.clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};
export class WalkCycle {
  pose: WalkPose = {
    x: 0,
    yaw: 0,
    weight: 0,
    phase: 0,
    speed: 0,
    state: 'waiting',
  };
  private range = 0;
  private speed = 24;
  private quiet = 0;
  private elapsed = 0;
  private target = 0;
  private direction = 0;
  private stop = { yaw: 0, weight: 0, phase: 0, speed: 0 };
  constructor(private random: () => number = Math.random) {}
  configure(range: number, speed: number) {
    const next = Number.isFinite(range) ? Math.max(0, range) : 0;
    this.speed = Number.isFinite(speed) ? Math.max(1, speed) : 24;
    if (Math.abs(next - this.range) < 0.5) return;
    this.pose.x = this.range > 0 ? (this.pose.x * next) / this.range : 0;
    this.range = next;
    this.pose.x = THREE.MathUtils.clamp(this.pose.x, -next, 0) || 0;
    this.interrupt(true);
  }
  interrupt(immediate = false) {
    this.quiet = 0;
    if (immediate) {
      Object.assign(this.pose, {
        yaw: 0,
        weight: 0,
        phase: 0,
        speed: 0,
        state: 'waiting',
      });
      return;
    }
    if (this.pose.state === 'waiting' || this.pose.state === 'settling') return;
    this.stop = {
      yaw: this.pose.yaw,
      weight: this.pose.weight,
      phase: this.pose.phase,
      speed: this.pose.speed,
    };
    this.elapsed = 0;
    this.pose.state = 'settling';
  }
  update(delta: number, allowed: boolean) {
    const dt = Number.isFinite(delta)
      ? THREE.MathUtils.clamp(delta, 0, 0.05)
      : 0;
    if (!allowed) this.interrupt();
    const p = this.pose;
    if (p.state === 'waiting') {
      if (!allowed || this.range < 12) return;
      this.quiet += dt;
      if (this.quiet < 6) return;
      this.quiet = 0;
      const sample = this.random();
      const unit = Number.isFinite(sample)
        ? THREE.MathUtils.clamp(sample, 0, 1)
        : 0.5;
      this.target = -this.range * unit;
      // Avoid stationary/tiny trips without limiting long destinations.
      if (Math.abs(this.target - p.x) < Math.min(24, this.range * 0.15))
        this.target = p.x < -this.range / 2 ? 0 : -this.range;
      this.direction = Math.sign(this.target - p.x);
      if (Math.abs(this.target - p.x) < 2) return;
      p.state = 'turning';
      this.elapsed = 0;
    }
    this.elapsed += dt;
    if (p.state === 'turning') {
      p.yaw = ((this.direction * Math.PI) / 2) * smooth(this.elapsed / 0.65);
      p.weight = smooth(this.elapsed / 0.35);
      p.speed = 0;
      p.phase += dt / 1.1;
      if (this.elapsed >= 0.65) {
        p.state = 'walking';
        this.elapsed = 0;
      }
    } else if (p.state === 'walking') {
      const velocity = this.direction * this.speed * smooth(this.elapsed / 0.2);
      const next = p.x + velocity * dt;
      p.x =
        this.direction < 0
          ? Math.max(this.target, next)
          : Math.min(this.target, next);
      p.speed = velocity;
      p.phase += dt / 1.1;
      if (Math.abs(p.x - this.target) < 0.001) this.interrupt();
    } else if (p.state === 'settling') {
      const t = smooth(this.elapsed / 0.35);
      p.yaw = this.stop.yaw * (1 - t);
      p.weight = this.stop.weight * (1 - t);
      p.speed = this.stop.speed;
      p.phase = THREE.MathUtils.lerp(
        this.stop.phase,
        Math.ceil(this.stop.phase * 2) / 2,
        t,
      );
      if (t >= 1) {
        Object.assign(p, {
          yaw: 0,
          weight: 0,
          speed: 0,
          phase: 0,
          state: 'waiting',
        });
        this.quiet = 0;
      }
    }
  }
}

type Leg = {
  side: 'Left' | 'Right';
  upper: THREE.Bone;
  lower: THREE.Bone;
  foot: THREE.Bone;
};
/** Additive two-bone foot placement. Restore before mixer/actions cache inputs. */
export class GeckoGait {
  private hips?: THREE.Bone;
  private legs: Leg[] = [];
  private authored = new Map<THREE.Bone, THREE.Quaternion>();
  private hipPosition = new THREE.Vector3();
  private applied = false;
  metrics = { leftLift: 0, rightLift: 0, leftError: 0, rightError: 0 };
  constructor(
    private root: THREE.Group,
    bones: Map<string, THREE.Bone>,
  ) {
    this.hips = bones.get('mixamorigHips');
    for (const side of ['Left', 'Right'] as const) {
      const upper = bones.get('mixamorig' + side + 'UpLeg'),
        lower = bones.get('mixamorig' + side + 'Leg'),
        foot = bones.get('mixamorig' + side + 'Foot');
      if (upper && lower && foot) this.legs.push({ side, upper, lower, foot });
    }
  }
  restore() {
    if (!this.applied) return;
    for (const [b, q] of this.authored) b.quaternion.copy(q);
    this.hips?.position.copy(this.hipPosition);
    this.applied = false;
  }
  private aim(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3) {
    const delta = new THREE.Quaternion().setFromUnitVectors(
      from.normalize(),
      to.normalize(),
    );
    const world = bone
      .getWorldQuaternion(new THREE.Quaternion())
      .premultiply(delta);
    bone.quaternion
      .copy(
        bone
          .parent!.getWorldQuaternion(new THREE.Quaternion())
          .invert()
          .multiply(world),
      )
      .normalize();
    bone.updateWorldMatrix(false, true);
  }
  update(phase: number, weight: number, speed: number) {
    this.metrics = { leftLift: 0, rightLift: 0, leftError: 0, rightError: 0 };
    if (weight < 0.0001 || !this.hips || this.legs.length !== 2) return;
    this.root.updateMatrixWorld(true);
    this.authored.clear();
    this.hipPosition.copy(this.hips.position);
    const goals = this.legs.map((leg, i) => {
      for (const b of [leg.upper, leg.lower, leg.foot])
        this.authored.set(b, b.quaternion.clone());
      const position = leg.foot.getWorldPosition(new THREE.Vector3()),
        q = leg.foot.getWorldQuaternion(new THREE.Quaternion());
      const u = (((phase + i * 0.5) % 1) + 1) % 1,
        amp = (speed * 1.1) / 4;
      const swing = u < 0.5 ? 0 : (u - 0.5) * 2;
      const offset =
        u < 0.5 ? amp * (1 - 4 * u) : -amp * Math.cos(Math.PI * swing);
      const goal = position.clone();
      goal.x += offset * weight;
      goal.y += 0.035 * Math.sin(Math.PI * swing) * weight;
      return { leg, goal, q, ground: position.y };
    });
    const hip = this.hips.getWorldPosition(new THREE.Vector3());
    hip.y += 0.003 * (1 - Math.cos(4 * Math.PI * phase)) * 0.5 * weight;
    this.hips.position.copy(this.hips.parent!.worldToLocal(hip));
    this.hips.updateWorldMatrix(false, true);
    this.applied = true;
    for (const { leg, goal, q, ground } of goals) {
      const start = leg.upper.getWorldPosition(new THREE.Vector3()),
        knee = leg.lower.getWorldPosition(new THREE.Vector3()),
        end = leg.foot.getWorldPosition(new THREE.Vector3());
      const a = start.distanceTo(knee),
        b = knee.distanceTo(end),
        direction = goal.clone().sub(start).normalize();
      const distance = THREE.MathUtils.clamp(
        start.distanceTo(goal),
        Math.abs(a - b) + 1e-6,
        a + b - 1e-6,
      );
      const along = (a * a - b * b + distance * distance) / (2 * distance);
      const pole = knee.clone().sub(start);
      pole.addScaledVector(direction, -pole.dot(direction));
      if (pole.lengthSq() < 1e-10)
        pole
          .set(0, 0, 1)
          .applyQuaternion(
            this.root.getWorldQuaternion(new THREE.Quaternion()),
          );
      pole.normalize();
      const elbow = start
        .clone()
        .addScaledVector(direction, along)
        .addScaledVector(pole, Math.sqrt(Math.max(0, a * a - along * along)));
      this.aim(leg.upper, knee.sub(start), elbow.clone().sub(start));
      const now = leg.lower.getWorldPosition(new THREE.Vector3());
      this.aim(
        leg.lower,
        leg.foot.getWorldPosition(new THREE.Vector3()).sub(now),
        goal.clone().sub(now),
      );
      leg.foot.quaternion.copy(
        leg.foot
          .parent!.getWorldQuaternion(new THREE.Quaternion())
          .invert()
          .multiply(q),
      );
      leg.foot.updateWorldMatrix(false, true);
      const actual = leg.foot.getWorldPosition(new THREE.Vector3());
      if (leg.side === 'Left') {
        this.metrics.leftLift = actual.y - ground;
        this.metrics.leftError = actual.distanceTo(goal);
      } else {
        this.metrics.rightLift = actual.y - ground;
        this.metrics.rightError = actual.distanceTo(goal);
      }
    }
  }
}

/** Contact uses the skinned soles: mixed weights can dip below ankle targets. */
export class GeckoGroundContact {
  private body?: THREE.Mesh;
  private indices: number[] = [];
  private offset = 0;
  constructor(private root: THREE.Group) {
    const body = root.getObjectByName('char1') as THREE.Mesh | undefined;
    if (!body?.isMesh) return;
    this.body = body;
    root.updateMatrixWorld(true);
    (body as THREE.SkinnedMesh).skeleton?.update();
    const v = new THREE.Vector3();
    for (let i = 0; i < body.geometry.attributes.position.count; i++) {
      body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld);
      if (v.y < 0.02 && v.z > 0.17 && Math.abs(v.x) > 0.08)
        this.indices.push(i);
    }
  }
  restore() {
    this.root.position.y -= this.offset;
    this.offset = 0;
  }
  update() {
    this.restore();
    if (!this.body || !this.indices.length) return 0;
    this.root.updateMatrixWorld(true);
    (this.body as THREE.SkinnedMesh).skeleton?.update();
    const v = new THREE.Vector3();
    let min = Infinity;
    for (const i of this.indices) {
      this.body.getVertexPosition(i, v).applyMatrix4(this.body.matrixWorld);
      min = Math.min(min, v.y);
    }
    this.offset = THREE.MathUtils.clamp(-min, -0.015, 0.015);
    this.root.position.y += this.offset;
    this.root.updateMatrixWorld(true);
    return this.offset;
  }
}
