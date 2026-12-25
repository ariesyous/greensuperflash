import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector2, Vector3, Vector4 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';

const S = ShaderStore.ShadersStore;

/** Distances where haze starts and where it hides everything. */
export const HAZE = { near: 70, far: 185 };

// Corners snap to whole pixels of the small picture, which gives the old-console wobble. Only things that move
// use it: on the city, whose road lines and lawns sit centimetres apart, it makes the layers flash through each other.
const vertex = (snap: boolean) => `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec4 color;
attribute float fade; // set per instance by whatever may stand in the way, and 0 for the rest
uniform mat4 viewProjection; uniform vec2 res;
#include<instancesDeclaration>
varying float vF; varying vec3 vN; varying vec4 vC; varying vec3 vW; varying vec3 vL; varying float vD;
void main(){
#include<instancesVertex>
  vec4 w = finalWorld * vec4(position, 1.0);
  vN = mat3(finalWorld) * normal; vF = fade; vC = color; vW = w.xyz; vL = position;
  vec4 p = viewProjection * w; vD = p.w;
  ${snap ? 'if (p.w > 0.5) p.xy = floor(p.xy / p.w * res * 0.5 + 0.5) / (res * 0.5) * p.w;' : ''}
  gl_Position = p;
}`;

const head = `precision highp float;
varying float vF; varying vec3 vN; varying vec4 vC; varying vec3 vW; varying vec3 vL; varying float vD;
uniform vec3 fog; uniform vec3 top; uniform vec3 tint;
float b2(vec2 a){ a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
float b4(vec2 a){ return b2(0.5 * a) * 0.25 + b2(a); }
// A limited palette with dithering between neighbouring colours.
vec3 crush(vec3 c){ return floor(c * 23.0 + b4(gl_FragCoord.xy)) / 23.0; }
float haze(){ return clamp((vD - ${HAZE.near}.0) / ${HAZE.far - HAZE.near}.0, 0.0, 1.0); }
`;

S.comicVertexShader = vertex(true);
// Three tones: lit, print dots, shade.
S.comicFragmentShader = head + `uniform float dots; uniform vec4 peek; uniform float feet;
void main(){
  // Dissolve whatever stands between the camera and the hero, but never the floor they are on.
  // peek is screen x, y, depth, radius.
  float gone = vD < peek.z ? 1.0 - smoothstep(peek.w * 0.65, peek.w, length(gl_FragCoord.xy - peek.xy)) : 0.0;
  gone = max(gone, 1.0 - smoothstep(0.7, 1.8, vD));
  if (max(vW.y > feet ? gone : 0.0, vF) * 0.94 > b4(gl_FragCoord.xy)) discard;
  vec3 c = vC.rgb;
  if (vC.a < 0.4) c = vec3(0.07, 0.07, 0.14);
  else if (vC.a > 0.9) {
    vec2 q = mat2(0.7071,-0.7071,0.7071,0.7071) * gl_FragCoord.xy;
    float d = length(mod(q, dots) - dots * 0.5) / dots;
    float l = dot(normalize(vN), normalize(vec3(-0.42, 0.78, -0.46)));
    float tone = clamp((0.60 - l) / 0.75, 0.0, 1.0);
    float on = tone > 0.86 ? 1.0 : tone < 0.05 ? 0.0 : step(d, tone * 0.62);
    c = mix(c * tint, c * tint * vec3(0.58, 0.54, 0.76), on);
  }
  gl_FragColor = vec4(crush(mix(c, fog, haze())), 1.0);
}`;

S.cityVertexShader = vertex(false);
S.cityFragmentShader = S.comicFragmentShader;

S.flatVertexShader = vertex(false);
S.flatFragmentShader = head + `uniform vec4 paint;
void main(){ gl_FragColor = vec4(paint.rgb, paint.a * (1.0 - haze())); }`;

// Drafted light: a violet sheet with blueprint grid lines.
S.draftVertexShader = S.comicVertexShader;
S.draftFragmentShader = head + `uniform float time; uniform float hot;
void main(){
  vec3 g = abs(fract(vL + 0.5) - 0.5), n = abs(normalize(vN));
  float line = 1.0;
  if (n.x < 0.8) line = min(line, g.x); if (n.y < 0.8) line = min(line, g.y); if (n.z < 0.8) line = min(line, g.z);
  float k = 1.0 - smoothstep(0.035, 0.07, line);
  vec3 base = mix(vec3(0.46,0.24,0.93), vec3(0.95,0.22,0.52), hot);
  float scan = 0.5 + 0.5 * sin(vW.y * 3.0 - time * 7.0);
  float side = n.y > 0.5 ? 1.12 : n.x > n.z ? 0.72 : 0.88;
  gl_FragColor = vec4(mix((base + scan * 0.10) * side, vec3(1.0), k * 0.75), 0.68 + k * 0.28);
}`;

S.waterVertexShader = vertex(false);
S.waterFragmentShader = head + `uniform float time;
void main(){
  vec2 p = vW.xz;
  float a = sin(p.x * 0.34 + time * 0.8 + sin(p.y * 0.42 + time * 0.5) * 1.7) + sin(p.y * 0.55 - time * 0.7 + sin(p.x * 0.23) * 2.0);
  vec3 c = a > 1.45 ? vec3(0.86,0.97,0.95) : a > 0.35 ? vec3(0.20,0.62,0.70) : vec3(0.12,0.50,0.62);
  gl_FragColor = vec4(crush(mix(c * tint, fog, haze())), 1.0);
}`;

