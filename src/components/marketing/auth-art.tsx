import { IntroScene } from "@/components/onboarding/intro-scenes";
import { cn } from "@/lib/cn";

/**
 * The homepage's art beside the sign-in and sign-up forms, on a wide
 * screen only: the hero's line over the intro's first scene, a Flare
 * going up and the followers' answer. Below lg it is not drawn at all,
 * so on a phone the form is still the first thing on the page.
 *
 * It sits to the left of the form but after it in the page, so a
 * screen reader meets the form first. The scene is a picture of the
 * app (aria-hidden in IntroScene); the sentence under it says what it
 * shows.
 */
export function AuthArt({
  className,
  headline = true,
}: {
  className?: string;
  /* Off where the page already says its own pitch beside the form
     (sign-up's "Find your cards. Meet nearby. Trade in person."), so
     two headlines do not stand side by side saying the same thing. */
  headline?: boolean;
}) {
  return (
    <div
      className={cn(
        "hidden w-full max-w-md shrink-0 flex-col items-start gap-8 lg:order-first lg:flex",
        className,
      )}
    >
      {headline && (
        <p className="text-5xl leading-[1.05] font-bold tracking-tight text-balance text-text-primary xl:text-6xl">
          Find the card.
          <br />
          <span className="text-accent">Make the trade.</span>
        </p>
      )}
      <IntroScene card="post" game="one-piece" />
      <p className="sr-only">
        A Flare going up for three cards, with likes and comments from followers.
      </p>
    </div>
  );
}
