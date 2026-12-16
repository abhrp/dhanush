import { CanvasSource, Sprite, Texture } from "pixi.js";

/**
 * A sprite whose picture is drawn with the existing Canvas 2D code. It
 * carries today's art into the WebGL scene, region by region, until each
 * region gets real rendered sprites. Only the region's own pixels are
 * uploaded, so small regions (a chariot) are cheap.
 */
export class CanvasLayer {
  readonly sprite = new Sprite();
  private canvas = document.createElement("canvas");
  private g = this.canvas.getContext("2d")!;
  private source: CanvasSource | null = null;
  /** Replaced textures, destroyed a couple of frames later (once no draw call still binds them). */
  private retired: { texture: Texture; frames: number }[] = [];

  /** Redraw the region (x0, y0, w, h) in world units at `res` pixels per unit. */
  draw(res: number, x0: number, y0: number, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): void {
    const pw = Math.max(1, Math.ceil(w * res));
    const ph = Math.max(1, Math.ceil(h * res));
    this.retired = this.retired.filter((r) => (r.frames-- > 0 ? true : (r.texture.destroy(true), false)));
    if (!this.source || this.canvas.width !== pw || this.canvas.height !== ph) {
      // A new canvas and source at the new size: resizing a source in place
      // doesn't reallocate its GPU texture.
      if (this.source) {
        this.retired.push({ texture: this.sprite.texture, frames: 2 });
        this.canvas = document.createElement("canvas");
        this.g = this.canvas.getContext("2d")!;
      }
      this.canvas.width = pw;
      this.canvas.height = ph;
      this.source = new CanvasSource({ resource: this.canvas, resolution: 1 });
      this.sprite.texture = new Texture({ source: this.source });
    }
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, pw, ph);
    g.setTransform(res, 0, 0, res, -x0 * res, -y0 * res);
    paint(g);
    this.source.update();
    this.sprite.position.set(x0, y0);
    this.sprite.width = w;
    this.sprite.height = h;
  }

  destroy(): void {
    for (const r of this.retired) r.texture.destroy(true);
    this.retired = [];
    this.sprite.destroy();
    this.source?.destroy();
  }
}
