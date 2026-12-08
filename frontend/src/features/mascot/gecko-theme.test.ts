import { expect, it } from 'vitest';
import * as THREE from 'three';
import { GeckoTheme } from './gecko-theme';
import { seasonPalettes } from '../theme/palettes';
it('몸 안료만 바꾸고 눈·혀 재질과 기하·관절을 보존한다', () => {
  const root = new THREE.Group(),
    body = new THREE.MeshStandardMaterial(),
    eye = new THREE.MeshStandardMaterial({ color: '#442211' }),
    tongue = new THREE.MeshStandardMaterial({ color: '#dd7788' });
  body.name = 'BakedMaterial';
  const geo = new THREE.BoxGeometry();
  root.add(
    new THREE.Mesh(geo, body),
    new THREE.Mesh(geo, eye),
    new THREE.Mesh(geo, tongue),
  );
  const positions = Array.from(geo.attributes.position.array),
    skin = { setSkinColor: () => {} };
  const theme = new GeckoTheme(root, skin);
  theme.set(seasonPalettes.summer.day);
  expect(eye.color.getHexString()).toBe('442211');
  expect(tongue.color.getHexString()).toBe('dd7788');
  expect(Array.from(geo.attributes.position.array)).toEqual(positions);
  const shader = {
    uniforms: {},
    vertexShader: '#include <begin_vertex>',
    fragmentShader: '#include <map_fragment>',
  };
  body.onBeforeCompile(shader as never, {} as never);
  expect(shader.fragmentShader).toContain('seasonBody');
  theme.set(seasonPalettes.winter.night);
  expect((shader.uniforms as any).seasonBody.value.getHexString()).toBe(
    'a0a7bf',
  );
});
