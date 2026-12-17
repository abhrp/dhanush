import {
  Container,
  defaultFilterVert,
  Filter,
  GlProgram,
  Matrix,
  RenderTexture,
  Sprite,
  UniformGroup,
  type Renderer,
} from "pixi.js";
import { MAX_POINT_LIGHTS, lightAt, type LightRig, type PointLight } from "../lights";
import { twin } from "./atlas";

/**
 * Deferred 2D lighting for the actor layer (chariots, horses, archers,
 * charioteers).
 *
 * Each frame the layer is drawn a second time into a screen-sized normal
 * buffer, with every atlas sprite's texture swapped for its normal-map twin.
 * Anything without a twin (live strings and reins, drawn parts) is drawn
 * black there, which the filter reads as "leave unlit". The filter on the
 * layer then multiplies each colour pixel by the rig's light for the normal
 * beneath it (render/lights.ts gives the same sum in TypeScript, tested).
 *
 * The enemy chariot is drawn mirrored, so its normals' x is flipped: the
 * filter flips x on the side of the field (left or right of `split`) whose
 * chariot faces left.
 */

const FRAGMENT = /* glsl */ `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform sampler2D uNormals;
uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;

uniform highp vec2 uScreen;
uniform highp float uSplit;
uniform vec2 uFlip;
uniform vec3 uSky;
uniform vec3 uGround;
uniform vec3 uKeyDir;
uniform vec3 uKeyColour;
uniform vec3 uRim;
uniform vec3 uBase;
uniform float uStrength;
uniform float uDebug;
// Point lights: x, y and reach in screen px, intensity; and colour.
uniform highp vec4 uPoints[${MAX_POINT_LIGHTS}];
uniform vec3 uPointColours[${MAX_POINT_LIGHTS}];
uniform float uPointCount;

vec3 points(vec3 n, vec2 g) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${MAX_POINT_LIGHTS}; i++) {
    if (float(i) >= uPointCount) break;
    vec4 p = uPoints[i];
    vec2 d = p.xy - g;
    float att = max(0.0, 1.0 - length(d) / p.z);
    vec3 l = normalize(vec3(d.x, -d.y, p.z * 0.25));
    sum += uPointColours[i] * p.w * att * att * (max(dot(n, l), 0.0) * 0.7 + 0.3);
  }
  return sum;
}

void main() {
  vec4 c = texture(uTexture, vTextureCoord);
  vec2 g = vTextureCoord * uInputSize.xy + uOutputFrame.xy;
  vec4 nm = texture(uNormals, g / uScreen);
  if (uDebug > 0.5) { finalColor = vec4(nm.rgb, 1.0) * c.a; return; }
  if (c.a <= 0.0) { finalColor = c; return; }
  // No normal here (a part without a normal map, drawn black): the flat light, facing the camera.
  if (nm.a < 0.5 || nm.b < 0.25) { finalColor = vec4(c.rgb * (uBase + points(vec3(0.0, 0.0, 1.0), g)), c.a); return; }
  vec3 n = normalize(nm.rgb / nm.a * 2.0 - 1.0);
  if ((g.x < uSplit ? uFlip.x : uFlip.y) > 0.5) n.x = -n.x;
  vec3 light = mix(uGround, uSky, n.y * 0.5 + 0.5)
    + uKeyColour * max(dot(n, uKeyDir), 0.0)
    + uRim * pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
  finalColor = vec4(c.rgb * (mix(uBase, light, uStrength) + points(n, g)), c.a);
}
`;

/** Seconds for the lighting to fade in once the normal maps arrive. */
const FADE_S = 1;

export class ActorLighting {
  readonly filter: Filter;
  private readonly uniforms: UniformGroup;
  private buffer: RenderTexture | null = null;
  /** The buffer's size and resolution (recreated when they change). */
  private bufferKey = "";
  private strength = 0;
  /** The light on a camera-facing surface: the whole layer's tint while unlit (Low quality, or before the normal maps). */
  private base = 0xffffff;
  private readonly transform = new Matrix();
  private readonly swapped: [Sprite, Sprite["texture"]][] = [];
  private readonly blacked: [Container, number][] = [];
  /** Show the normal buffer instead of the lit colour (?lightdebug). */
  debug = false;

  constructor(private readonly renderer: Renderer) {
    this.uniforms = new UniformGroup({
      uScreen: { value: new Float32Array([1, 1]), type: "vec2<f32>" },
      uSplit: { value: 0, type: "f32" },
      uFlip: { value: new Float32Array([0, 1]), type: "vec2<f32>" },
      uSky: { value: new Float32Array([1, 1, 1]), type: "vec3<f32>" },
      uGround: { value: new Float32Array([1, 1, 1]), type: "vec3<f32>" },
      uKeyDir: { value: new Float32Array([0, 0, 1]), type: "vec3<f32>" },
      uKeyColour: { value: new Float32Array([0, 0, 0]), type: "vec3<f32>" },
      uRim: { value: new Float32Array([0, 0, 0]), type: "vec3<f32>" },
      uBase: { value: new Float32Array([1, 1, 1]), type: "vec3<f32>" },
      uStrength: { value: 0, type: "f32" },
      uDebug: { value: 0, type: "f32" },
      uPoints: { value: new Float32Array(4 * MAX_POINT_LIGHTS), type: "vec4<f32>", size: MAX_POINT_LIGHTS },
      uPointColours: { value: new Float32Array(3 * MAX_POINT_LIGHTS), type: "vec3<f32>", size: MAX_POINT_LIGHTS },
      uPointCount: { value: 0, type: "f32" },
    });
    this.filter = new Filter({
      glProgram: GlProgram.from({ vertex: defaultFilterVert, fragment: FRAGMENT, name: "actor-lighting" }),
      resources: { lightUniforms: this.uniforms, uNormals: RenderTexture.EMPTY.source },
    });
    this.filter.enabled = false;
  }

