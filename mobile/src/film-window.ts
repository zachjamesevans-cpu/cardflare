/**
 * Which rows of a long list draw their live art.
 *
 * The Feed is one ScrollView of up to 120 posts, and an Inferno or
 * Frozen ring on a post is a web view of its own (cosmetic-film.tsx).
 * All of them were alive at once: a hundred little browsers running
 * under a thumb, for the three posts anybody could see.
 *
 * So a row's art is live while the row is near: from AHEAD screens away,
 * which is long before it is seen, so a ring is already drawn when it
 * scrolls on. The founder (2026-12-04), of art arriving late: "it has
 * 'pop in'". It is let go only past BEHIND screens, further than it was
 * taken up, so a thumb wobbling at the line does not start and stop it.
 *
 * With the screen covered or the app away, only what is ON the screen
 * keeps its art. Those rows are what comes back into view first, and
 * drawing them again on the way back would be the same pop-in.
 *
 * Pure: near-films.tsx is the React half, and
 * tests/unit/app-film-window.test.ts runs this one.
 */

/** Screens away, either side, at which a row's art is started. */
export const AHEAD = 2;
/** Screens away, either side, past which it is let go. */
export const BEHIND = 3;
/** How far the list moves before the rows are asked again, in points. */
export const FILM_STEP = 200;

/** Where a row sits in its list. */
export interface RowPlace {
  y: number;
  height: number;
}

export class FilmWindow {
  private top = 0;
  private list = 0;
  private height: number;
  private awake = true;
  private rows = new Set<() => void>();

  private ahead: number;
  private behind: number;

  /** `ahead`/`behind` in screens; a dense grid (the shop) keeps it tight. */
  constructor(height: number, ahead: number = AHEAD, behind: number = BEHIND) {
    this.height = height;
    this.ahead = ahead;
    this.behind = Math.max(behind, ahead);
  }

  /** Whether a row there draws its art, given whether it does now. */
  keeps(row: RowPlace, was: boolean): boolean {
    const above = this.top - (this.list + row.y + row.height);
    const below = this.list + row.y - (this.top + this.height);
    /* Points between the row and the screen; under 0 is on it. */
    const away = Math.max(above, below);
    if (!this.awake) return was && away < 0;
    return away < this.height * (was ? this.behind : this.ahead);
  }

  /** The list moved: `top` is the scroll view's own offset. */
  scrolledTo = (top: number): void => {
    if (top === this.top) return;
    this.top = top;
    this.tell();
  };

  /** Where the list starts inside the scroll view's content. */
  listAt = (y: number): void => {
    if (y === this.list) return;
    this.list = y;
    this.tell();
  };

  /** How tall the scroll view is. */
  sized = (height: number): void => {
    if (height === this.height || height <= 0) return;
    this.height = height;
    this.tell();
  };

  /** The screen is in front and the app is too. */
  setAwake = (awake: boolean): void => {
    if (awake === this.awake) return;
    this.awake = awake;
    this.tell();
  };

  /** Told whenever the answer may have changed; returns the way out. */
  watch(row: () => void): () => void {
    this.rows.add(row);
    return () => {
      this.rows.delete(row);
    };
  }

  private tell(): void {
    for (const row of this.rows) row();
  }
}
