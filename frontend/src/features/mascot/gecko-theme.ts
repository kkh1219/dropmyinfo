import * as THREE from 'three';
import type { ThemePalette } from '../theme/palettes';
/** Pigment-only layer: rest-space masks follow skinning without changing UVs or rig. */
export class GeckoTheme {
  private uniforms = {
    seasonBody: { value: new THREE.Color() },
    seasonCrest: { value: new THREE.Color() },
    seasonBelly: { value: new THREE.Color() },
  };
  constructor(
    root: THREE.Object3D,
    private rig: { setSkinColor: (color: THREE.ColorRepresentation) => void },
  ) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const material of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]) {
        if (material.name !== 'BakedMaterial') continue;
        material.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, this.uniforms);
          shader.vertexShader =
            'varying float seasonHeight;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\nseasonHeight=position.y;',
            );
          shader.fragmentShader =
            'varying float seasonHeight;\nuniform vec3 seasonBody;\nuniform vec3 seasonCrest;\nuniform vec3 seasonBelly;\n' +
            shader.fragmentShader.replace(
              '#include <map_fragment>',
              `#include <map_fragment>
            vec3 sourcePigment=diffuseColor.rgb;
            float gold=smoothstep(.22,.46,(sourcePigment.r-sourcePigment.b)/max(sourcePigment.r,.01));
            vec3 cream=mix(seasonBelly,seasonCrest,smoothstep(1.0,1.08,seasonHeight));
            vec3 pigment=mix(cream,seasonBody,gold);
            pigment=mix(pigment,seasonCrest,smoothstep(1.075,1.105,seasonHeight));
            float detail=clamp(dot(sourcePigment,vec3(.2126,.7152,.0722))/mix(.77,.60,gold),.28,1.16);
            diffuseColor.rgb=pigment*detail;
          `,
            );
        };
        material.customProgramCacheKey = () => 'gecko-seasonal-pigment-v1';
        material.needsUpdate = true;
      }
    });
  }
  set(p: ThemePalette) {
    this.uniforms.seasonBody.value.set(p.body);
    this.uniforms.seasonCrest.value.set(p.crest);
    this.uniforms.seasonBelly.value.set(p.belly);
    this.rig.setSkinColor(p.body);
  }
}
