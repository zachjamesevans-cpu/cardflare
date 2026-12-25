import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Dimensions, View, type StyleProp, type ViewStyle } from "react-native";

import { useAwake } from "./awake";
import { FilmWindow, type RowPlace } from "./film-window";

/**
 * The React half of film-window.ts: a long list's rows, each saying to
 * the art inside it whether to be live.
 *
 * True anywhere that is not in such a row, so a profile, a sheet and the
 * shop draw exactly as they always did.
 */
const FilmsLive = createContext(true);

/** Whether live art drawn here should be running (see film-window.ts). */
export function useFilmsLive(): boolean {
  return useContext(FilmsLive);
}

/** One per list, for the screen's life. The screen feeds it the scroll. */
export function useFilmWindow(range?: { ahead: number; behind: number }): FilmWindow {
  const [films] = useState(
    () => new FilmWindow(Dimensions.get("window").height, range?.ahead, range?.behind),
  );
  const awake = useAwake();
  useEffect(() => films.setAwake(awake), [films, awake]);
  return films;
}

/**
 * One row. It must be a direct child of the list whose place `listAt`
 * was given, because its own place is measured inside that.
 *
 * `first` is a row on the opening screen: live from its first frame
 * rather than from its first measurement, so nothing at the top fades in
 * late. Only this row's art draws again when the answer changes.
 */
export function NearFilms({
  films,
  first = false,
  style,
  children,
}: {
  films: FilmWindow;
  first?: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const place = useRef<RowPlace | null>(null);
  const [live, setLive] = useState(first);
  const look = useCallback(() => {
    const at = place.current;
    if (at) setLive((was) => films.keeps(at, was));
  }, [films]);
  useEffect(() => films.watch(look), [films, look]);

  return (
    <View
      style={style}
      onLayout={(event) => {
        const { y, height } = event.nativeEvent.layout;
        place.current = { y, height };
        look();
      }}
    >
      <FilmsLive.Provider value={live}>{children}</FilmsLive.Provider>
    </View>
  );
}
