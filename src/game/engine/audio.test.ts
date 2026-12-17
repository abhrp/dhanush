import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioEngine } from "./audio";

/** Just enough of Web Audio to follow the gains: each node records what it feeds. */
class FakeParam {
  constructor(public value = 1) {}
  setTargetAtTime(v: number) {
    this.value = v;
  }
  setValueAtTime(v: number) {
    this.value = v;
  }
  linearRampToValueAtTime(v: number) {
    this.value = v;
  }
  cancelScheduledValues() {}
}
class FakeNode {
  gain = new FakeParam();
  threshold = new FakeParam();
  ratio = new FakeParam();
  feeds: unknown[] = [];
  connect<T>(n: T): T {
    this.feeds.push(n);
    return n;
  }
  disconnect() {}
}
class FakeContext {
  state = "running";
  currentTime = 0;
  destination = new FakeNode();
  createGain = () => new FakeNode();
  createDynamicsCompressor = () => new FakeNode();
  resume = async () => {};
}

afterEach(() => vi.unstubAllGlobals());

describe("volume settings", () => {
  it("scale the master and each group, before and after the context exists, and survive mute", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("AudioContext", FakeContext);
    const audio = new AudioEngine(0.8);
    audio.setVolumes({ master: 0.5, music: 0.25 }); // before unlock: kept
    audio.unlock();
    audio.newRound();
    const level = (n: AudioNode | undefined) => (n as unknown as FakeNode).gain.value;
    const effectsBus = (audio.output!.out as unknown as FakeNode).feeds[0] as FakeNode;
    const master = effectsBus.feeds[0] as FakeNode;
    expect(level(master as unknown as AudioNode)).toBeCloseTo(0.4);
    const musicVolume = (audio.musicOutput!.out as unknown as FakeNode).feeds[0] as FakeNode;
    expect(musicVolume.gain.value).toBe(0.25);
    expect(musicVolume.feeds[0]).toBe(master);

    audio.setVolumes({ effects: 0.3, voice: 0, master: 2 });
    expect(effectsBus.gain.value).toBe(0.3);
    expect(level(audio.voiceOutput!.out)).toBe(0);
    expect(master.gain.value).toBeCloseTo(0.8); // clamped to 1 × the engine's volume
    audio.setMuted(true);
    expect(master.gain.value).toBe(0);
    audio.setMuted(false);
    expect(master.gain.value).toBeCloseTo(0.8);
    expect(audio.volumes).toEqual({ master: 1, music: 0.25, effects: 0.3, voice: 0 });

    // A new round's bus feeds the same effects bus, so the setting carries over.
    audio.newRound();
    expect((audio.output!.out as unknown as FakeNode).feeds[0]).toBe(effectsBus);
  });
});
