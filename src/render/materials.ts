import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration';
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex';
import { Constants } from '@babylonjs/core/Engines/constants';
import { ShaderStore } from '@babylonjs/core/Engines/shaderStore';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';

const S = ShaderStore.ShadersStore;

S.comicVertexShader = `precision highp float;
attribute vec3 position; attribute vec3 normal; attribute vec4 color;
uniform mat4 viewProjection;
#include<instancesDeclaration>
varying vec3 vN; varying vec4 vC; varying vec3 vW; varying vec3 vL;
void main(){
#include<instancesVertex>
  vec4 w = finalWorld * vec4(position, 1.0);
  vN = mat3(finalWorld) * normal; vC = color; vW = w.xyz; vL = position;
  gl_Position = viewProjection * w;
}`;

// Three tones: lit, halftone dots, shade. Dots are placed in screen space like print.
S.comicFragmentShader = `precision highp float;
varying vec3 vN; varying vec4 vC; varying vec3 vW; varying vec3 vL;
uniform float dots; uniform float ghost;
void main(){
  vec2 q = mat2(0.7071,-0.7071,0.7071,0.7071) * gl_FragCoord.xy;
  float d = length(mod(q, dots) - dots * 0.5) / dots;
  if (ghost > 0.5 && d > 0.24) discard;
  if (vC.a < 0.4) { gl_FragColor = vec4(0.07, 0.07, 0.14, 1.0); return; }
  if (vC.a < 0.9) { gl_FragColor = vec4(vC.rgb, 1.0); return; }
  float l = dot(normalize(vN), normalize(vec3(-0.30, 0.80, -0.52)));
  vec3 shade = vC.rgb * vec3(0.60, 0.56, 0.78);
  float tone = clamp((0.62 - l) / 0.62, 0.0, 1.0);
  float on = tone > 0.92 ? 1.0 : 1.0 - smoothstep(tone * 0.62 - 0.06, tone * 0.62 + 0.06, d);
  gl_FragColor = vec4(mix(vC.rgb, shade, tone < 0.05 ? 0.0 : on), 1.0);
}`;

S.flatVertexShader = S.comicVertexShader;
S.flatFragmentShader = `precision highp float;
varying vec4 vC; varying vec3 vN; varying vec3 vW; varying vec3 vL;
uniform vec4 tint;
void main(){ gl_FragColor = tint; }`;

// Drafted light: a violet sheet with blueprint grid lines.
S.draftVertexShader = S.comicVertexShader;
S.draftFragmentShader = `precision highp float;
varying vec4 vC; varying vec3 vN; varying vec3 vW; varying vec3 vL;
uniform float time; uniform float hot;
void main(){
  vec3 g = abs(fract(vL * 1.0 + 0.5) - 0.5);
  vec3 n = abs(normalize(vN));
  float line = 1.0;
  if (n.x < 0.8) line = min(line, g.x); if (n.y < 0.8) line = min(line, g.y); if (n.z < 0.8) line = min(line, g.z);
  float k = 1.0 - smoothstep(0.03, 0.06, line);
  vec3 base = mix(vec3(0.46,0.24,0.93), vec3(0.95,0.22,0.52), hot);
  float scan = 0.5 + 0.5 * sin(vW.y * 3.0 - time * 7.0);
  float side = n.y > 0.5 ? 1.12 : n.x > n.z ? 0.72 : 0.88;
  gl_FragColor = vec4(mix((base + scan * 0.10) * side, vec3(1.0), k * 0.75), 0.68 + k * 0.28);
}`;

S.waterVertexShader = S.comicVertexShader;
S.waterFragmentShader = `precision highp float;
varying vec4 vC; varying vec3 vN; varying vec3 vW; varying vec3 vL;
uniform float time;
void main(){
  vec2 p = vW.xz;
  float a = sin(p.x * 0.34 + time * 0.8 + sin(p.y * 0.42 + time * 0.5) * 1.7) + sin(p.y * 0.55 - time * 0.7 + sin(p.x * 0.23) * 2.0);
  vec3 c = a > 1.45 ? vec3(0.86,0.97,0.95) : a > 0.35 ? vec3(0.23,0.66,0.72) : vec3(0.15,0.55,0.66);
  gl_FragColor = vec4(c, 1.0);
}`;

const base = { attributes: ['position', 'normal', 'color'] };

export interface Materials { solid: ShaderMaterial; ghost: ShaderMaterial; draft: ShaderMaterial; hot: ShaderMaterial; water: ShaderMaterial }

export function makeMaterials(scene: Scene, dotSize: number): Materials {
  const make = (name: string, shader: string, uniforms: string[], blend = false) =>
    new ShaderMaterial(name, scene, shader, { ...base, uniforms: ['world', 'viewProjection', ...uniforms], needAlphaBlending: blend });
  const solid = make('solid', 'comic', ['dots', 'ghost']).setFloat('dots', dotSize).setFloat('ghost', 0);
  const ghost = make('ghost', 'comic', ['dots', 'ghost']).setFloat('dots', dotSize).setFloat('ghost', 1);
  const draft = make('draft', 'draft', ['time', 'hot'], true).setFloat('time', 0).setFloat('hot', 0);
  const hot = make('hot', 'draft', ['time', 'hot'], true).setFloat('time', 0).setFloat('hot', 1);
  const water = make('water', 'water', ['time']).setFloat('time', 0);
  return { solid, ghost, draft, hot, water };
}

export function flat(scene: Scene, r: number, g: number, b: number, a: number, onceOnly = false): ShaderMaterial {
  const m = new ShaderMaterial('flat', scene, 'flat', { ...base, uniforms: ['world', 'viewProjection', 'tint'], needAlphaBlending: true });
  m.setColor4('tint', new Color4(r, g, b, a));
  m.backFaceCulling = false;
  if (onceOnly) { // overlapping shadows must not darken twice
    m.stencil.enabled = true;
    m.stencil.func = Constants.NOTEQUAL; m.stencil.funcRef = 1;
    m.stencil.opStencilDepthPass = Constants.REPLACE;
  }
  return m;
}
