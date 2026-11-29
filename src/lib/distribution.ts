/**
 * Which store this build is for. The Google Play build (VITE_DISTRIBUTION=play):
 *  - never downloads APK updates itself (Play policy: apps update only through Play),
 *  - does not take the supplier's Waterdrop subscription payment inside the app.
 */
export const isPlayBuild = import.meta.env.VITE_DISTRIBUTION === "play";
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=com.waterdrop.app";
