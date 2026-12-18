// Lake and sea water: animated normals, analytic sky reflection, fresnel, sun glitter
import * as THREE from 'three'
import { getTextures } from './textures'
import { G } from './atmosphere'
import type { WorldGen } from './worldGen'

export function createWaterMaterial(deep: THREE.ColorRepresentation, shallow: THREE.ColorRepresentation, scale = 1) {
  const tx = getTextures()
  const m = new THREE.ShaderMaterial({
    fog: true,
    transparent: false,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uNoise: { value: tx.noise }, uDeep: { value: new THREE.Color(deep) }, uShallow: { value: new THREE.Color(shallow) }, uScale: { value: scale },
    }]),
    vertexShader: `
      #include <fog_pars_vertex>
      varying vec3 vW;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform sampler2D uNoise; uniform vec3 uDeep, uShallow; uniform float uScale;
      uniform vec3 uSkyTop, uSkyHorizon;
      #include <fog_pars_fragment>
      varying vec3 vW;
      vec3 skyCol(vec3 d){
        float h = max(d.y, 0.0);
        vec3 c = mix(uSkyTop, uSkyHorizon, pow(1.0 - h, 4.5));
        float sd = max(dot(d, uSunDir), 0.0);
        c += uSunColor * (pow(sd, 6.0) * 0.5 + pow(sd, 48.0) * 0.8);
        return c;
      }
      void main(){
        float t = uWeather.z;
        // three rotated, incommensurate wave layers; each fades out once its period spans only a few pixels,
        // so distant water reads as a calm sheet instead of a repeating tile pattern
        float fw = max(length(fwidth(vW.xz)), 1e-4);
        vec2 q = vW.xz * uScale;
        mat2 r1 = mat2(0.799, 0.602, -0.602, 0.799), r2 = mat2(0.934, -0.358, 0.358, 0.934);
        vec2 a = texture2D(uNoise, q * 0.0127 + vec2(t * 0.011, t * 0.007)).rg - 0.5;
        vec2 b = texture2D(uNoise, (r1 * q) * 0.0371 - vec2(t * 0.017, -t * 0.013)).rg - 0.5;
        vec2 c = texture2D(uNoise, (r2 * q) * 0.113 + vec2(t * 0.05, t * 0.03)).rg - 0.5;
        float wa = 1.0 - smoothstep(3.3, 13.0, fw), wb = 1.0 - smoothstep(1.1, 4.5, fw), wc = 1.0 - smoothstep(0.37, 1.5, fw);
        vec2 g = a * 0.5 * wa + b * 0.38 * wb + c * 0.24 * wc;
        float rough = 0.5 + uWeather.y * 0.8;
        vec3 N = normalize(vec3(g.x * rough, 1.0, g.y * rough));
        vec3 V = normalize(cameraPosition - vW);
        float dist = length(cameraPosition - vW);
        float big = texture2D(uNoise, q * 0.0011).b;
        vec3 R = reflect(-V, N);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 refl = skyCol(R) * (1.0 - uWeather.y * 0.35);
        vec3 body = mix(uShallow, uDeep, 0.55 + 0.45 * big) * (0.35 + 0.65 * max(uSunDir.y, 0.1));
        vec3 col = mix(body, refl, clamp(fres, 0.0, 1.0));
        float spec = pow(max(dot(R, uSunDir), 0.0), 320.0) * 6.0 + pow(max(dot(R, uSunDir), 0.0), 40.0) * 0.25;
        col += uSunColor * spec * (1.0 - uWeather.y) * (1.0 - uWeather.w);
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }`,
  })
  m.uniforms.uSunDir = G.uSunDir; m.uniforms.uSunColor = G.uSunColor; m.uniforms.uFogColor = G.uFogColor; m.uniforms.uFogParams = G.uFogParams; m.uniforms.uWeather = G.uWeather
  m.uniforms.uSkyTop = G.uSkyTop; m.uniforms.uSkyHorizon = G.uSkyHorizon
  return m
}

export function createWaters(gen: WorldGen): THREE.Group {
  const g = new THREE.Group(); g.name = 'water'
  const lakeMat = createWaterMaterial(0x0b2a33, 0x1e4a4a, 1)
  const seaMat = createWaterMaterial(0x082236, 0x165266, 0.7)
  for (const b of gen.waterBodies) {
    const sea = b.level < 30
    const w = Math.min(b.x1 - b.x0, 60000), d = Math.min(b.z1 - b.z0, 60000)
    const geo = new THREE.PlaneGeometry(w, d, 1, 1); geo.rotateX(-Math.PI / 2)
    const mesh = new THREE.Mesh(geo, sea ? seaMat : lakeMat)
    mesh.position.set(Math.max(b.x0, -30000) + w / 2, b.level, Math.max(b.z0, -40000) + d / 2)
    mesh.renderOrder = -1
    g.add(mesh)
  }
  return g
}
