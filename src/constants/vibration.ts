/**
 * Vibration duration constants.
 *
 * All durations are in milliseconds. SESSION_END is a multi-pulse pattern
 * supplied directly to Vibration.vibrate(pattern).
 *
 * Ordering guarantee (Design Property 10):
 *   COUNTDOWN (80 ms) < PAUSE = RESUME (100 ms) < TRANSITION (200 ms)
 *   SESSION_END total active: 400 + 400 = 800 ms > TRANSITION
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 5.1
 */
export const VIBRATION_MS = {
  /**
   * Countdown warning — short double-tap so it feels distinct from transition.
   * [wait, vibrate, wait, vibrate] — two quick 80ms pulses.
   */
  COUNTDOWN:   [0, 80, 80, 80],
  /** Pause — single medium pulse, clearly shorter than transition. */
  PAUSE:      150,
  /** Resume — same as pause. */
  RESUME:     150,
  /**
   * Transition (run→walk or walk→run) — strong single pulse.
   * 400ms is long enough to feel clearly through a hand grip while running.
   */
  TRANSITION: 400,
  /**
   * Session end — three strong pulses so it's unmistakably "done".
   * [wait, vibrate, wait, vibrate, wait, vibrate]
   * Total active: 400 + 400 + 400 = 1200ms, very distinct from transition.
   */
  SESSION_END: [0, 400, 200, 400, 200, 400],
} as const;

/** AsyncStorage keys used across the app. */
export const STORAGE_KEYS = {
  PLANS:    '@rwit/plans',
  WEEKS:    '@rwit/weeks',
  SETTINGS: '@rwit/settings',
} as const;
