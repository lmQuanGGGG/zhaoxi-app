// New-order bell of Partner web: the same order_alert.wav the Partner app rings (public/order_alert.wav, ~14 s),
// at full volume, looping until the owner touches the order or for at most ORDER_ALERT_MAX_MS.
//
// Browsers refuse audio a page starts on its own until the user has interacted with it (Safari: until that same
// element was played inside a gesture). `unlock()` runs on the first tap / key press anywhere: it plays the element
// muted and stops it, so the bell can start later without a gesture. One element is shared by every
// PartnerOrderAlerts on the page, so two mounted alerts never ring twice.

export const ORDER_ALERT_SRC = "/order_alert.wav";
export const ORDER_ALERT_MAX_MS = 30_000;

/** The part of HTMLAudioElement the bell uses (a fake in tests). */
export type AlertAudio = {
  loop: boolean;
  volume: number;
  muted: boolean;
  currentTime: number;
  play(): Promise<void>;
  pause(): void;
};

export type AlertTimers = {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

export type OrderAlertSound = {
  /**
   * Every user gesture: the first one lets the bell start later on its own; one that comes while a bell the browser
   * refused is pending starts it.
   */
  unlock(): void;
  /**
   * Rings (looping) until `stop()` or `maxMs`; restarts from the top if already ringing. `onBlocked` runs when the
   * file cannot play (browser still blocks audio, file failed to load), so the caller can make another sound.
   */
  start(onBlocked?: () => void): void;
  stop(): void;
  ringing(): boolean;
};

export type OrderAlertSoundOptions = {
  /** Null when the page cannot play audio (server render, no Audio). */
  createAudio: () => AlertAudio | null;
  timers?: AlertTimers;
  maxMs?: number;
};

const defaultTimers: AlertTimers = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createOrderAlertSound({ createAudio, timers = defaultTimers, maxMs = ORDER_ALERT_MAX_MS }: OrderAlertSoundOptions): OrderAlertSound {
  let audio: AlertAudio | null = null;
  let created = false;
  let unlocked = false;
  let ringing = false;
  /** Ringing, but the browser refused to play: the next gesture plays it. */
  let blocked = false;
  /** Bumped by every start/stop, so a late play() result of an earlier bell changes nothing. */
  let generation = 0;
  let limit: unknown = null;

  const element = () => {
    if (!created) {
      created = true;
      audio = createAudio();
    }
    return audio;
  };

  const clearLimit = () => {
    if (limit !== null) timers.clearTimeout(limit);
    limit = null;
  };

  const stop = () => {
    generation += 1;
    ringing = false;
    blocked = false;
    clearLimit();
    const current = audio;
    if (!current) return;
    current.pause();
    current.loop = false;
    current.currentTime = 0;
  };

  const ring = (current: AlertAudio, onBlocked?: () => void) => {
    const bell = generation;
    current.muted = false;
    current.volume = 1;
    current.loop = true;
    current.play().then(() => {
      if (bell === generation) blocked = false;
    }).catch(() => {
      if (bell !== generation || !ringing) return;
      blocked = true;
      onBlocked?.();
    });
  };

  return {
    unlock() {
      const current = element();
      if (!current) return;
      if (ringing) {
        if (blocked) {
          blocked = false;
          unlocked = true;
          ring(current);
        }
        return;
      }
      if (unlocked) return;
      unlocked = true;
      current.muted = true;
      current.play().then(() => {
        // A bell that started meanwhile keeps playing (start() unmuted it).
        if (!ringing) {
          current.pause();
          current.currentTime = 0;
        }
      }).catch(() => {
        unlocked = false;
      }).finally(() => {
        if (!ringing) current.muted = false;
      });
    },
    start(onBlocked) {
      const current = element();
      generation += 1;
      clearLimit();
      ringing = true;
      blocked = false;
      limit = timers.setTimeout(stop, maxMs);
      if (!current) {
        onBlocked?.();
        return;
      }
      current.currentTime = 0;
      ring(current, onBlocked);
    },
    stop,
    ringing: () => ringing,
  };
}

let shared: OrderAlertSound | null = null;

/** The page's bell. On the server (no `window`) it is silent and never touches Audio. */
export function orderAlertSound(): OrderAlertSound {
  shared ??= createOrderAlertSound({
    createAudio: () => {
      if (typeof window === "undefined" || typeof window.Audio !== "function") return null;
      const audio = new window.Audio(ORDER_ALERT_SRC);
      audio.preload = "auto";
      return audio;
    },
  });
  return shared;
}
