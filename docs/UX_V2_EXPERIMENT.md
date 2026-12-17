# CardFlare UX v2 experiment (sandbox, 2026-12-17)

A local-only experimental build for the founder to try on a simulator or
a development build before deciding what to keep. Nothing here is merged,
pushed, deployed, published or migrated.

## Where things are

| What              | Where                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Original checkout | `/Users/zacharyevans/cardflare` on `main` at `54d74371`, untouched (its one uncommitted `.gitignore` line is still there)                              |
| Checkpoint        | local tag `checkpoint/pre-ux-v2-2026-12-17`, plus `~/cardflare-checkpoints/2026-12-17-pre-ux-v2/` (git bundle, patch of the uncommitted change, notes) |
| Experiment        | worktree `/Users/zacharyevans/cardflare-ux-v2`, branch `experimental/cardflare-ux-v2` (local only)                                                     |
| Switches          | `mobile/src/lab-flags.ts`; Settings → Experiments (development builds only)                                                                            |

## The switches

Ten independent switches, all **off** by default, and always off outside
a development build (`__DEV__`). The Experiments screen has All on, All
off, Reset to original experience, and one switch each:

| Switch                     | What it changes                                                                                                                                                                                                      | Data                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Enhanced binders           | facts line (owner, cards, pages), privacy line, "N cards match your Flares" / "You have N cards they want", search, Matches only, grid view, page arrows, adjacent-page prefetch, pickup opens on its first new card | real reads                             |
| Enhanced feed              | All / Matches / Events / Stores, a match line and action under Flares, kind labels, one-line live room banner                                                                                                        | real reads                             |
| Mutual matching            | Mutual matches on Nearby, Trade possibilities comparison                                                                                                                                                             | real reads; labelled mock in demo mode |
| Enhanced Nearby            | Nearby ordered by who to trade with; your Flares and binders folded to one row                                                                                                                                       | real reads                             |
| Enhanced events            | match counts under upcoming nights; Who's going grouped by match                                                                                                                                                     | real reads; mock in demo mode          |
| What to bring              | checklist of your cards that people going want                                                                                                                                                                       | real reads; ticks stay on the phone    |
| Enhanced profiles          | "N you want · N of yours wanted" with View matches                                                                                                                                                                   | real reads                             |
| Structured trade proposals | quantities, cash difference, note, propose / accept / counter / decline / mark completed                                                                                                                             | **on the phone only** (AsyncStorage)   |
| Cosmetic improvements      | effect intensity, hold a card to see its art, Reduce Motion holds cosmetics still                                                                                                                                    | local setting                          |
| UI polish                  | binder chip touch targets                                                                                                                                                                                            | none                                   |

The one server write any experiment can make is the existing one: a
Message / Let them know button opens the direct conversation with an
unsent draft. With **Demo mode** on (Settings → Demo mode), that is
answered on the phone too, so the whole experiment can be tried without
anything reaching the server.

## Run it

The experimental build (Metro on port 8090, from the worktree):

```bash
cd /Users/zacharyevans/cardflare-ux-v2/mobile
npx expo start --port 8090
# in another terminal:
/Users/zacharyevans/cardflare-ux-v2/scripts/ux-v2-sim.sh experimental
```

Then in the app: Profile → Settings → Experiments → All on (or pick).

The original build (your usual Metro on 8081, from the original checkout):

```bash
cd /Users/zacharyevans/cardflare/mobile
npx expo start            # if it is not already running
/Users/zacharyevans/cardflare-ux-v2/scripts/ux-v2-sim.sh original
```

On a physical phone, a development build from the worktree
(`npx expo run:ios --device` in `cardflare-ux-v2/mobile`) has the same
bundle id as TestFlight and **replaces** the TestFlight app on that phone
until TestFlight is reinstalled.

## Revert one group

From the worktree (`cd /Users/zacharyevans/cardflare-ux-v2`):

```bash
git revert --no-edit 350b5b53   # polish
git revert --no-edit 884a0d8b   # cosmetics
git revert --no-edit ee0704f3   # proposals
git revert --no-edit 1a9e8ed1   # profiles
git revert --no-edit 22f94a83   # events + what to bring
git revert --no-edit 9dc1f6ca   # feed
git revert --no-edit 7e89350c   # mutual matching + Nearby
git revert --no-edit cad4ffa8   # binders
```

Revert in that order (newest first) if reverting several. The tests
commit (`9c48eaa3`) touches the binder, events and Nearby lab files, so
revert it before any of those three groups. The flags foundation
(`3aa53dc2`) goes last, or never: with every switch off it changes
nothing.

## Remove the experiment

Keep anything first (a branch name costs nothing):

```bash
cd /Users/zacharyevans/cardflare
git branch keep/ux-v2 experimental/cardflare-ux-v2        # optional
git worktree remove /Users/zacharyevans/cardflare-ux-v2   # refuses if it has uncommitted changes
git branch -D experimental/cardflare-ux-v2                # only after the keep branch, if wanted
git tag -d checkpoint/pre-ux-v2-2026-12-17                # optional
```

Then point the simulator back with `defaults delete gg.cardflare.app
RCT_jsLocation` (what `ux-v2-sim.sh original` runs) and stop Metro on 8090.

## Not done, and why

- **Website parity.** The standing rule is both platforms in one round;
  this sandbox is app-only on purpose (the brief is to try it on a
  phone). Anything kept needs its web twin.
- **Game filter on the feed** and **game / set / rarity / colour filters
  in binders**: Feed posts and binder cards do not carry a game, set or
  rarity. Needs server fields.
- **Personal match count on the live room line**: the store peek's
  cards carry no card id.
- **QR codes for binders**: the share link exists (`binderShareUrl`);
  drawing a QR needs a new dependency, which this sandbox avoids.
- **Quantities on What to bring**: `BringCard` has no quantity.
- **Mutual matching cost**: up to one profile read and three binder
  reads per trader, ten traders, cached three minutes. A release wants
  one server route doing it in SQL (`night-matches.ts` already does it
  for a night).
