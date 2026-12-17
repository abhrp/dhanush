import { MeshPlane, type Texture } from "pixi.js";
import { pennantEdges } from "../fighter";

const COLS = 12;
const ROWS = 4;

/**
 * A banner cloth as a live mesh: its edges follow the same wind-driven
 * flutter as the canvas pennant (fighter.ts: pennantEdges), so it always
 * matches the gameplay wind. The cloth texture (with its emblem) comes from
 * the banners atlas; streaming the other way shows its reverse, as a real
 * cloth would.
 */
export class Pennant {
  readonly mesh: MeshPlane;

  constructor(texture: Texture) {
    this.mesh = new MeshPlane({ texture, verticesX: COLS, verticesY: ROWS });
  }

  update(time: number, stream: number, strength: number): void {
    const buffer = this.mesh.geometry.getBuffer("aPosition");
    const pos = buffer.data as Float32Array;
    for (let c = 0; c < COLS; c++) {
      const u = c / (COLS - 1);
      const { top, bottom } = pennantEdges(time, stream, strength, u);
      // The cloth is lashed to the staff: the first column starts at it.
      const x0 = u === 0 ? -40 : top[0];
      const x1 = u === 0 ? -40 : bottom[0];
      for (let r = 0; r < ROWS; r++) {
        const v = r / (ROWS - 1);
        const i = (r * COLS + c) * 2;
        pos[i] = x0 + (x1 - x0) * v;
        pos[i + 1] = top[1] + (bottom[1] - top[1]) * v;
      }
    }
    buffer.update();
  }

  destroy(): void {
    this.mesh.destroy();
  }
}
