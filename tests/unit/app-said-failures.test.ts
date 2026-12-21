import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * What the app says when something did not work, and what it keeps.
 *
 * There is no renderer for React Native here, so this reads the source,
 * as the other app tests do. How it looks is for a phone to say.
 */

const read = (path: string) =>
  readFileSync(resolve(import.meta.dirname, "../../mobile", path), "utf8");
const part = (source: string, start: string, end: string) => {
  const from = source.indexOf(start);
  expect(from).toBeGreaterThan(-1);
  const to = source.indexOf(end, from + start.length);
  expect(to).toBeGreaterThan(-1);
  return source.slice(from, to);
};

describe("a failure is not an answer", () => {
  it("the room is only missing when the server said so", () => {
    const room = read("src/screens/room.tsx");
    expect(room).toContain(
      '{dead ? "No room on that code" : "Could not reach the room"}',
    );
  });

  it("a search that could not be asked says that, with Try again", () => {
    const search = read("src/screens/search.tsx");
    const unasked = part(search, "{unasked ? (", ") : null}");
    expect(unasked).toContain("Could not search.");
    expect(unasked).toContain('accessibilityLabel="Try again"');
    expect(search).toContain(
      "failed: value === null ? [...base.failed, key] : base.failed,",
    );
  });

  it("a refresh that failed does not sign the Feed out", () => {
    const home = read("src/screens/home.tsx");
    /* Null only for a phone with no account on it. */
    expect(home.match(/setMe\(null\)/g)).toHaveLength(1);
    expect(home).toMatch(/setGuest\(true\);\s+setMe\(null\);/);
  });

  it("an unread block list is never drawn as an empty one", () => {
    expect(read("src/screens/settings.tsx")).toContain(
      "Could not load this list right now. Try again in a moment.",
    );
  });
});

describe("a button that did nothing says so", () => {
  const home = read("src/screens/home.tsx");

  it("on the Feed: take down and block", () => {
    expect(home).toContain(
      'Alert.alert("Could not take that down", "Try again in a moment.");',
    );
    expect(home).toContain(
      'Alert.alert("Could not block them", "Try again in a moment.");',
    );
  });

  it("on Nearby: the distance goes back to the one that saved", () => {
    const change = part(home, "const changeMiles = useCallback(", "[load],");
    expect(change).toContain("setNearbyMiles(savedMiles.current);");
    expect(change).toContain("Could not change the distance. Try again in a moment.");
  });

  it("on the Room tab: joining and unfollowing", () => {
    const room = read("src/screens/room.tsx");
    expect(room).toContain("Could not join. Try again in a moment.");
    expect(room).toContain("Could not unfollow that store. Try again in a moment.");
    expect(room).toContain("<ErrorLine message={localError} />");
  });

  it("in the picture picker", () => {
    const pictures = read("src/change-picture.ts");
    for (const call of pictures.matchAll(
      /await ImagePicker\.launchImageLibraryAsync/g,
    )) {
      expect(pictures.slice(0, call.index).trimEnd()).toMatch(/try \{\s+chosen =$/);
    }
  });
});

describe("nothing typed or scanned is lost", () => {
  it("a comment typed while the last one sends stays", () => {
    expect(read("src/comments-sheet.tsx")).toContain(
      'setDraft((now) => (now === draft ? "" : now));',
    );
  });

  it("a page that will not re-encode is refused, not waited on", () => {
    expect(read("src/card-scanner.tsx")).toMatch(
      /try \{\s+const source = page\.source;\s+const photo = source \? await pageJpeg\(/,
    );
  });
});

describe("the keyboard", () => {
  it("never covers what is being typed or its button", () => {
    expect(read("src/send-offer.tsx")).toContain("<KeyboardAvoidingView");
    expect(read("src/screens/edit-profile.tsx")).toContain(
      "automaticallyAdjustKeyboardInsets",
    );
    const settings = read("src/screens/settings.tsx");
    expect(settings).toContain("automaticallyAdjustKeyboardInsets");
    expect(settings).toContain('keyboardShouldPersistTaps="handled"');
  });
});

describe("the photo question", () => {
  it("names each thing the app really uses a photo for", () => {
    const text = read("app.json").match(/"photosPermission": "([^"]+)"/)?.[1] ?? "";
    for (const use of ["profile picture", "cover", "binder"]) {
      expect(text).toContain(use);
    }
  });
});
