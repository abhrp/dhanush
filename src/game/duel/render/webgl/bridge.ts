import { CanvasSource, Sprite, Texture } from "pixi.js";

/**
 * A sprite whose picture is drawn with the existing Canvas 2D code. It
 * carries today's art into the WebGL scene, region by region, until each
 * region gets real rendered sprites. Only the region's own pixels are
 * uploaded, so small regions (a chariot) are cheap.
 */
export class CanvasLayer {
  readonly sprite = new Sprite();
  private readonly canvas = document.createElement("canvas");
  private readonly g = this.canvas.getContext("2d")!;
  private source: CanvasSource | null = null;

  /** Redraw the region (x0, y0, w, h) in world units at `res` pixels per unit. */
  draw(res: number, x0: number, y0: number, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): void {
    const pw = Math.max(1, Math.ceil(w * res));
    const ph = Math.max(1, Math.ceil(h * res));
    if (!this.source) {
      this.canvas.width = pw;
      this.canvas.height = ph;
      this.source = new CanvasSource({ resource: this.canvas, resolution: 1 });
      this.sprite.texture = new Texture({ source: this.source });
    } else if (this.canvas.width !== pw || this.canvas.height !== ph) {
      // Resize in place (the texture follows), so nothing bound is destroyed.
      this.source.resize(pw, ph, 1);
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
    this.sprite.destroy();
    this.source?.destroy();
  }
}
