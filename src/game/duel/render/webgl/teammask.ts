import { Filter, GlProgram, Matrix, TextureMatrix, UniformGroup, type FilterSystem, type RenderSurface, type Sprite, type Texture } from "pixi.js";

/**
 * Draws only some of the horses in the team sprite (I6). The team is one
 * sprite (tools/blender/horse.py), so a fallen horse can't simply be hidden:
 * its atlas has a mask pass whose flags say, for each pixel, which horse it
 * shows (R, G, B set for every horse but the far one, the far two, the far
 * three: so the number of flags set is the horse's index, 0 far … 3 near).
 * This filter keeps the pixels whose horse index is in [lo, hi]: the
 * standing team (horses fall far side first) or one horse alone (the one
 * falling).
 *
 * The mask is read through the sprite's own transform and frame, as PixiJS's
 * MaskFilter reads a mask sprite, so it follows the sprite through the
 * camera, the enemy's mirroring and every gait frame. The lighting pass
 * draws the same sprite with its normal map: the mask applies to that too.
 */
const VERTEX = `in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vMaskCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
uniform mat3 uFilterMatrix;

void main(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
  vMaskCoord = (uFilterMatrix * vec3(vTextureCoord, 1.0)).xy;
}
`;

const FRAGMENT = `in vec2 vTextureCoord;
in vec2 vMaskCoord;
uniform sampler2D uTexture;
uniform sampler2D uMaskTexture;
uniform vec2 uKeep;
out vec4 finalColor;

void main(void) {
  vec4 colour = texture(uTexture, vTextureCoord);
  vec4 m = texture(uMaskTexture, vMaskCoord);
  float keep = 1.0; // where there is no mask, nothing of the team is drawn either
  if (m.a > 0.004) {
    // The page is straight (unpremultiplied) with clear texels around each frame: dividing by the
    // filtered alpha recovers the flags at a frame's soft edge.
    vec3 flags = step(0.5, m.rgb / m.a);
    float index = flags.r + flags.g + flags.b;
    keep = step(uKeep.x - 0.5, index) * step(index, uKeep.y + 0.5);
  }
  finalColor = colour * keep;
}
`;

export class TeamMask extends Filter {
  private readonly uniforms: UniformGroup;
  private readonly mapping: TextureMatrix;

  /**
   * @param sprite the team sprite this filter is on
   * @param mask its current frame's twin in the mask pass (set again as the frame changes)
   */
  constructor(
    private readonly sprite: Sprite,
    private mask: Texture,
  ) {
    const uniforms = new UniformGroup({
      uFilterMatrix: { value: new Matrix(), type: "mat3x3<f32>" },
      uKeep: { value: new Float32Array([0, 3]), type: "vec2<f32>" },
    });
    super({
      glProgram: GlProgram.from({ vertex: VERTEX, fragment: FRAGMENT, name: "team-mask" }),
      clipToViewport: false,
      resources: { teamMaskUniforms: uniforms, uMaskTexture: mask.source },
    });
    this.uniforms = uniforms;
    this.mapping = new TextureMatrix(mask);
  }

  /** Keep the horses with index lo…hi (0 far … 3 near), reading this frame's mask. */
  set(mask: Texture, lo: number, hi: number): void {
    this.mask = mask;
    const keep = this.uniforms.uniforms.uKeep as Float32Array;
    keep[0] = lo;
    keep[1] = hi;
  }

  override apply(filters: FilterSystem, input: Texture, output: RenderSurface, clear: boolean): void {
    this.mapping.texture = this.mask;
    this.mapping.update();
    filters
      .calculateSpriteMatrix(this.uniforms.uniforms.uFilterMatrix as Matrix, this.sprite)
      .prepend(this.mapping.mapCoord);
    this.resources.uMaskTexture = this.mask.source;
    filters.applyFilter(this, input, output, clear);
  }

  override destroy(destroyPrograms = false): void {
    this.mapping.destroy();
    super.destroy(destroyPrograms);
  }
}

/** The horse indices to keep for a team of `left` horses (they fall far side first). */
export function standing(left: number): [number, number] {
  return [4 - left, 3];
}

/** The index of the horse that fell when the team went down to `left`. */
export function fallenIndex(left: number): number {
  return 3 - left;
}
