/**
 * The backdrop: the green-black surfaces, or pure black. The founder
 * (2026-10-12): "add a dark mode toggle in settings to make our classic
 * green stuff just pure black. green highlights and green 'found' will
 * remain". Only the surfaces, the raised step and the two borders change
 * (globals.css, `[data-backdrop="black"]`); the accent never does.
 *
 * Kept in the browser, not on the account, the way the app keeps it on
 * the phone (mobile/src/backdrop.ts): it is how this screen looks. The
 * Settings row reads word for word the app's.
 */

export type Backdrop = "green" | "black";

export const BACKDROP_KEY = "cardflare.backdrop";

export const LOOK_HEADING = "Look";
export const PURE_BLACK_LABEL = "Pure black";
export const PURE_BLACK_LINE =
  "Backgrounds go pure black instead of green-black. The green highlights stay.";

/*
 * Pure black is where everybody starts (the founder, 2026-12-26: "make it
 * so the default mode for the app is dark mode for all users"). The page
 * is drawn with data-backdrop="black" on <html> (app/layout.tsx), and
 * green-black is only for somebody who turned Pure black off, which saves
 * "green".
 */
export const DEFAULT_BACKDROP: Backdrop = "black";

/*
 * Run in <head> before the first paint (app/layout.tsx), so a page drawn
 * for somebody who chose green-black never flashes black first. Inline
 * rather than a cookie read on the server: reading a cookie in the root
 * layout would make every page, the static ones too, render per request.
 */
export const BACKDROP_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(
  BACKDROP_KEY,
)})==="green")delete document.documentElement.dataset.backdrop}catch(e){}`;
