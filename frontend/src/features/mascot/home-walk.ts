import * as THREE from 'three';
import type { GeckoRig } from './gecko-rig';
import { GeckoGait, GeckoGroundContact, WalkCycle } from './gecko-walk';

export function createHomeWalk(
  root: THREE.Group,
  rig: GeckoRig,
  host: HTMLElement,
) {
  const cycle = new WalkCycle(),
    gait = new GeckoGait(root, rig.bones),
    contact = new GeckoGroundContact(root);
  const placement = host.parentElement!,
    originalTransform = placement.style.transform;
  const originalPosition = root.position.clone(),
    originalQuaternion = root.quaternion.clone();
  root.updateMatrixWorld(true);
  const anchor = rig.bones
    .get('mixamorigHips')!
    .getWorldPosition(new THREE.Vector3());
  anchor.y = 0;
  const pivot = root.worldToLocal(anchor);
  const apply = () => {
    contact.restore();
    root.quaternion
      .copy(
        new THREE.Quaternion().setFromAxisAngle(
          new THREE.Vector3(0, 1, 0),
          cycle.pose.yaw,
        ),
      )
      .multiply(originalQuaternion);
    const p = pivot.clone().multiply(root.scale);
    root.position
      .copy(originalPosition)
      .add(p.clone().applyQuaternion(originalQuaternion))
      .sub(p.applyQuaternion(root.quaternion));
    placement.style.transform = `translate3d(${cycle.pose.x}px,0,0)`;
    root.updateMatrixWorld(true);
    Object.assign(host.dataset, {
      walkX: String(cycle.pose.x),
      walkYaw: String(cycle.pose.yaw),
      walkPhase: String(cycle.pose.phase),
      walkState: cycle.pose.state,
      walkWeight: String(cycle.pose.weight),
    });
  };
  const measure = () => {
    const rect = placement.getBoundingClientRect(),
      layer = placement.closest('.mascot-review-layer');
    const area = layer?.getBoundingClientRect(),
      note = layer
        ?.querySelector('.mascot-review-note,.mascot-home-controls')
        ?.getBoundingClientRect();
    if (!area || rect.width <= 0) return;
    // Reserve room for the tail in the widest sideways orientation, plus controls.
    const left = Math.max(
      area.left + area.width / 2 - rect.width / 2,
      (note && note.width > 0 ? note.right : area.left) + 12 - rect.width * 0.1,
    );
    const range = Math.max(0, rect.left - cycle.pose.x - left);
    cycle.configure(range, Math.min(34, rect.width * 0.12));
    host.dataset.walkRange = String(range);
    apply();
  };
  measure();
  return {
    measure,
    before(delta: number, allowed: boolean) {
      gait.restore();
      cycle.update(delta, allowed);
      apply();
    },
    after() {
      const height = host.getBoundingClientRect().height;
      gait.update(
        cycle.pose.phase,
        cycle.pose.weight,
        height > 0 ? (cycle.pose.speed * 1.75) / height : 0,
      );
      if (cycle.pose.weight > 0.0001)
        host.dataset.walkGroundOffset = String(contact.update());
      root.updateMatrixWorld(true);
      Object.assign(host.dataset, {
        walkLeftLift: String(gait.metrics.leftLift),
        walkRightLift: String(gait.metrics.rightLift),
        walkFootError: String(
          Math.max(gait.metrics.leftError, gait.metrics.rightError),
        ),
      });
    },
    interrupt(immediate = false) {
      gait.restore();
      cycle.interrupt(immediate);
      if (immediate) apply();
    },
    get moving() {
      return cycle.pose.state !== 'waiting';
    },
    dispose() {
      contact.restore();
      gait.restore();
      placement.style.transform = originalTransform;
      root.position.copy(originalPosition);
      root.quaternion.copy(originalQuaternion);
      root.updateMatrixWorld(true);
    },
  };
}
