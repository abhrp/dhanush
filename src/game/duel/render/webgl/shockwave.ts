import { defaultFilterVert, Filter, GlProgram, UniformGroup, type Matrix } from "pixi.js";

/** At most this many rings ripple the world at once. */
const MAX_RINGS = 4;

const FRAGMENT = /* glsl */ `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform highp vec4 uInputClamp;
// Each ring: centre x, y (screen px), radius, strength (px of push).
uniform highp vec4 uRings[${MAX_RINGS}];
uniform float uWidth[${MAX_RINGS}];
uniform float uCount;

void main() {
  highp vec2 g = vTextureCoord * uInputSize.xy + uOutputFrame.xy;
  highp vec2 off = vec2(0.0);
  for (int i = 0; i < ${MAX_RINGS}; i++) {
    if (float(i) >= uCount) break;
    vec4 r = uRings[i];
    highp vec2 d = g - r.xy;
    float dist = length(d);
    if (dist < 0.001) continue;
    // A band around the radius, pushing outward at its leading edge and back behind it.
    float x = (dist - r.z) / uWidth[i];
    float k = x * exp(-x * x * 2.0);
    off -= d / dist * k * r.w;
  }
  highp vec2 uv = (g + off - uOutputFrame.xy) / uInputSize.xy;
  finalColor = texture(uTexture, clamp(uv, uInputClamp.xy, uInputClamp.zw));
}
`;

interface Ring {
  x: number;
  y: number;
  age: number;
  life: number;
  reach: number;
  strength: number;
}

/**
 * Shockwaves: rings of distortion rushing out from a blast (Agneyastra's
 * fireball, Brahmastra, counter clashes), a filter on the whole world that
 * is on only while a ring is alive. Positions in world px.
 */
export class Shockwaves {
  readonly filter: Filter;
  private readonly uniforms: UniformGroup;
  private rings: Ring[] = [];

  constructor() {
    this.uniforms = new UniformGroup({
      uRings: { value: new Float32Array(4 * MAX_RINGS), type: "vec4<f32>", size: MAX_RINGS },
      uWidth: { value: new Float32Array(MAX_RINGS), type: "f32", size: MAX_RINGS },
      uCount: { value: 0, type: "f32" },
    });
    this.filter = new Filter({
      glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment: FRAGMENT, name: "shockwave" }),
      resources: { shockUniforms: this.uniforms },
    });
  }

  /** A ring from (x, y) out to `reach` px over `life` s, pushing up to `strength` px. */
  add(x: number, y: number, reach = 320, life = 0.7, strength = 10): void {
    if (this.rings.length >= MAX_RINGS) this.rings.shift();
    this.rings.push({ x, y, age: 0, life, reach, strength });
  }

  get active(): boolean {
    return this.rings.length > 0;
  }

  update(dt: number, worldToScreen: Matrix): void {
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < r.life);
    const u = this.uniforms.uniforms;
    const rings = u.uRings as Float32Array;
    const widths = u.uWidth as Float32Array;
    const scale = Math.hypot(worldToScreen.a, worldToScreen.b);
    this.rings.forEach((r, i) => {
      const t = r.age / r.life;
      const p = worldToScreen.apply({ x: r.x, y: r.y });
      const ease = 1 - (1 - t) ** 2;
      rings.set([p.x, p.y, r.reach * ease * scale, r.strength * (1 - t) * scale], i * 4);
      widths[i] = (18 + 30 * t) * scale;
    });
    u.uCount = this.rings.length;
  }

  clear(): void {
    this.rings = [];
  }
}
