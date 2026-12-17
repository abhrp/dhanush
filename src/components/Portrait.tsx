"use client";

import type { CSSProperties } from "react";
import { ARCHERS, type ArcherId } from "@/game/data/archers";
import { PORTRAITS } from "@/game/data/art";
import { asset } from "@/game/engine/assets";
import styles from "./DuelScreen.module.css";

/**
 * An archer's rendered portrait (public/portraits, tools/blender/portraits.ts)
 * in a frame of his colours; just the colours where he has none yet.
 * `facing` "left" mirrors it, so two archers can face each other.
 */
export function Portrait({ id, large = false, facing = "right" }: { id: ArcherId; large?: boolean; facing?: "left" | "right" }) {
  const a = ARCHERS[id];
  const style = { "--robe": a.robe, "--banner": a.banner, "--trim": a.trim } as CSSProperties;
  return (
    <span className={`${styles.portrait} ${large ? styles.portraitLarge : ""}`} style={style} aria-hidden>
      {PORTRAITS.has(id) && (
        // A plain <img>: a static export serves these files as they are (no image optimizer).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={facing === "left" ? styles.portraitMirror : undefined}
          src={asset(`/portraits/${id}.webp`)}
          alt=""
          loading="lazy"
          decoding="async"
        />
      )}
    </span>
  );
}
