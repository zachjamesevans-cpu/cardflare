import { IntroScene } from "@/components/onboarding/intro-scenes";
import { PlayWhenSeen } from "@/components/marketing/play-when-seen";
import { Section } from "@/components/ui/section";
import { cn } from "@/lib/cn";
import { INTRO_CARDS } from "@/lib/onboarding/intro";

/**
 * What you can do with cardflare: the app's own intro, on the homepage.
 *
 * The founder (2026-12-16): "We've added a ton to the app. I think the
 * website needs an update on how it looks... And how we sell the app to
 * ppl." The page sold one thing, a Flare reaching the room, and none of
 * what the app is now. The five cards a new player is shown after
 * signing up are the founder's own answer to "if you had to summarize
 * cardflare into the 4-5 most eye catching slides and features", so
 * they are the answer here too: the same words (INTRO_CARDS, which the
 * app twins in mobile/src/intro-copy.ts) and the same moving scenes
 * (IntroScene), each playing as it scrolls into view.
 *
 * The heading keeps the nav's How it works anchor.
 */
export function HowItWorks() {
  return (
    <Section
      id="how-it-works"
      labelledBy="how-it-works-title"
      padding="py-14 md:py-24"
      className="border-t border-border"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <p className="text-xs font-semibold tracking-[0.18em] text-accent uppercase">
          How it works
        </p>
        <h2
          id="how-it-works-title"
          className="max-w-3xl text-3xl font-bold tracking-tight text-balance text-text-primary sm:text-5xl"
        >
          Find it, trade it, show it off.
        </h2>
      </div>

      <ol className="mt-12 flex flex-col gap-14 md:mt-16 md:gap-20">
        {INTRO_CARDS.map((card, index) => (
          <li
            key={card.key}
            className={cn(
              "grid items-center gap-6 md:grid-cols-2 md:gap-16",
              /* Alternating sides on a wide screen; words first on a
                 phone, always. */
              index % 2 === 1 && "md:[&>*:first-child]:order-2",
            )}
          >
            <div className="flex flex-col gap-3">
              <span className="font-mono text-sm text-accent">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="text-2xl font-bold tracking-tight text-balance text-text-primary sm:text-3xl">
                {card.title}
              </h3>
              <p className="max-w-md text-lg text-pretty text-text-secondary">
                {card.body}
              </p>
            </div>
            <PlayWhenSeen className="flex min-h-[300px] items-center justify-center rounded-[var(--radius-card)] border border-border bg-surface px-4 py-8">
              <IntroScene card={card.key} game="one-piece" />
            </PlayWhenSeen>
          </li>
        ))}
      </ol>
    </Section>
  );
}
