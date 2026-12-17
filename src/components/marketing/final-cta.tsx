import { HeroCtas } from "@/components/marketing/places";
import { Section } from "@/components/ui/section";

/**
 * The last word, for whoever read to the end, and the two doors.
 *
 * It repeated the hero's headline word for word. The founder's website
 * pass (2026-12-16): the page sells what the app is now, so the close
 * says the first thing to do in it, the intro's own last button.
 */
export function FinalCta() {
  return (
    <Section
      labelledBy="final-cta-title"
      padding="py-12 md:py-16"
      className="bg-flare-wash"
    >
      <div className="flex flex-col items-center gap-5 text-center">
        <h2
          id="final-cta-title"
          className="text-[2.5rem] leading-[1.05] font-bold tracking-tight text-text-primary sm:text-5xl"
        >
          Your next card is in
          <br />
          <span className="text-accent">somebody&rsquo;s binder.</span>
        </h2>
        <p className="max-w-md text-lg text-pretty text-text-secondary">
          Post your first Flare and see who has it. Free for players.
        </p>
        <HeroCtas analyticsEvent="final_cta_clicked" />
      </div>
    </Section>
  );
}
