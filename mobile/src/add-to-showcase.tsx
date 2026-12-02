import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import {
  type CardHit,
  getGames,
  lastSearchGame,
  rememberSearchGame,
  searchCards,
} from "./api";
import { GameSearchField } from "./game-chips";
import { ALL_GAMES, resolveGameScope, searchPlaceholder } from "./game-scope";
import type { GameSlug } from "./games";
import { colors, radius, spacing } from "./theme";
import { Button, Tap } from "./ui";

/**
 * Putting a card on the Showcase, from the phone: find it, tap it, it
 * is up.
 *
 * One step since the Showcase became the profile's first tab
 * (2026-12-02): dressing it is the Dress view's job, one tap on the
 * card once it is on the grid. The website's AddShowcaseForm is the
 * same single step.
 *
 * The same debounced search the post-flare screen uses, doing a
 * different job: a showcase is "this is what I am proud of", not "I
 * will let this go". Nothing here creates a Flare.
 */
export function AddToShowcase({
  busy,
  onPick,
  onClose,
}: {
  busy: boolean;
  onPick: (cardId: string, printingId: string | null) => void;
  /** Cancel: fold the search away. */
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CardHit[]>([]);

  /* Which game: the chip last tapped on this device, else the first
     game from sign-up - resolved the way the post screen and the
     website resolve it, so one person gets one default everywhere. */
  const [playerGames, setPlayerGames] = useState<string[]>([]);
  const [remembered, setRemembered] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void lastSearchGame().then((value) => {
      if (current) setRemembered(value);
    });
    void getGames()
      .then((result) => {
        if (current) setPlayerGames(result.mine);
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);

  const scope = resolveGameScope({ playerGames, remembered });
  const scopedGame = scope.selected;
  const pickGame = (game: GameSlug | null) => {
    if (game === scopedGame) return;
    const value = game ?? ALL_GAMES;
    setRemembered(value);
    void rememberSearchGame(value);
    /* A new game, a clean field: card names do not carry across games. */
    setQuery("");
    setHits([]);
  };

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }

    /* The same 300ms the post screen uses: long enough that a phone
       keyboard does not fire a query per character. */
    const timer = setTimeout(() => {
      if (scopedGame && !scope.locked && remembered !== scopedGame) {
        setRemembered(scopedGame);
        void rememberSearchGame(scopedGame);
      }
      void searchCards(query.trim(), scopedGame)
        .then((result) => setHits(result.cards))
        .catch(() => setHits([]));
    }, 300);

    return () => clearTimeout(timer);
  }, [query, scopedGame, scope.locked, remembered]);

  return (
    <View style={{ gap: spacing(2) }}>
      <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
        Search for a card to show off
      </Text>
      <GameSearchField
        scope={scope}
        playerGames={playerGames}
        onPick={pickGame}
        value={query}
        onChangeText={setQuery}
        autoFocus
        placeholder={searchPlaceholder(scopedGame)}
      />

      {hits.slice(0, 8).map((hit) => (
        <Tap
          key={hit.id}
          disabled={busy}
          /* The base printing, the website's rule. A card with no
             provider art goes up with no printing at all, which
             renders as the honest empty frame. */
          onPress={() => onPick(hit.id, hit.basePrintingId)}
          style={{
            borderRadius: radius.control,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.elevated,
            padding: spacing(3),
          }}
        >
          <Text style={{ color: colors.textPrimary, fontWeight: "600" }}>
            {hit.name}
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {hit.cardNumber}
          </Text>
        </Tap>
      ))}

      <Button label="Cancel" variant="secondary" onPress={onClose} />
    </View>
  );
}