  /** This frame's point lights (already the strongest few), in world px, placed through `layerToScreen`. */
  setPoints(lights: readonly PointLight[], layerToScreen: Matrix): void {
    const u = this.uniforms.uniforms;
    const pos = u.uPoints as Float32Array;
    const col = u.uPointColours as Float32Array;
    const scale = Math.hypot(layerToScreen.a, layerToScreen.b);
    const n = Math.min(lights.length, MAX_POINT_LIGHTS);
    for (let i = 0; i < n; i++) {
      const l = lights[i];
      const p = layerToScreen.apply({ x: l.x, y: l.y });
      pos.set([p.x, p.y, l.radius * scale, l.intensity], i * 4);
      col.set(l.colour, i * 3);
    }
    u.uPointCount = n;
  }

  /** Light for the scene's time of day. */
  setRig(rig: LightRig): void {
    const u = this.uniforms.uniforms;
    (u.uSky as Float32Array).set(rig.sky);
    (u.uGround as Float32Array).set(rig.ground);
    (u.uKeyDir as Float32Array).set(rig.key.dir);
    (u.uKeyColour as Float32Array).set(rig.key.colour);
    (u.uRim as Float32Array).set(rig.rim);
    const b = lightAt(rig, [0, 0, 1]).map((v) => Math.min(1, v));
    (u.uBase as Float32Array).set(b);
    this.base = (Math.round(b[0] * 255) << 16) | (Math.round(b[1] * 255) << 8) | Math.round(b[2] * 255);
  }

  /**
   * Before the frame is drawn: fade toward lit (when `on` and some sprite has
   * its normal map) or unlit, and draw the layer's normals into the buffer.
   * `layerToScreen` maps the layer's coordinates to the screen (the camera),
   * `split` is the screen x between the chariots, and `flip` says which side
   * (left, right) is drawn mirrored.
   */
  update(layer: Container, layerToScreen: Matrix, split: number, flip: readonly [boolean, boolean], dt: number, on: boolean): void {
    // Swap in the normal maps (and black out what has none) for the buffer pass.
    layer.tint = 0xffffff;
    let lit = 0;
    if (on) {
      const visit = (c: Container) => {
        if (!c.visible) return;
        if (c instanceof Sprite) {
          const n = twin(c.texture, "normal");
          if (n) {
            this.swapped.push([c, c.texture]);
            c.texture = n;
            lit++;
          } else {
            this.blacked.push([c, c.tint]);
            c.tint = 0x000000;
          }
        } else if (c.children.length === 0) {
          this.blacked.push([c, c.tint]);
          c.tint = 0x000000;
        }
        for (const child of c.children) visit(child);
      };
      visit(layer);
    }

    // Fade in once there is something to light; off at once otherwise (the buffer would be stale).
    this.strength = lit > 0 ? Math.min(1, this.strength + dt / FADE_S) : 0;
    if (this.strength > 0) {
      const { width, height } = this.renderer.screen;
      const res = this.renderer.resolution;
      const key = `${width}x${height}@${res}`;
      if (!this.buffer || this.bufferKey !== key) {
        // The old one may still be bound to the filter: free it a little later.
        const old = this.buffer;
        if (old) setTimeout(() => old.destroy(true), 500);
        this.buffer = RenderTexture.create({ width, height, resolution: res, antialias: false });
        this.bufferKey = key;
      }
      this.filter.enabled = false; // not in its own buffer pass
      this.transform.copyFrom(layerToScreen);
      this.renderer.render({ container: layer, target: this.buffer, clear: true, clearColor: [0, 0, 0, 0], transform: this.transform });
      if (this.filter.resources.uNormals !== this.buffer.source) this.filter.resources.uNormals = this.buffer.source;
      const u = this.uniforms.uniforms;
      (u.uScreen as Float32Array).set([width, height]);
      u.uSplit = split;
      (u.uFlip as Float32Array).set([flip[0] ? 1 : 0, flip[1] ? 1 : 0]);
      u.uDebug = this.debug ? 1 : 0;
      u.uStrength = this.strength;
    }
    this.filter.enabled = this.strength > 0;
    // Unlit: the time of day's light as a flat tint (the filter starts from the same colour as it fades in).
    layer.tint = this.filter.enabled ? 0xffffff : this.base;

    for (const [s, t] of this.swapped) s.texture = t;
    for (const [c, tint] of this.blacked) c.tint = tint;
    this.swapped.length = 0;
    this.blacked.length = 0;
  }

  /** This frame's normal buffer (its alpha is the actors' silhouette) and how far the lighting has faded in; null while unlit. */
  get silhouette(): { texture: RenderTexture; strength: number } | null {
    return this.filter.enabled && this.buffer ? { texture: this.buffer, strength: this.strength } : null;
  }

  destroy(): void {
    this.buffer?.destroy(true);
    this.buffer = null;
    this.filter.destroy();
  }
}