// The whole backdrop in one shader: sky bands, sun, flat clouds and a far shoreline.
S.skyVertexShader = vertex(false);
S.skyFragmentShader = head + `uniform float time;
float hash(float n){ return fract(sin(n * 91.7) * 43758.5); }
void main(){
  vec3 d = normalize(vL); float a = atan(d.x, d.z), h = d.y;
  float t = clamp(h * 1.9, 0.0, 1.0); t = floor(t * 7.0 + b4(gl_FragCoord.xy)) / 7.0;
  vec3 c = mix(fog, top, min(t, 1.0));
  float s = dot(d, normalize(vec3(-0.42, 0.42, -0.78)));
  if (s > 0.985) c = vec3(1.0, 0.96, 0.80); else if (s > 0.965 && b4(gl_FragCoord.xy) > 0.55) c = mix(c, vec3(1.0, 0.94, 0.75), 0.7);
  float u = a * 4.0 + time * 0.008, n = sin(u) + sin(u * 2.7 + 1.0) * 0.6 + sin(u * 6.1) * 0.25;
  float y = h - 0.30 - 0.05 * sin(u * 0.7);
  if (n > 0.2 && y > -0.012 && y < 0.05 * (n - 0.2)) c = mix(c, vec3(1.0, 0.98, 0.93), 0.85);
  float hill = 0.035 + 0.022 * sin(a * 5.0) + 0.012 * sin(a * 11.0 + 2.0);
  if (h < hill) c = mix(fog, top, 0.28);
  float cell = floor(a * 26.0), tall = hash(cell) * 0.085 * step(0.35, hash(floor(a * 3.0) + 9.0));
  if (h < tall) c = mix(fog, top, 0.45) * 0.93;
  if (h < 0.0) c = fog;
  gl_FragColor = vec4(crush(c), 1.0);
}`;

const base = { attributes: ['position', 'normal', 'color', 'fade'] };
const COMMON = ['world', 'viewProjection', 'res', 'fog', 'top', 'tint'];

export interface Mood { fog: number[]; top: number[]; tint: number[] }
/** The day moves on as the run does: afternoon, golden hour, dusk. */
export const MOODS: Mood[] = [
  { fog: [0.99, 0.90, 0.72], top: [0.25, 0.68, 0.78], tint: [1, 1, 1] },
  { fog: [1.0, 0.71, 0.50], top: [0.42, 0.44, 0.74], tint: [1.04, 0.93, 0.84] },
  { fog: [0.72, 0.47, 0.66], top: [0.19, 0.18, 0.42], tint: [0.86, 0.80, 0.98] },
];

const all: ShaderMaterial[] = [];
export function setMood(m: Mood) {
  for (const s of all) s.setVector3('fog', Vector3.FromArray(m.fog)).setVector3('top', Vector3.FromArray(m.top)).setVector3('tint', Vector3.FromArray(m.tint));
}
export function setResolution(w: number, h: number) { for (const s of all) s.setVector2('res', new Vector2(w, h)); }

function make(scene: Scene, shader: string, uniforms: string[], blend = false) {
  const m = new ShaderMaterial(shader, scene, shader, { ...base, uniforms: [...COMMON, ...uniforms], needAlphaBlending: blend });
  all.push(m);
  return m;
}

export interface Materials { solid: ShaderMaterial; /** Same look as solid, without the wobble. */ city: ShaderMaterial; draft: ShaderMaterial; hot: ShaderMaterial; water: ShaderMaterial; sky: ShaderMaterial }

export function makeMaterials(scene: Scene): Materials {
  const sky = make(scene, 'sky', ['time']).setFloat('time', 0);
  sky.backFaceCulling = false; sky.disableDepthWrite = true;
  const comic = (shader: string) => make(scene, shader, ['dots', 'peek', 'feet']).setFloat('dots', 4.4).setVector4('peek', new Vector4(0, 0, 0, 1)).setFloat('feet', 0);
  return {
    solid: comic('comic'), city: comic('city'),
    draft: make(scene, 'draft', ['time', 'hot'], true).setFloat('time', 0).setFloat('hot', 0),
    hot: make(scene, 'draft', ['time', 'hot'], true).setFloat('time', 0).setFloat('hot', 1),
    water: make(scene, 'water', ['time']).setFloat('time', 0), sky,
  };
}

export function flat(scene: Scene, r: number, g: number, b: number, a: number, onceOnly = false): ShaderMaterial {
  const m = make(scene, 'flat', ['paint'], true);
  m.setColor4('paint', new Color4(r, g, b, a));
  m.backFaceCulling = false;
  if (onceOnly) { // overlapping shadows must not darken twice
    m.stencil.enabled = true;
    m.stencil.func = Constants.NOTEQUAL; m.stencil.funcRef = 1;
    m.stencil.opStencilDepthPass = Constants.REPLACE;
  }
  return m;
}
