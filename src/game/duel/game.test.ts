import { describe, expect, it } from "vitest";
import { FIRST_DUEL } from "../data/duels";
import { Input } from "../engine/input";
import type { GameContext } from "../engine/types";
import { createDuelGame, type DuelEvent } from "./game";
import { STAGE_H, STAGE_W } from "./layout";
import type { SoundName } from "./sfx";

describe("duel sounds", () => {
  it("nothing plays after the death call, through the slow-motion ending", () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const played: SoundName[] = [];
      const events: DuelEvent[] = [];
      const game = createDuelGame({
        duel: FIRST_DUEL,
        slot: 10, // a quick, busy duel: arrows are still flying when it ends
        seed,
        sound: { play: (name) => played.push(name) },
      });
      const ctx: GameContext<DuelEvent> = {
        width: STAGE_W,
        height: STAGE_H,
        input: new Input(() => ({ x: 0, y: 0 })),
        emit: (e) => events.push(e),
      };
      game.reset(ctx);
      // The player keeps loosing arrows every 40 steps, alternating flat shots
      // with high lobs, so some are always in the air when the duel ends.
      const p = ctx.input.pointer;
      for (let i = 0; i < 60 * 120 && !events.some((e) => e.type === "end"); i++) {
        const k = i % 40;
        const lob = Math.floor(i / 40) % 2 === 1;
        p.down = k < 12;
        p.x = k === 0 ? 400 : lob ? 330 : 270;
        p.y = k === 0 ? 300 : lob ? 375 : 330;
        game.update(1 / 60, ctx);
      }

      expect(events.at(-1)).toMatchObject({ type: "end" });
      const death = played.findIndex((n) => n === "defeat" || n === "victory");
      expect(death).toBeGreaterThan(-1);
      expect(played.slice(death + 1)).toEqual([]);
      expect(played).toContain("draw");
      expect(played).toContain("shoot");
      expect(played).toContain("hitBody");
    }
  });
});
