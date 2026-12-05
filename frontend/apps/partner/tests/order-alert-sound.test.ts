// New-order bell of Partner web: real file, full volume, loops until stopped or 30 s, unlocked by the first gesture.
// Run: cd frontend/apps/partner && npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { createOrderAlertSound, ORDER_ALERT_MAX_MS, ORDER_ALERT_SRC, type AlertAudio, type AlertTimers } from "../app/orderAlertSound";

class FakeAudio implements AlertAudio {
  loop = false;
  volume = 0.2;
  muted = false;
  currentTime = 0;
  playing = false;
  plays: { muted: boolean; loop: boolean; volume: number }[] = [];
  /** Browser autoplay policy: refuse play() until true. */
  allowed: boolean;
  constructor(allowed: boolean) {
    this.allowed = allowed;
  }
  play() {
    this.plays.push({ muted: this.muted, loop: this.loop, volume: this.volume });
    if (!this.allowed) return Promise.reject(new DOMException("blocked", "NotAllowedError"));
    this.playing = true;
    return Promise.resolve();
  }
  pause() {
    this.playing = false;
  }
}

function fakeTimers() {
  const pending = new Map<number, { callback: () => void; ms: number }>();
  let next = 0;
  const timers: AlertTimers = {
    setTimeout: (callback, ms) => {
      next += 1;
      pending.set(next, { callback, ms });
      return next;
    },
    clearTimeout: (handle) => {
      pending.delete(handle as number);
    },
  };
  const fire = () => {
    const due = [...pending.values()];
    pending.clear();
    for (const timer of due) timer.callback();
  };
  return { timers, pending, fire };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

function setup(allowed = true) {
  const audio = new FakeAudio(allowed);
  const clock = fakeTimers();
  let created = 0;
  const sound = createOrderAlertSound({ createAudio: () => { created += 1; return audio; }, timers: clock.timers });
  return { audio, clock, sound, created: () => created };
}

test("rings the shipped file at full volume, looping, for at most about 30 seconds", async () => {
  assert.equal(ORDER_ALERT_SRC, "/order_alert.wav");
  assert.equal(ORDER_ALERT_MAX_MS, 30_000);
  const { audio, clock, sound } = setup();
  sound.start();
  await settle();
  assert.deepEqual(audio.plays, [{ muted: false, loop: true, volume: 1 }]);
  assert.equal(audio.playing, true);
  assert.equal(sound.ringing(), true);
  assert.deepEqual([...clock.pending.values()].map((timer) => timer.ms), [30_000]);
  clock.fire();
  assert.equal(audio.playing, false, "stops by itself after the limit");
  assert.equal(audio.loop, false);
  assert.equal(audio.currentTime, 0);
  assert.equal(sound.ringing(), false);
});

test("stops as soon as the owner touches the order, and the limit timer goes with it", async () => {
  const { audio, clock, sound } = setup();
  sound.start();
  await settle();
  audio.currentTime = 7.5;
  sound.stop();
  assert.equal(audio.playing, false);
  assert.equal(audio.currentTime, 0, "next bell starts from the top");
  assert.equal(clock.pending.size, 0);
});

test("a new bell restarts from the top with a fresh 30-second limit", async () => {
  const { audio, clock, sound } = setup();
  sound.start();
  await settle();
  audio.currentTime = 12;
  sound.start();
  await settle();
  assert.equal(audio.currentTime, 0);
  assert.equal(clock.pending.size, 1);
});

test("first gesture unlocks: the element plays muted, stops, and is unmuted for the real bell", async () => {
  const { audio, sound, created } = setup();
  sound.unlock();
  assert.equal(audio.muted, true);
  await settle();
  assert.deepEqual(audio.plays, [{ muted: true, loop: false, volume: 0.2 }]);
  assert.equal(audio.playing, false);
  assert.equal(audio.muted, false);
  sound.unlock();
  await settle();
  assert.equal(audio.plays.length, 1, "later gestures do nothing");
  sound.start();
  sound.start();
  assert.equal(created(), 1, "one element, created once");
});

test("a bell that starts while the unlock is still playing is not cut off or left muted", async () => {
  const { audio, sound } = setup();
  sound.unlock();
  sound.start();
  await settle();
  assert.equal(audio.playing, true);
  assert.equal(audio.muted, false);
});

test("browser still blocks audio: the caller is told once, and the next gesture rings the pending bell", async () => {
  const { audio, sound } = setup(false);
  let blocked = 0;
  sound.start(() => { blocked += 1; });
  await settle();
  assert.equal(blocked, 1);
  assert.equal(audio.playing, false);
  audio.allowed = true; // the owner clicks somewhere: the page may now play
  sound.unlock();
  await settle();
  assert.equal(audio.playing, true);
  assert.deepEqual(audio.plays.at(-1), { muted: false, loop: true, volume: 1 });
  assert.equal(blocked, 1);
});

test("a blocked bell that was stopped stays quiet on the next gesture", async () => {
  const { audio, sound } = setup(false);
  sound.start();
  await settle();
  sound.stop();
  audio.allowed = true;
  sound.unlock();
  await settle();
  assert.equal(audio.playing, false);
});

test("no Audio (server render): never throws, the caller can fall back", () => {
  let blocked = 0;
  const sound = createOrderAlertSound({ createAudio: () => null, timers: fakeTimers().timers });
  sound.unlock();
  sound.start(() => { blocked += 1; });
  sound.stop();
  assert.equal(blocked, 1);
});
