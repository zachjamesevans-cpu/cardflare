import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A card opens over the screen it was tapped on, the background dimmed,
 * everywhere a card opens (the founder, 2026-11-25), on both platforms.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("a card opens over the page", () => {
  /* "notice how when you click on a card in the feed, it blurs the
     background and stuff. thats what i thought you were building for the
     other elements, such as when you search a card." No sheet: the card
     floats on the blurred screen, closed by a pull down or a swipe from the
     left edge; no X since 2026-12-22 (the founder: "should be able to swipe
     from left hand side to exit"). */
  it("in the app: the Card route floats on a blur, closed by a pull down or a left-edge swipe", () => {
    const app = read("mobile/App.tsx");
    expect(app).toMatch(
      /name="Card"[\s\S]*?options=\{\(\{ route \}\) => \(\{\s*title: "Card",\s*headerShown: false,[\s\S]*?presentation: "transparentModal",[\s\S]*?animation: route\.params\.origin \? "none" : "fade",/,
    );
    const screen = read("mobile/src/screens/card.tsx");
    expect(screen).not.toContain("<FloatClose");
    expect(screen).toMatch(
      /<SwipeToClose\s+onClose=\{\(\) => navigation\.goBack\(\)\}\s+pullZone=\{0\}\s+dragX=\{dragX\}/,
    );
    /* The blur fades as the card is swiped away (2026-12-22). */
    expect(screen).toContain(
      "interpolate(dragX.value, [0, width * 0.8], [1, 0], Extrapolation.CLAMP) *",
    );
    expect(screen).toContain("<FloatBackdrop />");
    expect(screen).toContain(
      "if (event.nativeEvent.contentOffset.y < -90) navigation.goBack();",
    );
    /* Every state of the page in it: the card in hand, waiting, and drawn. */
    expect(screen.match(/<CardOverlay origin=\{origin\}/g)?.length).toBe(3);
  });

  it("on the website: /cards/[cardId] is intercepted into a modal slot, and still a page", () => {
    expect(
      existsSync(join(process.cwd(), "src/app/@modal/(.)cards/[cardId]/page.tsx")),
    ).toBe(true);
    expect(read("src/app/@modal/default.tsx")).toContain("return null;");
    expect(read("src/app/@modal/[...catchAll]/page.tsx")).toContain("return null;");
    expect(read("src/app/layout.tsx")).toContain("{modal}");
    const modal = read("src/components/cards/card-modal.tsx");
    expect(modal).toContain('aria-label="Close card"');
    expect(modal).toContain('event.key === "Escape"');
    expect(modal).toContain("router.back()");
    /* No panel: the card floats on the blurred page, as the zoom does. */
    expect(modal).toContain("bg-black/50 backdrop-blur-[14px]");
    expect(modal).not.toContain("bg-surface");
    expect(existsSync(join(process.cwd(), "src/app/cards/[cardId]/page.tsx"))).toBe(
      true,
    );
  });

  /* A press used to show nothing until the whole card had been read. The
     blur is the slot's layout, so it is up before the card is. */
  it("on the website: a press answers at once, with the blur and the card's shape", () => {
    const slot = "src/app/@modal/(.)cards/[cardId]";
    expect(read(`${slot}/layout.tsx`)).toContain("<CardModal cardId={cardId}>");
    expect(read(`${slot}/page.tsx`)).not.toContain("<CardModal");
    expect(read(`${slot}/loading.tsx`)).toContain("<CardLoading />");
    expect(read("src/app/cards/[cardId]/loading.tsx")).toContain("<CardLoading />");
    /* The placeholder is the first art's own size. */
    const box = "h-[20.5rem] w-60";
    expect(read("src/components/cards/card-loading.tsx")).toContain(box);
    expect(read("src/components/cards/card-art-carousel.tsx")).toContain(box);
  });

  it("on the website: takes the keyboard in with it and gives it back", () => {
    const modal = read("src/components/cards/card-modal.tsx");
    expect(modal).toContain("const opener = document.activeElement;");
    expect(modal).toContain("element.inert = true");
    expect(modal).toContain("element.inert = false");
    expect(modal).toContain("closeButton.current?.focus(");
    expect(modal).toContain("opener.focus(");
  });
});

describe("sheets stand on frosted glass", () => {
  /* "a unified design language where this also kinda blurs into frame",
     then option A: a picture floats on blur, anything you work in stands
     on frosted glass, pages are solid. */
  it("frosts the composer sheet (the card floats on blur instead)", () => {
    expect(read("mobile/src/frosted.tsx")).toContain(
      '<BlurView intensity={70} tint="dark"',
    );
    /* The bottom-anchored sheet's glass runs to the screen's edge
       (2026-12-01). */
    expect(read("mobile/src/screens/flare-composer.tsx")).toContain("<Frosted />");
    expect(read("mobile/src/header.tsx")).toContain("{inSheet ? <Frosted /> : null}");
    /* The composer, the card, and the binder, which floats over the
       screen it came from since 2026-12-17 ("maybe we can make it blur
       the prior screen?"). */
    const app = read("mobile/App.tsx");
    expect(
      app.match(/contentStyle: \{ backgroundColor: "transparent" \}/g),
      /* And the comments since 2026-12-23, so a card opens over them. */
    ).toHaveLength(4);
  });
});

describe("a card reads as one centred column", () => {
  /* "all the text is centered for the card, then market price on left
     hand side." The price block and the section headings centre; the
     rows of a list stay left, to scan. */
  it("centres the price block and the headings, on both", () => {
    const appPrices = read("mobile/src/card-prices.tsx");
    expect(appPrices).toContain('justifyContent: "center", gap: 6 }}>');
    const card = read("mobile/src/screens/card.tsx");
    expect(card).toContain(
      '<View style={{ alignItems: "center" }}>\n        <Title>{heading}</Title>',
    );
    const webPrices = read("src/components/cards/card-prices.tsx");
    expect(webPrices).toContain("flex items-center justify-center gap-1.5");
    expect(read("src/components/cards/card-page.tsx")).toContain(
      "text-center text-xs font-semibold tracking-[0.14em]",
    );
  });
});
