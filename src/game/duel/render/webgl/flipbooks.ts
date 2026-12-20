import { Container, Sprite, type Texture } from "pixi.js";
import type { Atlas } from "./atlas";

/** How a flipbook plays. Times in seconds of game time (so it slows with the duel's slow motion). */
export interface PlayOptions {
  /** Size: 1 draws a cell at its rendered 256 px (2.8 m of sim). */
  scale?: number;
  tint?: number;
  alpha?: number;
  /** "add" for the fire passes (light), "normal" for smoke, dust and mist. */
  blend?: "add" | "normal";
  /** Playback rate (1: the animation's own fps). */
  speed?: number;
  /** Looping animations loop for this long; others end here, if they have not already. Default once through. */
  life?: number;
  /** Fade out over the last this many seconds. */
  fadeOut?: number;
  /** Fade in over the first this many seconds. */
  fadeIn?: number;
  flipX?: boolean;
  rotation?: number;
  /** Height relative to width (below 1: lower and wider, e.g. a fire spread on the ground). */
  squash?: number;
}

/** A flipbook playing: move its sprite to follow something; stop() ends it (fading out if asked). */
export interface Play {
  readonly sprite: Sprite;
  frames: Texture[];
  fps: number;
  loop: boolean;
  t: number;
  life: number;
  o: PlayOptions;
}

/**
 * The astras' flipbooks (fx-astra: Mantaflow fire, smoke, dust and mist,
 * rendered by tools/blender/flipbooks.py), played as sprites in the world.
 * Nothing plays until the atlas arrives (after Begin); callers draw their
 * own fallback meanwhile (`ready`).
 */
export class Flipbooks {
  readonly view = new Container();
  private atlas: Atlas | null = null;
  private plays: Play[] = [];
  private readonly pool: Sprite[] = [];

  useAtlas(atlas: Atlas | null): void {
    this.atlas = atlas;
    if (!atlas) this.clear();
  }

  get ready(): boolean {
    return !!this.atlas;
  }

  /** A single frame (a still such as "naga_head"), or null before the atlas arrives. */
  frame(name: string): Texture | null {
    return this.atlas?.manifest.frames[name] ? this.atlas.frame(name) : null;
  }

  /** Whether the atlas has an animation (e.g. "fireball_fire"). */
  has(anim: string): boolean {
    return !!(this.atlas?.manifest.animations[anim] ?? this.atlas?.manifest.frames[anim]);
  }

  /** Start an animation at (x, y), its pivot (the sim's foot) there. Null if it can't play yet. */
  play(anim: string, x: number, y: number, o: PlayOptions = {}): Play | null {
    const atlas = this.atlas;
    const spec = atlas?.manifest.animations[anim];
    if (!atlas || !spec) return null;
    const frames = atlas.animation(anim);
    if (!frames.length) return null;
    const sprite = this.pool.pop() ?? new Sprite();
    sprite.position.set(x, y);
    sprite.scale.set((o.flipX ? -1 : 1) * (o.scale ?? 1), (o.scale ?? 1) * (o.squash ?? 1));
    sprite.rotation = o.rotation ?? 0;
    sprite.tint = o.tint ?? 0xffffff;
    sprite.blendMode = o.blend ?? "normal";
    sprite.visible = true;
    const fps = spec.fps * (o.speed ?? 1);
    const loop = !!spec.loop && o.life !== undefined;
    const life = loop ? o.life! : Math.min(o.life ?? Infinity, frames.length / fps);
    this.view.addChild(sprite);
    const p: Play = { sprite, frames, fps, loop, t: 0, life, o };
    this.plays.push(p);
    this.show(p);
    return p;
  }

  /** End a play now, or over its fade-out. */
  stop(p: Play): void {
    p.life = Math.min(p.life, p.t + (p.o.fadeOut ?? 0));
  }

  update(dt: number): void {
    for (const p of this.plays) {
      p.t += dt;
      if (p.t < p.life) this.show(p);
    }
    const done = this.plays.filter((p) => p.t >= p.life);
    if (!done.length) return;
    for (const p of done) {
      p.sprite.visible = false;
      this.view.removeChild(p.sprite);
      this.pool.push(p.sprite);
    }
    this.plays = this.plays.filter((p) => p.t < p.life);
  }

  /** How many are playing (perf overlay, tests). */
  get count(): number {
    return this.plays.length;
  }

  clear(): void {
    for (const p of this.plays) {
      this.view.removeChild(p.sprite);
      this.pool.push(p.sprite);
    }
    this.plays = [];
  }

  destroy(): void {
    this.clear();
    for (const s of this.pool) s.destroy();
    this.view.destroy({ children: true });
  }

  private show(p: Play): void {
    const n = p.frames.length;
    const i = Math.floor(p.t * p.fps);
    const texture = p.frames[p.loop ? i % n : Math.min(n - 1, i)];
    if (p.sprite.texture !== texture) {
      p.sprite.texture = texture;
      p.sprite.anchor.copyFrom(texture.defaultAnchor ?? { x: 0.5, y: 0.5 });
    }
    const { fadeIn = 0, fadeOut = 0, alpha = 1 } = p.o;
    let k = 1;
    if (fadeIn > 0) k = Math.min(k, p.t / fadeIn);
    if (fadeOut > 0) k = Math.min(k, (p.life - p.t) / fadeOut);
    p.sprite.alpha = alpha * Math.max(0, Math.min(1, k));
  }
}
