import { LaunchView } from "./src/launch-view";
import { gameShortName } from "./src/games";
import { AddCardsScreen } from "./src/screens/add-cards";
import { ShowcaseSearchScreen } from "./src/add-to-showcase";
import { GameHubScreen } from "./src/screens/game-hub";
import { navigationRef } from "./src/navigation-ref";
import { Ionicons } from "@expo/vector-icons";
import {
  DarkTheme,
  NavigationContainer,
  type LinkingOptions,
  type Theme,
} from "@react-navigation/native";
import {
  createBottomTabNavigator,
  type BottomTabBarButtonProps,
} from "@react-navigation/bottom-tabs";
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
} from "@react-navigation/native-stack";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import * as Notifications from "expo-notifications";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { FilmWarmup } from "./src/cosmetic-film";

import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  AppState,
  Linking,
  LogBox,
  Pressable,
  ScrollView,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { PlayerProfileScreen } from "./src/screens/player-profile";
import { InviteScreen } from "./src/screens/invite";
import { noteInviteUrl } from "./src/invite-link";
import { WantedNearYouScreen } from "./src/screens/wanted";
import { NewMessageScreen } from "./src/screens/new-message";
import { WANTED_HEADING } from "./src/nearby-shared";
import { FlarePostScreen } from "./src/screens/flare-post";
import { HuntScreen } from "./src/screens/hunt";
import { RemoteScreen } from "./src/screens/remote";
import { TradeHistoryScreen } from "./src/screens/trade-history";
import { LogTradeScreen } from "./src/screens/log-trade";
import { ProfileScreen } from "./src/screens/profile";
import { EditProfileScreen } from "./src/screens/edit-profile";
import { checkStoreHere } from "./src/youre-here";
import { BinderScreen } from "./src/screens/binder";
import { BindersScreen } from "./src/screens/binders";
import { HuntsScreen } from "./src/screens/hunts";
import { CardScreen } from "./src/screens/card";
import { ChatPickScreen } from "./src/screens/chat-pick";
import { OfferDraftScreen } from "./src/screens/offer-draft";
import { SearchScreen } from "./src/screens/search";
import { SearchLabScreen } from "./src/screens/search-lab";
import { TradersScreen } from "./src/screens/traders";
import { UI_EXPERIMENT } from "./src/ui-experiment";
import { StoreProfileScreen } from "./src/screens/store-profile";
import { StoreChatScreen } from "./src/screens/store-chat";
import { loadMyFace, useMyFace, type MyFace } from "./src/my-face";
import { PlayerAvatar } from "./src/player-avatar";
import { ContactUsScreen, SupportScreen } from "./src/screens/support";
import { WhosGoingScreen } from "./src/screens/whos-going";
import { TradeOfferScreen } from "./src/screens/trade-offer";
import { HomeScreen } from "./src/screens/home";
import { HubScreen } from "./src/screens/hub";
import { InboxScreen } from "./src/screens/inbox";
import { LabScreen } from "./src/screens/lab";
import { ExperimentsScreen } from "./src/screens/experiments";
import { TradeCompareScreen } from "./src/screens/trade-compare";
import { LabBringScreen } from "./src/lab/events-lab";
import { loadLabFlags, useLabFlag } from "./src/lab-flags";
import { DemoShotsScreen, SHOTS } from "./src/screens/demo-shots";
import { ReplayIntro } from "./src/intro";
import { queueSpotlight } from "./src/spotlight";
import { queueTours } from "./src/tour";
import { keepNavigation, takeNavigation } from "./src/backdrop";
import { demoOn, demoReady, takeQueuedShot } from "./src/demo/demo-mode";
import { FlareComposer } from "./src/screens/flare-composer";
import { LocalScreen } from "./src/screens/local";
import { NightMatchesScreen } from "./src/screens/night-matches";
import { NightPlayerScreen } from "./src/screens/night-player";
import { NightsCodeButton, NightsScreen } from "./src/screens/nights";
import { RoomTab } from "./src/screens/room";
import { ThreadScreen } from "./src/screens/thread";
import { ScanScreen } from "./src/screens/scan";
import { SettingsScreen } from "./src/screens/settings";
import { ShopScreen } from "./src/screens/shop";
import { ProScreen } from "./src/screens/pro";
import { SignInScreen } from "./src/screens/sign-in";
import { WelcomeScreen, forgetWelcome, hasSeenWelcome } from "./src/screens/welcome";
import { preloadWelcomeWall } from "./src/welcome-wall";
import { onSignedOut, storedAccessToken } from "./src/api";
import { startProSync } from "./src/pro";
import { startCosmeticSync } from "./src/cosmetic-iap";
import { startOtaUpdates } from "./src/ota";
import { ProMark } from "./src/pro-mark";
import { firstBootError } from "./src/boot-errors";
import { colors } from "./src/theme";
import { Tap } from "./src/ui";
import { LOCAL_ENABLED } from "./src/local-enabled";
import { openRoom } from "./src/open-room";
import { followHref } from "./src/follow-href";
import { registerForPush } from "./src/push";
import { DockTabBar, restoreDock } from "./src/dock";
import { GlassFill, TAB_BAR, TAB_BAR_RADIUS } from "./src/glass";
import { StackHeader, TabHeader } from "./src/header";
import { UnreadCount } from "./src/unread-dot";
import { refreshUnread } from "./src/unread";
import { isActiveThreadPush } from "./src/active-thread";
import { refreshUnreadMessages, useUnreadMessages } from "./src/unread-messages";
import { CommentsScreen } from "./src/comments-sheet";
import type { MentionPick } from "./src/card-mention-input";
import type { CardMention } from "./src/card-mentions";

/**
 * CardFlare for the pocket. The same backend, the same account, the same
 * rooms as cardflare.gg — plus the one thing a website cannot do: tell
 * you about an offer while your phone is locked.
 *
 * Five tabs: Feed, Rooms (on the Nights route: the stores' rooms near
 * you and the ones you are going to), the raised + that posts a Flare,
 * Messages, Profile. The notices are the bell at the Feed's top right
 * (the Inbox, a stack screen now). The Room (where you are right now;
 * remembers the last room), scanning, posting, signing in and settings
 * ride on top as stack screens; the QR icon on Nights' header is the
 * door to the scanner and the Room's code form, and a night's matches
 * and its players' event-facing profiles are stack screens of their
 * own (NightMatches, NightPlayer). Local can take Nights' slot (src/local-enabled.ts)
 * and is switched off. The founder, on the dock: "Trying to keep our
 * tabs to our 'hero's'."
 *
 * Profile replaced Account, which is the founder's call: an account page
 * is housekeeping and nobody visits housekeeping twice. Everything that
 * tab used to hold is one tap away behind the cog on the profile.
 */

/* Guarded because this runs at module scope, before any error boundary
   exists: a throw here would kill the bundle and strand the splash
   screen. Without the handler, foreground notifications fall back to
   the system default - a working app matters more.

   The badge is on: every push carries the unread count, and the icon
   wears it. The Inbox clears it (src/push.ts, syncBadge) once the
   notices are read, so the number never outlives the list.

   A message from the conversation already on screen shows no banner
   and plays no sound: the thread screen refreshes itself the moment it
   lands (src/active-thread.ts says which conversation is open). */
try {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const here = isActiveThreadPush(notification.request.content.data);
      return {
        shouldShowBanner: !here,
        shouldShowList: !here,
        shouldPlaySound: !here,
        shouldSetBadge: true,
      };
    },
  });
} catch (error) {
  console.warn("Notification handler not installed", error);
}

export type TabParams = {
  /** `tab` lands the Feed on one of its tabs: Nights sends "nearby". */
  /** `posted`: a Flare just went up; the Feed scrolls to its top. */
  Feed:
    | { tab?: "following" | "nearby"; at?: number; posted?: number; postedNote?: string }
    | undefined;
  /** Search as a tab, Instagram's way: Top, Players, Cards, Stores. */
  /** `game`: a hub's "Search Lorcana" lands with that game chosen. */
  Search: { game?: string; at?: number } | undefined;
  /** One of these two holds the second slot, by LOCAL_ENABLED. */
  Local: undefined;
  /** Flares near you, the stores and the nights: the second slot. */
  Nearby: { at?: number } | undefined;
  /** Rooms: no slot in the bar any more, but the route still answers. */
  Nights: undefined;
  /* `hunt` is the id of the hunt the composer opens into, so "Add
     cards" on a profile row lands here with the hunt already chosen.
     `card` is the card page's card, so "Post a Flare for it" lands
     with that card already the first line of the draft. */
  Flare:
    | {
        hunt?: string;
        card?: {
          cardId: string;
          name: string;
          cardNumber: string;
          imageUrl: string | null;
          /** The art it was flared from: each art is its own line. */
          printingId?: string | null;
        };
      }
    | undefined;
  /** The conversations, with a dot while any message is unread. */
  Messages: undefined;
  Profile: undefined;
};

export type StackParams = {
  Tabs: { screen?: keyof TabParams; params?: TabParams[keyof TabParams] } | undefined;
  /** The live room: the code door and the board, reached from Nights'
      "Scan or enter a code" and from every night's row. Open it through
      src/open-room.ts, never by name. */
  Room: undefined;
  /** One conversation about one Flare, from Local, Messages or the Inbox. */
  /** `draft`: words already in the box, from a profile's "Ask what they're after". */
  LocalThread: {
    threadId: string;
    draft?: string;
    /** The cards the draft names, as card mentions (card-mentions.ts). */
    draftMentions?: CardMention[];
  };
  /** A player's own conversation with cardflare, by queue (src/screens/support.tsx). */
  Support: { queue: "support" | "suggestions" };
  /** One conversation in the Support or Suggestions inbox, for staff. */
  SupportThread: { threadId: string };
  /** Settings → Help → Contact us: the reasons, then the message. */
  ContactUs: undefined;
  /** The notices, from the bell at the Feed's top right. It was a tab. */
  Inbox: undefined;
  /** Everybody near you who wants a card you trade, by card. `cardId`
      opens straight onto that card's people; `show: "have"` puts
      "Have cards you want" first (the daily digest's tap). */
  WantedNearYou: { cardId?: string; show?: "have" } | undefined;
  /** A conversation not started yet: the person, the card, the first
      line written; Send creates it and swaps to LocalThread. */
  NewMessage: {
    ask: { kind: "want" | "flare"; id: string };
    withName: string;
    withPlayerId: string;
    withAvatarUrl: string | null;
    cardName: string;
    imageUrl: string | null;
    draft: string;
  };
  SignIn: undefined;
  /** The welcome screen's sign-up, opened from a room's account pitch. */
  CreateAccount: undefined;
  /** The new player's intro again, from Settings → Help (intro.tsx). */
  Intro: undefined;
  /** Demo mode's walk through sign-up, nothing created. Development only. */
  SignUpPreview: undefined;
  /** The QR scanner: a store's counter code. */
  Scan: undefined;
  /** An invite link, cardflare.gg/i/<handle> (referral-rules.ts). */
  Invite: { handle: string };
  /** No section is the menu; a section opens that category (settings-sections.ts). */
  Settings: { section?: import("./src/settings-sections").SettingsSection } | undefined;
  /** Instagram's Edit profile: picture, effects, name, username,
      pronouns, bio. The website's /profile/edit. */
  /** Profile, Look or Showcase; Profile when none is named. */
  EditProfile: { tab?: import("./src/screens/edit-profile").EditTab } | undefined;
  /**
   * Somebody's hunts on their own screen: the website's /profile/hunts
   * with no id, /p/[playerId]/hunts with one. The Hunts stop in the
   * icon row on either profile.
   */
  Hunts: { playerId?: string } | undefined;
  /**
   * Every binder somebody has, as a list: the website's
   * /profile/binders with no id, /p/[playerId]/binders with one. The
   * Binders stop in the icon row on either profile.
   */
  Binders: { playerId?: string } | undefined;
  /**
   * One binder, open: the website's /profile/binders/[binderId] with
   * no playerId, /p/[playerId]/binders/[binderId] with one. No
   * binderId means the Trade binder. Reached from the highlights row
   * on either profile and from the Binders list. `nightId` is a binder
   * opened from a night's "Binders they're bringing": the website's
   * ?night=, the one door a private binder shown to that night opens
   * through. `scan` is a queue of scanned pages from a "pages ready"
   * notice, the website's ?scan=: its check opens over the binder.
   */
  Binder:
    | {
        playerId?: string;
        binderId: string;
        nightId?: string;
        scan?: string;
        /** From a friend's pickup: the new card ids, comma-separated. */
        fresh?: string;
        /** From Who's going: cards you are hunting first (2026-12-02). */
        matches?: boolean;
        /** Who's going's binders, "playerId:binderId:name" comma separated. */
        queue?: string;
      }
    | undefined;
  /** Every shape a Feed post can take, drawn with made-up data. See
      src/screens/lab.tsx - it reaches nothing and posts nothing. */
  Lab: undefined;
  /** The UX v2 sandbox's switches (src/lab-flags.ts): development builds only. */
  Experiments: undefined;
  /** Both sides of a possible trade with one player: the trade bar's and mutual matching's door. */
  TradeCompare: { playerId: string; name: string };
  /** Experiment "bring": your cards that people going to a night are hunting. */
  LabBring: { eventId: string; name: string };
  /** Demo mode's shot list: development builds only (src/demo/demo-mode.ts). */
  DemoShots: undefined;
  /** The shop, the website's /shop: one page, no tabs. */
  Shop: undefined;
  /** The old Embers store's name: lands on the Shop, so old links work. */
  Store: undefined;
  /** Getting dressed, the website's /profile/customize. Two wands, two
      menus: profile cosmetics or showcase cosmetics. */
  Customize: { area?: "profile" | "showcase" } | undefined;
  /** The cardflare Pro paywall. Every Pro wall in the app opens this. */
  Pro: undefined;
  /**
   * The room's composer. `openToTrades` is what the room last read
   * for this player, so the toggle at the composer's foot starts
   * right; the room reads the truth back on its next poll.
   */
  PostFlare: { code: string; openToTrades?: boolean };
  /** Somebody else's profile, from the room popup's View full profile. */
  PlayerProfile: { playerId: string };
  /**
   * Every match the viewer has at a night: the website's
   * /e/[code]/matches. Reached from See all matches on the night.
   */
  NightMatches: { code: string };
  /**
   * A player as this night sees them: the website's
   * /e/[code]/p/[playerId]. Reached from a Players going row and from
   * a match's name.
   */
  NightPlayer: { code: string; playerId: string };
  /** Who's going to a night, with the binder each is bringing (whos-going.tsx). */
  WhosGoing: { code: string };
  /** One two-way trade offer, both sides' binders (trade-offer.tsx). */
  TradeOffer: { offerId: string };
  /** A Flare post's thread: likes, comments, "I have this" on a card. */
  FlarePost: { postId: string };
  /** One hunt, whole: the website's /hunts/[huntId]. */
  Hunt: { huntId: string };
  /**
   * Every trade you confirmed, the website's /profile/trades. Pro.
   * `logged` is set by the Log a trade screen on its way back, so the
   * list can say "Logged." once over the fresh rows.
   */
  TradeHistory: { logged?: boolean } | undefined;
  /** Writing down a trade made off CardFlare, the website's sheet. */
  LogTrade: undefined;
  /** One card, whole: the website's /cards/[cardId]. Reached from a search result. */
  /** `showcase`: opened from the Showcase's Add a card, so the card
      offers "Add to showcase" for the art on show (showcase-pick.ts). */
  /** `chatPick`: opened from a conversation's "+" search, so the card
      offers "Add to your picks" for the art on show (chat-pick.ts). */
  Card: {
    cardId: string;
    showcase?: boolean;
    chatPick?: boolean;
    printingId?: string | null;
    /** Where on screen it was tapped (a comment's card name): it grows from there. */
    origin?: { x: number; y: number };
  };
  /** A post's comments, over the screen they were opened from (comments-sheet.tsx). */
  Comments: { postId: string; cards: MentionPick[] };
  /**
   * A conversation's "+" (2026-12-03): Binders or Search for a card,
   * with one tray (screens/chat-pick.tsx). `target` is the pile filled:
   * the tray, or a side of the offer's review.
   */
  ChatPick: {
    threadId: string;
    source: "binders" | "search";
    target: "tray" | "give" | "get";
    otherId: string | null;
    otherName: string | null;
  };
  /** The offer's review, both sides (screens/offer-draft.tsx). */
  OfferDraft: { threadId: string; otherId: string | null; otherName: string | null };
  /** A game's hub: most hunted, price moves, most searched (game-hub.tsx). */
  GameHub: { game: string };
  /* The composer, pushed over wherever it was opened (src/open-composer.ts). */
  Compose: TabParams["Flare"];
  /* The composer's "Add cards": the Search screen (screens/add-cards.tsx). */
  AddCards: undefined;
  /* The Showcase's "Add a card": the Search screen (add-to-showcase.tsx). */
  ShowcaseSearch: undefined;
  /* Traders near you: the UI experiment's list (src/ui-experiment.ts). */
  Traders: undefined;
  /**
   * A shop, from a Nearby row — the website's /s/[storeId].
   *
   * Native rather than a link out: the founder, on a tab that threw him
   * into Safari, and it is also where an owner claims their listing.
   */
  StoreProfile: { storeId: string };
  /** Your conversation with a store (the store inbox, 2026-12-25). */
  StoreChat: { storeId: string };
  /**
   * The timer remote: a store's round clocks, run from a pocket. With
   * a storeId it opens on that store; without, it asks which counter
   * when the account runs more than one. Reached from the Timer remote
   * icon on a joined room's door card, drawn only for staff.
   */
  Remote: { storeId?: string } | undefined;
};

const Tab = createBottomTabNavigator<TabParams>();
const Stack = createNativeStackNavigator<StackParams>();

const theme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.canvas,
    get card() {
      return colors.surface;
    },
    text: colors.textPrimary,
    get border() {
      return colors.border;
    },
    primary: colors.accent,
  },
};

/* Outline weights, because the website's dock draws line icons - the
   filled set read as a different product sitting on the same colours. */
type TabGlyph = keyof typeof Ionicons.glyphMap;

const TAB_ICONS: Partial<
  Record<keyof TabParams, { idle: TabGlyph; focused?: TabGlyph }>
> = {
  /* Home-shaped, the founder's call: this is the screen you open by
       habit, and scanning moved to a button on it. */
  Feed: { idle: "home-outline" },
  /* The website's dock draws lucide Search. */
  Search: { idle: "search-outline", focused: "search" },
  Local: { idle: "location-outline" },
  Nearby: { idle: "location-outline", focused: "location" },
  /* Rooms, on the Nights route: the website's dock drew lucide Store
       while Rooms had a slot there, and the storefront fills in when
       it is the open tab. The store is the room (the founder,
       2026-10-09). */
  Nights: { idle: "storefront-outline", focused: "storefront" },
  /* The website's dock draws lucide MessageCircle for Messages. */
  Messages: { idle: "chatbubble-outline", focused: "chatbubble" },
  Profile: { idle: "person-circle-outline" },
};

/*
 * The tab bar draws its own buttons, so the app-wide Tap primitive never
 * reaches them — this is the same squeeze-and-pop, rebuilt in the shape
 * the navigator expects. Press squeezes the whole tab (icon and label),
 * release springs it back with the overshoot; the haptic tick comes from
 * the navigator's tabPress listener below, same as everywhere else.
 */
function TabButton({
  children,
  style,
  onPress,
  onLongPress,
  accessibilityState,
  accessibilityLabel,
  testID,
}: BottomTabBarButtonProps) {
  const scale = useRef(new Animated.Value(1)).current;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={style as StyleProp<ViewStyle>}
      onPressIn={() => {
        Animated.spring(scale, {
          toValue: 0.88,
          speed: 60,
          bounciness: 0,
          useNativeDriver: true,
        }).start();
      }}
      onPressOut={() => {
        Animated.spring(scale, {
          toValue: 1,
          speed: 25,
          bounciness: 14,
          useNativeDriver: true,
        }).start();
      }}
    >
      <Animated.View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scale }],
        }}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

/*
 * THE UNREAD DOT. The founder (2026-10-05): "If you have an unread
 * notification in app, there should be a small neon green dot on the
 * inbox icon so you know to check your inbox." The accent, no number
 * (the home screen's icon badge already carries the count), sat on the
 * icon's corner with a thin ring in the bar's own fill so it reads as a
 * dot on the glass rather than a smudge on the glyph. The Messages tab
 * wears it for unread messages; the Feed's bell wears the same dot for
 * unread notices (src/unread-dot.tsx).
 */
function MessagesCount({ count }: { count: number }) {
  /* The count, not the dot, since the founder asked for Instagram's
     (src/unread-dot.tsx UnreadCount). */
  return <UnreadCount count={count} ring={colors.elevated} style={{ top: -6, right: -10 }} />;
}

/**
 * The Profile tab as you (2026-12-25): your picture, with the profile
 * border you wear drawn round it, animated ones included. A thin ring in
 * the tab's colour says it is the open tab, the way the other icons fill.
 */
function TabFace({ face, focused, color }: { face: MyFace; focused: boolean; color: string }) {
  const size = TAB_BAR.icon + 2;
  return (
    <View
      style={{
        width: size + 6,
        height: size + 6,
        borderRadius: (size + 6) / 2,
        borderWidth: 1.5,
        borderColor: focused ? color : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <PlayerAvatar
        displayName={face.displayName}
        seed={face.playerId}
        avatarUrl={face.avatarUrl}
        frame={face.frame}
        ring={face.ring}
        ringArt={face.ringArt}
        size={size}
      />
    </View>
  );
}

function Tabs() {
  /* Unread messages, for the dot on Messages. src/unread-messages.ts
     holds the one value; the notices' count is the Feed bell's. */
  const unreadMessages = useUnreadMessages();
  /* Your picture and worn border on the Profile tab, saved on the phone
     so it is there the moment the app opens (my-face.ts). */
  const face = useMyFace();

  return (
    <Tab.Navigator
      /* The bar shrinks while the Feed scrolls down, Instagram's way
         (src/dock.tsx). */
      tabBar={(props) => <DockTabBar {...props} />}
      // The same light tick every other control gives — switching tabs
      // is a tap too, and the bottom bar was the one mute surface left.
      screenListeners={({ route }) => ({
        tabPress: () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          /* A new tab starts with the bar whole. */
          restoreDock();
        },
        /* Every tab change asks again, so the dot is right by the time
           anybody looks down at the bar. Messages is the exception for
           its own dot: the tab loads the very list the dot is counted
           from and sets it (screens/local.tsx), so asking here as well
           read the conversations twice on every visit. */
        focus: () => {
          void refreshUnread();
          /* Throttled: flicking between tabs inside a few seconds asks
             once, not once per tab (src/unread-messages.ts). */
          if (route.name !== "Messages") void refreshUnreadMessages({ throttle: true });
        },
      })}
      screenOptions={({ route }) => ({
        /*
         * Both bars on the canvas, not on `surface`. With a true-black
         * page a surface-coloured bar reads as a lighter strip pasted
         * over the top and bottom of the screen — the founder asked for
         * the header to go black with the background, and leaving the
         * tab bar grey would just move the seam to the other end. The
         * hairline borders still separate them.
         */
        /* Our header, not the navigator's: the same bar every pushed
           screen draws (src/header.tsx). */
        header: (props) => <TabHeader {...props} />,
        /* No words under the icons. The founder: "Delete the text below
           all of the tabs and tighten up the dock. The icons explain
           themselves." VoiceOver still reads each tab's name. */
        tabBarShowLabel: false,
        /* Post a Flare keeps its route (every "Post a Flare" door in the
           app navigates to it) but has no slot in the bar: it opens from
           the + at the top left of the Feed. */
        tabBarButton: (props) =>
          route.name === "Flare" || route.name === "Nights" ? null : <TabButton {...props} />,
        /*
         * LIQUID GLASS, which means the bar stops being a floor and
         * starts being a surface the list runs under.
         *
         * The founder asked for the iOS 26 material on "the tabs at the
         * bottom", and the material only reads as glass when there is
         * something behind it to refract. An opaque bar in the layout
         * flow has the page ABOVE it and black underneath, so glassing
         * it in place would have drawn an expensive rectangle of
         * nothing. So the bar floats and the screens pad for it - the
         * same trade the Feed's header already makes at the other end
         * of the screen (src/collapsing-header.tsx), and the reason
         * `useTabBarInset` exists.
         *
         * The hairline goes with it. A Liquid Glass bar carries its own
         * edge - the material has a specular rim - and a border on top
         * of that reads as a seam drawn over a seam. Without glass the
         * hairline is still the only thing separating bar from page, so
         * it stays.
         */
        tabBarBackground: () => (
          <GlassFill
            style={{ borderRadius: TAB_BAR_RADIUS }}
            /* Without the material, the pill still has to read as a
               pill: a flat black shape on a black page is invisible, so
               the fallback is the raised surface and keeps an edge. */
            fallback={colors.elevated}
          />
        ),
        tabBarStyle: {
          position: "absolute",
          /* The bubble. In from both sides, up off the bottom, and
             rounded the whole way - see TAB_BAR.
             `start`/`end` rather than `left`/`right`: React Navigation's
             own base style pins the bar with `start: 0, end: 0`, and in
             React Native the writing-direction props WIN over left and
             right however late those are merged. Setting left/right here
             looked perfectly correct and did nothing at all. */
          start: TAB_BAR.side,
          end: TAB_BAR.side,
          bottom: TAB_BAR.lift,
          height: TAB_BAR.height,
          borderRadius: TAB_BAR_RADIUS,
          /* The bar no longer reaches the bottom of the screen, so the
             home-indicator padding React Navigation adds for a docked
             bar would just push the icons off-centre inside the pill. */
          paddingBottom: 0,
          backgroundColor: "transparent",
          /* A pill has no top edge to draw a hairline along; without
             glass the fallback surface is what separates it instead. */
          borderTopWidth: 0,
          /* Clips the material to the pill on the fallback path, where
             a plain View will not round its own children. */
          overflow: "hidden",
          /* The bar draws its own material; a shadow under a glass
             surface is the one thing that makes it look pasted on. */
          elevation: 0,
        },
        tabBarActiveTintColor: colors.accent,
        /* White, not grey: the founder, "can you make their outlines white
           instead of gray? easier to see". The chosen tab stays green. */
        tabBarInactiveTintColor: colors.textPrimary,
        tabBarIcon: ({ color, focused }) => {
          const pair = TAB_ICONS[route.name as keyof TabParams] ?? {
            idle: "add" as const,
          };
          const icon = focused ? (pair.focused ?? pair.idle) : pair.idle;
          if (route.name === "Profile" && face) {
            return <TabFace face={face} focused={focused} color={color} />;
          }
          if (route.name === "Messages" && unreadMessages > 0) {
            return (
              <View>
                <Ionicons name={icon} color={color} size={TAB_BAR.icon} />
                <MessagesCount count={unreadMessages} />
              </View>
            );
          }
          return <Ionicons name={icon} color={color} size={TAB_BAR.icon} />;
        },
      })}
    >
      {/* Feed, not Join. Join was a tab used four times a month, on the
          days somebody stands in a shop; getting into a room lives
          behind Nights now, one tap from the tab you open to see what
          is on. The header still carries the product name, as the
          website's does. */}
      <Tab.Screen
        name="Feed"
        component={HomeScreen}
        /* The one door out to other people, top right of the main feed -
           the same place the website puts it. */
        options={{
          title: "cardflare",
          /*
           * The Feed draws its OWN header, and the navigator's is off.
           *
           * The founder: "the 'card flare' text at top doesn't need to
           * be glued to the top ... the goal is to have maximized
           * viewing space." A navigator header cannot do that — it is a
           * fixed strip above the screen, and the content simply starts
           * underneath it. So the Feed floats a translucent bar over
           * its own list and moves it with the scroll. See
           * src/collapsing-header.tsx.
           *
           * Only this tab. Room, Flare, Messages and Profile are screens
           * you arrive at to do one thing rather than lists you fall
           * down, and a header that hides on a short screen is a
           * header that flickers.
           */
          headerShown: false,
          tabBarLabel: "Feed",
        }}
      />
      {/* Second: Local while it is on, Nights otherwise. Nights
          took the Room's slot on 2026-10-03, and on 2026-10-09 it was
          labelled Rooms: the store is the room and a day is the time.
          The route keeps its name so links and params hold. The
          website's dock did the same (/nights, Store) until Nearby
          took the slot on both, below. See src/local-enabled.ts for
          the Local call. */}
      {LOCAL_ENABLED ? (
        <Tab.Screen name="Local" component={LocalScreen} options={{ title: "Local" }} />
      ) : null}
      {/* Nearby, second: Flares near you, the stores, the nights, and the
          QR into a store's room at its top left. It took the Rooms slot
          (2026-10-11); the founder: "i really dont think the nights tab
          will be used as much, and this nearby feature, if it works,
          could be extremely helpful for people looking for cards." The
          Feed's own screen, drawing its Nearby half, with its own
          floating header. */}
      <Tab.Screen
        name="Nearby"
        options={{ title: "Nearby", tabBarLabel: "Nearby", headerShown: false }}
      >
        {() => <HomeScreen mode="nearby" />}
      </Tab.Screen>
      {/* The conversations, the screen the Inbox's Messages row used to
          open, now a tab of its own with a dot while anything is
          unread. Local, while it is on, keeps its own list too. */}
      <Tab.Screen
        name="Messages"
        options={{
          title: "Messages",
          tabBarLabel: "Messages",
          /* The dot has no words of its own, so the label says it. */
          tabBarAccessibilityLabel:
            unreadMessages > 0 ? `Messages, ${unreadMessages} unread` : "Messages",
        }}
      >
        {() => <LocalScreen threadsOnly />}
      </Tab.Screen>
      {/* Search, fourth: the founder's order was Feed, Nights, Messages,
          Search, Profile, Messages dead centre, and it is Feed, Nearby,
          Messages, Search, Profile since Nearby took Nights' slot
          (2026-10-11). Same screen the Feed's search icon used to
          open. */}
      <Tab.Screen
        name="Search"
        /* The UI experiment's Search while it is on (src/ui-experiment.ts). */
        component={UI_EXPERIMENT ? SearchLabScreen : SearchScreen}
        options={{ title: "Search", tabBarLabel: "Search" }}
      />
      {/* No header: the profile's cover runs to the top of the screen,
          under the status bar, and its own buttons ride the cover. */}
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ headerShown: false }}
      />
      {/* Rooms, kept as a route with no slot in the bar, as Post a Flare
          is below: links, pushes and Nearby's "All nights" still land
          here while it is decided whether it goes for good. */}
      {LOCAL_ENABLED ? null : (
        <Tab.Screen
          name="Nights"
          component={NightsScreen}
          /* The QR icon at the header's end: Scan QR, or Enter event
             code. The giant "Scan or enter a code" button is gone. */
          options={{
            title: "Events",
            tabBarLabel: "Events",
            headerRight: () => <NightsCodeButton />,
            tabBarItemStyle: { display: "none" },
          }}
        />
      )}
      {/* Post a Flare: no slot in the bar (see tabBarButton above); the +
          at the Feed's top left opens it. Last, so it never shifts the
          visible tabs. */}
      <Tab.Screen
        name="Flare"
        component={HubScreen}
        options={{
          title: "Post a Flare",
          tabBarLabel: "Post a Flare",
          tabBarAccessibilityLabel: "Post a Flare",
          /*
           * The item's box goes too, not only its button. The bar wraps
           * every route in a View that takes an equal share of the
           * width, so a null button alone left an empty fifth slot and
           * the four tabs bunched to the left - the founder: "Missing a
           * whole tab at the bottom."
           */
          tabBarItemStyle: { display: "none" },
        }}
      />
    </Tab.Navigator>
  );
}

/**
 * The last line of defence, at startup and after.
 *
 * A release build has no red error screen: if anything throws while the
 * first frame is being built, the native splash simply never goes away
 * and the app reads as dead. This boundary sits above everything, so a
 * failure renders as a screen that says so instead, and the splash still
 * hides because content (this content) appeared.
 *
 * It wraps the WHOLE app, so it also catches a screen that throws an
 * hour in. Its words used to say "while starting" either way, which was
 * wrong half the time, and its only content was a raw error string,
 * which reads as broken to anybody but a developer (App Review among
 * them). So: plain words, a Try again that resets the boundary and
 * redraws the app, and the error itself behind a small Details toggle,
 * still there for a tester's screenshot.
 */
class StartupGuard extends Component<
  { children: ReactNode },
  { error: Error | null; details: boolean }
> {
  state: { error: Error | null; details: boolean } = { error: null, details: false };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <ScrollView
          style={{ flex: 1, backgroundColor: colors.canvas }}
          contentContainerStyle={{ padding: 24, paddingTop: 96, gap: 12 }}
        >
          <Text style={{ color: colors.textPrimary, fontSize: 20, fontWeight: "700" }}>
            Something went wrong
          </Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21 }}>
            cardflare hit a problem it could not recover from on its own. Try again, and
            if it keeps happening, a screenshot of the details is the fastest way to get
            it fixed.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => this.setState({ error: null, details: false })}
            style={{
              backgroundColor: colors.accent,
              borderRadius: 12,
              paddingVertical: 14,
              alignItems: "center",
              marginTop: 8,
            }}
          >
            <Text style={{ color: colors.accentContrast, fontWeight: "700", fontSize: 16 }}>
              Try again
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => this.setState({ details: !this.state.details })}
            hitSlop={8}
            style={{ alignSelf: "center", paddingVertical: 8 }}
          >
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              {this.state.details ? "Hide details" : "Details"}
            </Text>
          </Pressable>
          {this.state.details ? (
            <Text
              selectable
              style={{ color: colors.textMuted, fontFamily: "Courier", fontSize: 12 }}
            >
              {String(this.state.error)}
            </Text>
          ) : null}
          {this.state.details && (() => {
            /* The boundary often catches a symptom (a module that failed
               to load reads as undefined); the trap in boot-errors.ts
               holds the error that actually started it. Show both. */
            const root = firstBootError();
            if (root === null || String(root) === String(this.state.error)) {
              return null;
            }
            return (
              <>
                <Text style={{ color: colors.textSecondary, fontWeight: "700" }}>
                  Root cause
                </Text>
                <Text
                  style={{
                    color: colors.textMuted,
                    fontFamily: "Courier",
                    fontSize: 12,
                  }}
                >
                  {String(root)}
                </Text>
              </>
            );
          })()}
        </ScrollView>
      );
    }
    return this.props.children;
  }
}

/**
 * A tap on a push notification lands where the notice pointed.
 *
 * The server sends `data.url` with every push (a website path, the
 * same one the Feed's notice buttons carry); until now nothing read it,
 * so "Somebody offered on your Flare" opened whichever tab was last
 * open. Two entry points: a tap that wakes a cold app is read once the
 * navigator is ready, a tap while running arrives through the listener.
 */
/* Shared, so a screen can navigate after it has closed (src/navigation-ref.ts). */

/**
 * Links that open the app, and where they land.
 *
 * One so far: a binder's share link, https://cardflare.gg/b/<id>. iOS
 * hands it to the app because app.json claims applinks:cardflare.gg
 * and the website's apple-app-site-association names /b/*; the
 * cardflare:// scheme carries the same path. Either lands on the
 * Binder screen with nothing but the id, which asks the server for any
 * binder by id and reads `yours` from the answer.
 *
 * `initialRouteName: "Tabs"` puts the tabs under a binder opened from
 * a cold start, so Back has somewhere to go. Every other path matches
 * nothing and is ignored, so a link the app does not know leaves the
 * screen where it was.
 *
 * The prefixes are written out rather than built with expo-linking's
 * createURL: that package is not installed, it carries native code, and
 * a TestFlight build has no exp:// URL for it to make. www is listed
 * because the apex answers with a redirect to it, so a link can reach
 * the phone in either spelling.
 */
const linking: LinkingOptions<StackParams> = {
  prefixes: ["cardflare://", "https://cardflare.gg", "https://www.cardflare.gg"],
  config: {
    initialRouteName: "Tabs",
    screens: {
      Binder: "b/:binderId",
      /* An invite link: "<Name> invited you" (screens/invite.tsx). */
      Invite: "i/:handle",
      /* A support notice's path (src/lib/notifications/notify.ts). */
      /* The website's Who's going page. */
      WhosGoing: "e/:code/going",
      SupportThread: "support/t/:threadId",
      /* A store's reply notice (the store inbox, 2026-12-25). */
      StoreChat: "s/:storeId/message",
      Support: "support/:queue",
      /* A shared post's line (post-link.ts), when it is tapped
         somewhere other than a chat that draws it. */
      FlarePost: "post/:postId",
    },
  },
};

function openNotificationLink(response: Notifications.NotificationResponse | null) {
  const url = response?.notification.request.content.data?.url;
  if (typeof url !== "string" || !url.startsWith("/") || !navigationRef.isReady()) {
    return;
  }
  void followHref(navigationRef, url).catch(() => {});
}

/**
 * The app's root: everything inside GestureHandlerRootView, which
 * react-native-gesture-handler needs above any view that uses one of
 * its gestures (the binder's hold-and-drag). Flex 1, so it is the
 * whole screen and lays nothing out of its own.
 */
export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* At the root, not inside the navigator: the welcome gate renders
          before NavigationContainer exists, and its splash reads the
          insets. Without this a fresh install crashed on "No safe area
          value available". */}
      <SafeAreaProvider>
        <AppGates />
        {/* Starts the web content process at launch, so the first worn
            ring is not also the first WebView (cosmetic-film.tsx). */}
        <FilmWarmup />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/*
 * Where a new player goes after the intro (intro.tsx). "post" opens the
 * composer; "look" lands on the Feed and points at its + (spotlight.tsx).
 * "scan" opens the scanner, from the splash's guest door. The gate's
 * welcome has no navigator yet, so its "post" and "scan" wait here for
 * onReady.
 */
let afterWelcome: "post" | "scan" | "binder" | null = null;

/* Whether the link that launched the app has been read for an invite. */
let launchUrlRead = false;

function followWelcome(
  end: "post" | "look" | "scan" | "binder",
  navigation: { navigate: (...args: never[]) => void },
): void {
  const go = navigation.navigate as (name: string, params?: object) => void;
  if (end === "post") {
    go("Tabs", { screen: "Flare" });
    return;
  }
  /* The splash's guest door: "At a store? Scan the code". */
  if (end === "scan") {
    go("Scan");
    return;
  }
  /* "Add a binder": the Feed underneath, their binders on top, so Back
     lands somewhere and "New binder" is the first thing on screen. */
  if (end === "binder") {
    go("Tabs", { screen: "Feed" });
    go("Binders");
    return;
  }
  void queueSpotlight();
  go("Tabs", { screen: "Feed" });
}

function AppGates() {
  /*
   * The front door. A fresh install (no session, welcome never seen)
   * gets the splash and the whole sign-up before the tabs; everyone
   * else goes straight in. "checking" renders a canvas-coloured view
   * so the decision never flashes the wrong screen - and because
   * CONTENT appears immediately, the native splash still hides even
   * if storage is slow.
   */
  const [gate, setGate] = useState<"checking" | "welcome" | "open">("checking");
  /* EXPERIMENT signInV2Enabled: the redesign draws its own back chevron. */
  const signInV2 = useLabFlag("signInV2Enabled");
  /* The gate as of now, for the link listener below. */
  const gateNow = useRef(gate);
  /* Over-the-air updates (src/ota.ts, UPDATES.md): checked quietly on
     launch and on every return to the front, downloaded in the
     background, applied on the next cold start. Never a reload mid-use;
     nothing at all in development or Expo Go. Runs before the gate is
     decided, so a signed-out phone gets fixes too. */
  useEffect(() => {
    startOtaUpdates();
  }, []);
  useEffect(() => {
    gateNow.current = gate;
  }, [gate]);
  /* Where the player was before a backdrop change redrew the app
     (src/backdrop.ts), taken once so they land back on Settings. */
  const [restored] = useState(takeNavigation);

  useEffect(() => {
    let live = true;
    void (async () => {
      /* Development builds: the lab switches before the first screen,
         so an experiment on the welcome (the sign-in redesign) reads them
         too. Production reads nothing (lab-flags.ts). */
      if (__DEV__) void loadLabFlags();
      const [seen, token] = await Promise.all([
        hasSeenWelcome(),
        storedAccessToken(),
        /* Your face for the Profile tab, from the phone, before the
           first frame (my-face.ts). */
        loadMyFace(),
      ]);
      if (!live) return;
      /*
       * The front door's wall of cards, decoded while the launch screen
       * is still up, so the welcome's first frame already has every
       * card on it: the founder, "this needs to load instantly and
       * shouldn't 'pop in'". Bundled files, no network; capped so a
       * slow phone still moves on and the wall fades in whole instead.
       */
      if (!token && !seen) {
        await Promise.race([
          preloadWelcomeWall(),
          new Promise((resolve) => setTimeout(resolve, 600)),
        ]);
        if (!live) return;
      }
      setGate(token || seen ? "open" : "welcome");
      /*
       * Once per launch, with a session and without a prompt: the token
       * this phone answers to is registered again. A reinstall, a
       * restore to a new phone or a token Expo rotated all left the
       * server pushing at a token nobody held, and nothing fixed it
       * until the next sign-in. Permission not granted means it returns
       * without asking; the ask stays with sign-in and welcome.
       */
      if (token) void registerForPush({ prompt: false });
    })();
    return () => {
      live = false;
    };
  }, []);

  /*
   * Signing out goes back to the front door.
   *
   * The founder: "make sure that when I sign out it goes out to the main
   * cardflare menu." It did not — the gate only ever moved toward `open`,
   * so signing out left somebody in the tabs looking at a signed-out
   * Feed. The seen-flag is cleared with it so a relaunch lands there too,
   * rather than dropping them back inside with no visible way in.
   */
  useEffect(
    () =>
      onSignedOut(() => {
        void forgetWelcome();
        /* The last push tap is remembered by the OS and replayed by the
           navigator's onReady below each time it mounts, so without this
           the next account to sign in on the phone was carried to
           wherever the previous account's last notice pointed. */
        void Notifications.clearLastNotificationResponseAsync().catch(() => {});
        setGate("welcome");
      }),
    [],
  );

  useEffect(() => {
    if (gate !== "open") return;
    const subscription =
      Notifications.addNotificationResponseReceivedListener(openNotificationLink);
    return () => subscription.remove();
  }, [gate]);

  /*
   * An invite link (cardflare.gg/i/<handle>) while the welcome gate is
   * up. There is no navigator yet for the linking config to hand it to,
   * so the inviter is noted (invite-link.ts) and the welcome's splash and
   * sign-up form pick it up. With the tabs open the linking config opens
   * the Invite screen instead, and nothing here is needed.
   */
  useEffect(() => {
    if (gate !== "welcome") return;
    /* The link that launched the app, once per launch: a sign-out later
       must not bring back an invite that was already used. */
    if (!launchUrlRead) {
      launchUrlRead = true;
      void Linking.getInitialURL()
        .then((url) => {
          if (gateNow.current === "welcome") noteInviteUrl(url);
        })
        .catch(() => {});
    }
    const subscription = Linking.addEventListener("url", ({ url }) => {
      if (gateNow.current === "welcome") noteInviteUrl(url);
    });
    return () => subscription.remove();
  }, [gate]);

  /*
   * In-app purchases, once the tabs open with an account: finish what
   * the phone owns and listen for renewals and late approvals (see
   * startProSync). It used to happen only on the Pro screen, so a
   * player who paid stayed free until they went looking for it. Runs
   * again after a sign-in, because that also opens the gate; the
   * listener itself is only ever added once.
   */
  useEffect(() => {
    if (gate !== "open") return;
    void storedAccessToken().then((token) => {
      if (token) void startProSync().catch(() => {});
      /* Cosmetics paid for and never delivered (cosmetic-iap.ts) land
         too, each settled from what the phone noted it was for. */
      if (token) void startCosmeticSync().catch(() => {});
    });
  }, [gate]);

  /*
   * The two dots' counts: the Feed bell's (src/unread.ts) and the
   * Messages tab's (src/unread-messages.ts), asked for once the tabs are
   * open (signed out reads as no dot), again whenever the app comes
   * back to the front, and again when a notice lands while it is open.
   * The fourth trigger, every tab change, is the navigator's `focus`
   * listener in Tabs; the fifth, clearing the bell's, is the Inbox's read.
   */
  useEffect(() => {
    if (gate !== "open") return;
    void refreshUnread();
    void refreshUnreadMessages();
    void checkStoreHere();
    const foreground = AppState.addEventListener("change", (next) => {
      if (next !== "active") return;
      void refreshUnread();
      void refreshUnreadMessages();
      /* You're here: whether the phone is standing in a store, only
         when location was granted before, at most every ten minutes
         (src/youre-here.tsx). It offers the room; it never joins. */
      void checkStoreHere();
    });
    const arrived = Notifications.addNotificationReceivedListener(() => {
      void refreshUnread();
      void refreshUnreadMessages();
    });
    return () => {
      foreground.remove();
      arrived.remove();
    };
  }, [gate]);

  /* Still the launch screen while the session is read (launch-view.tsx). */
  if (gate === "checking") {
    return <LaunchView />;
  }

  if (gate === "welcome") {
    return (
      <StartupGuard>
        <StatusBar style="light" />
        <WelcomeScreen
          onDone={(end) => {
            /* The intro's last answer, acted on once the tabs exist. */
            if (end === "look") void queueSpotlight();
            /* A new player: the Profile's tour, on their first visit. */
            if (end === "look" || end === "post" || end === "binder") void queueTours();
            afterWelcome =
              end === "post" || end === "scan" || end === "binder" ? end : null;
            setGate("open");
          }}
        />
      </StartupGuard>
    );
  }

  return (
    <StartupGuard>
      <NavigationContainer
        ref={navigationRef}
        linking={linking}
        theme={theme}
        initialState={restored as never}
        onStateChange={(state) => keepNavigation(state)}
        onReady={() => {
          void Notifications.getLastNotificationResponseAsync()
            .then(openNotificationLink)
            .catch(() => {});
          /* "Post your first Flare", the intro's last button, or the
             splash's "Scan the code". */
          if (afterWelcome) {
            const end = afterWelcome;
            afterWelcome = null;
            setTimeout(() => followWelcome(end, navigationRef as never), 300);
          }
          /* Demo mode's queued shot, development builds only: launch
             straight onto one screen of the shot list. */
          if (__DEV__) {
            void loadLabFlags();
            /* A shoot is filmed: no yellow warning box over the take. */
            void demoReady().then(() => {
              if (demoOn()) LogBox.ignoreAllLogs(true);
            });
            void takeQueuedShot().then((index) => {
              const shot = index === null ? undefined : SHOTS[index];
              if (shot) setTimeout(() => shot.go(navigationRef as never), 600);
            });
          }
        }}
      >
        <StatusBar style="light" />
        <Stack.Navigator
          screenOptions={() => ({
            /*
             * OUR HEADER on every pushed screen (src/header.tsx), not the
             * native one. iOS 26 draws a glass circle behind every native
             * header button, and the founder: "remove all of these weird
             * 'bubbles' around icons - they all seem kinda off center."
             * The back chevron is ours too, as it was before: the native
             * one stopped answering taps on this screens/new-architecture
             * combination, while the swipe back, which belongs to the
             * screen and not to the bar, keeps working either way.
             */
            header: (props) => <StackHeader {...props} />,
            /*
             * Back is a LEFT-EDGE swipe, not a whole-screen one.
             *
             * This used to be `fullScreenGestureEnabled: true` - the
             * whole surface was the back gesture, on the Instagram
             * argument. It works too well: the founder, "you can swipe
             * from any portion of the screen to go back... this should
             * only exist on a smallish lefthand side of the screen so
             * you dont accidentally swipe back." Every horizontal drag
             * anywhere was a pop, which on a screen with a card rail to
             * scroll sideways is a trap rather than a shortcut.
             *
             * Turning the full-screen gesture off hands it back to
             * UIKit's own interactive pop, which lives on the left edge
             * and is the one every other iOS app trained people on.
             *
             * `gestureResponseDistance: { start: 50 }` was tried first,
             * to keep the full-screen gesture but pen it into a left
             * strip. It does nothing: with the full-screen gesture on
             * and that distance set, a drag from the middle of the
             * screen still pops. Measured on the simulator, not assumed
             * - so the knob is gone rather than left in looking load
             * bearing.
             */
            gestureEnabled: true,
            fullScreenGestureEnabled: false,
          })}
        >
          <Stack.Screen name="Tabs" component={Tabs} options={{ headerShown: false }} />
          {/* The Room, pushed over the tabs from Nights' "Scan or enter
              a code" and from every night's row. It was the second tab
              until Nights took the slot; it is the same screen. */}
          <Stack.Screen name="Room" component={RoomTab} options={{ title: "Room" }} />
          {/* The notices, pushed from the bell at the Feed's top right.
              It was a tab until the bar made room for Messages. */}
          <Stack.Screen
            name="Inbox"
            component={InboxScreen}
            options={{ title: "Notifications" }}
          />
          <Stack.Screen
            name="LocalThread"
            component={ThreadScreen}
            options={{ title: "Conversation" }}
          />
          <Stack.Screen name="Support" options={{ title: "CardFlare Support" }}>
            {({ route }) => <SupportScreen queue={route.params.queue} />}
          </Stack.Screen>
          <Stack.Screen name="SupportThread" options={{ title: "Conversation" }}>
            {({ route }) => <SupportScreen threadId={route.params.threadId} />}
          </Stack.Screen>
          <Stack.Screen name="TradeOffer" options={{ title: "Trade" }}>
            {({ route }) => <TradeOfferScreen offerId={route.params.offerId} />}
          </Stack.Screen>
          <Stack.Screen name="ChatPick" options={{ title: "Binders" }}>
            {({ route }) => (
              <ChatPickScreen
                threadId={route.params.threadId}
                source={route.params.source}
                target={route.params.target}
                otherId={route.params.otherId}
                otherName={route.params.otherName}
              />
            )}
          </Stack.Screen>
          <Stack.Screen name="OfferDraft" options={{ title: "Review offer" }}>
            {({ route }) => (
              <OfferDraftScreen
                threadId={route.params.threadId}
                otherId={route.params.otherId}
                otherName={route.params.otherName}
              />
            )}
          </Stack.Screen>
          <Stack.Screen name="WhosGoing" options={{ title: "Who's going" }}>
            {({ route }) => <WhosGoingScreen code={route.params.code} />}
          </Stack.Screen>
          <Stack.Screen
            name="ContactUs"
            component={ContactUsScreen}
            options={{ title: "Contact us" }}
          />
          <Stack.Screen
            name="WantedNearYou"
            component={WantedNearYouScreen}
            options={{ title: WANTED_HEADING }}
          />
          <Stack.Screen
            name="NewMessage"
            component={NewMessageScreen}
            options={{ title: "New message" }}
          />
          <Stack.Screen name="SignIn" options={{ title: "Sign in", headerShown: !signInV2 }}>
            {({ navigation }) => (
              <SignInScreen
                onBack={signInV2 ? () => navigation.goBack() : undefined}
                onSignedIn={() => navigation.goBack()}
                onCreateAccount={() => navigation.replace("CreateAccount")}
              />
            )}
          </Stack.Screen>
          <Stack.Screen name="CreateAccount" options={{ title: "Create account" }}>
            {({ navigation }) => (
              <WelcomeScreen
                initialStep="account"
                onDone={(end) => {
                  if (end === "look" || end === "post" || end === "binder") void queueTours();
                  if (end) followWelcome(end, navigation);
                  else navigation.goBack();
                }}
                onCancel={() => navigation.goBack()}
              />
            )}
          </Stack.Screen>
          <Stack.Screen
            name="Intro"
            options={{ headerShown: false, animation: "fade" }}
          >
            {({ navigation }) => (
              <ReplayIntro
                onPost={() => followWelcome("post", navigation)}
                onLook={() => followWelcome("look", navigation)}
                onBinder={() => followWelcome("binder", navigation)}
              />
            )}
          </Stack.Screen>
          {__DEV__ ? (
            <Stack.Screen
              name="SignUpPreview"
              options={{ headerShown: false, animation: "fade" }}
            >
              {({ navigation }) => (
                <WelcomeScreen
                  preview
                  onDone={(end) => {
                    if (end === "look" || end === "post" || end === "binder") void queueTours();
                    if (end) followWelcome(end, navigation);
                    else navigation.goBack();
                  }}
                  onCancel={() => navigation.goBack()}
                />
              )}
            </Stack.Screen>
          ) : null}
          <Stack.Screen name="Scan" options={{ title: "Scan" }}>
            {({ navigation }) => <ScanScreen onCode={() => openRoom(navigation)} />}
          </Stack.Screen>
          {/* An invite link, opened in the app (screens/invite.tsx). */}
          <Stack.Screen name="Invite" options={{ title: "Invite" }}>
            {({ route }) => <InviteScreen handle={route.params.handle} />}
          </Stack.Screen>
          {/* Development builds only, like the Settings card that
              opens it: a release binary has no route to it at all. */}
          {__DEV__ ? (
            <Stack.Screen
              name="Lab"
              component={LabScreen}
              options={{ title: "Design lab" }}
            />
          ) : null}
          {__DEV__ ? (
            <Stack.Screen
              name="Experiments"
              component={ExperimentsScreen}
              options={{ title: "Experiments" }}
            />
          ) : null}
          {/* Every build: the profile's trade bar opens it (2026-12-18). */}
          <Stack.Screen name="TradeCompare" options={{ title: "Trade possibilities" }}>
            {({ route }) => (
              <TradeCompareScreen playerId={route.params.playerId} name={route.params.name} />
            )}
          </Stack.Screen>
          {__DEV__ ? (
            <Stack.Screen name="LabBring" options={{ title: "What to bring" }}>
              {({ route }) => <LabBringScreen eventId={route.params.eventId} />}
            </Stack.Screen>
          ) : null}
          {/* Every build: Settings opens it only for a development build or
              an admin (src/demo/demo-mode.ts). */}
          <Stack.Screen
            name="DemoShots"
            component={DemoShotsScreen}
            options={{ title: "Demo mode" }}
          />
          <Stack.Screen
            name="Settings"
            component={SettingsScreen}
            options={{ title: "Settings" }}
          />
          <Stack.Screen name="EditProfile" options={{ title: "Edit profile" }}>
            {({ route }) => <EditProfileScreen initialTab={route.params?.tab} />}
          </Stack.Screen>
          <Stack.Screen name="Hunts" options={{ title: "Hunts" }}>
            {({ route }) => <HuntsScreen playerId={route.params?.playerId} />}
          </Stack.Screen>
          <Stack.Screen name="Binders" options={{ title: "Binders" }}>
            {({ route }) => <BindersScreen playerId={route.params?.playerId} />}
          </Stack.Screen>
          <Stack.Screen
            name="Binder"
            /* Floats over the screen it was opened from, blurred, the way
               the Card screen does (2026-12-17): no black page, no header;
               the binder draws its own title and X (screens/binder.tsx). */
            options={{
              title: "Binder",
              headerShown: false,
              presentation: "transparentModal",
              animation: "fade",
              contentStyle: { backgroundColor: "transparent" },
              gestureEnabled: false,
            }}
          >
            {({ route }) => (
              <BinderScreen
                playerId={route.params?.playerId}
                binderId={route.params?.binderId}
                nightId={route.params?.nightId}
                scan={route.params?.scan}
                fresh={route.params?.fresh}
                matches={route.params?.matches}
                queue={route.params?.queue}
              />
            )}
          </Stack.Screen>
          <Stack.Screen name="Shop" options={{ title: "Shop" }}>
            {() => <ShopScreen />}
          </Stack.Screen>
          {/* The Embers store became the Shop; its old name still lands
              there, so every navigate("Store") and old link works. */}
          <Stack.Screen name="Store" options={{ title: "Shop" }}>
            {() => <ShopScreen />}
          </Stack.Screen>
          {/* Customize is a tab of Edit profile now; the old route lands
              on it, so every link to it still works. */}
          <Stack.Screen name="Customize" options={{ title: "Edit profile" }}>
            {({ route }) => (
              <EditProfileScreen
                initialTab={route.params?.area === "showcase" ? "showcase" : "look"}
              />
            )}
          </Stack.Screen>
          <Stack.Screen
            name="Pro"
            component={ProScreen}
            options={{
              title: "cardflare Pro",
              headerTitle: () => (
                <Text
                  numberOfLines={1}
                  accessibilityRole="header"
                  style={{ color: colors.textPrimary, fontSize: 17, fontWeight: "700" }}
                >
                  cardflare <ProMark size={17} />
                </Text>
              ),
            }}
          />
          <Stack.Screen
            name="PlayerProfile"
            component={PlayerProfileScreen}
            options={{ title: "Player" }}
          />
          <Stack.Screen name="NightMatches" options={{ title: "Matches" }}>
            {({ route }) => <NightMatchesScreen code={route.params.code} />}
          </Stack.Screen>
          <Stack.Screen name="NightPlayer" options={{ title: "Player" }}>
            {({ route }) => (
              <NightPlayerScreen
                code={route.params.code}
                playerId={route.params.playerId}
              />
            )}
          </Stack.Screen>
          <Stack.Screen
            name="TradeHistory"
            component={TradeHistoryScreen}
            options={{ title: "History" }}
          />
          <Stack.Screen
            name="LogTrade"
            component={LogTradeScreen}
            options={{ title: "Log a trade" }}
          />
          <Stack.Screen name="FlarePost" options={{ title: "Flare" }}>
            {({ route }) => <FlarePostScreen postId={route.params.postId} />}
          </Stack.Screen>
          <Stack.Screen name="Hunt" options={{ title: "Hunt" }}>
            {({ route }) => <HuntScreen huntId={route.params.huntId} />}
          </Stack.Screen>
          <Stack.Screen name="StoreProfile" options={{ title: "Store" }}>
            {({ route }) => <StoreProfileScreen storeId={route.params.storeId} />}
          </Stack.Screen>
          <Stack.Screen name="StoreChat" options={{ title: "Message" }}>
            {({ route }) => <StoreChatScreen storeId={route.params.storeId} />}
          </Stack.Screen>
          <Stack.Screen name="Remote" options={{ title: "Timer remote" }}>
            {({ route }) => <RemoteScreen storeId={route.params?.storeId} />}
          </Stack.Screen>
          {UI_EXPERIMENT ? (
            <Stack.Screen
              name="Traders"
              component={TradersScreen}
              options={{ title: "Traders near you" }}
            />
          ) : null}
          {/* A card opens as iOS's own sheet over the screen it came from:
              it slides up, the screen behind recedes and dims, and a swipe
              down closes it (screens/card.tsx). The founder: "the whole pop
              up thing we have now is kind of buns", then yes to this. */}
          <Stack.Screen
            name="Card"
            /*
             * No sheet: the card floats on the screen behind, blurred,
             * the way a card in a Feed post opens. The founder: "notice
             * how when you click on a card in the feed, it blurs the
             * background and stuff. thats what i thought you were
             * building for the other elements, such as when you search a
             * card." It fades in over everything; the X or a pull down
             * closes it (card.tsx).
             */
            options={({ route }) => ({
              title: "Card",
              headerShown: false,
              contentStyle: { backgroundColor: "transparent" },
              presentation: "transparentModal",
              /* From a comment's card name it grows out of the name itself (card.tsx). */
              animation: route.params.origin ? "none" : "fade",
              gestureEnabled: false,
            })}
          >
            {({ route }) => (
              <CardScreen
                cardId={route.params.cardId}
                showcase={route.params.showcase}
                chatPick={route.params.chatPick}
                printingId={route.params.printingId}
                origin={route.params.origin}
              />
            )}
          </Stack.Screen>
          {/* A post's comments (2026-12-23): a screen, not a pop-up over the
              app, so a card opened from a comment sits on top of them and
              closes back onto the same conversation. The sheet slides and
              dims itself (comments-sheet.tsx). */}
          <Stack.Screen
            name="Comments"
            options={{
              headerShown: false,
              contentStyle: { backgroundColor: "transparent" },
              presentation: "transparentModal",
              animation: "none",
              gestureEnabled: false,
            }}
          >
            {({ route }) => (
              <CommentsScreen postId={route.params.postId} cards={route.params.cards} />
            )}
          </Stack.Screen>
          {/* The composer is a sheet over wherever it was opened - over a
              card's sheet it stacks on it - so a swipe down or back lands
              exactly there (src/open-composer.ts). */}
          <Stack.Screen
            name="Compose"
            component={HubScreen}
            /* Only as tall as what is in it, not the whole screen: the
               founder, "there is no need for this screen to extend so far
               vertically ... it should slide up just below the preview
               button." iOS's form sheet, fitted to its contents. */
            /* Our own sheet, anchored to the bottom edge (2026-12-01): iOS
               floats a part-height form sheet above the bottom, which read
               as cut off. "should just be a slide up from bottom". It
               draws its own grabber and title (flare-composer.tsx). */
            options={{
              title: "Post a Flare",
              headerShown: false,
              presentation: "transparentModal",
              /* The sheet slides itself and the screen behind fades with
                 it (flare-composer.tsx): no route animation on top. */
              animation: "none",
              contentStyle: { backgroundColor: "transparent" },
              gestureEnabled: false,
            }}
          />
          <Stack.Screen
            name="ShowcaseSearch"
            component={ShowcaseSearchScreen}
            /* The Search screen, whole, as AddCards is: a result opens the
               real Card screen over it. */
            options={{ title: "Add to showcase", headerShown: false, presentation: "modal" }}
          />
          <Stack.Screen
            name="AddCards"
            component={AddCardsScreen}
            /* Over the composer, the whole screen: it is Search. */
            options={{ title: "Add cards", headerShown: false, presentation: "modal" }}
          />
          <Stack.Screen
            name="GameHub"
            component={GameHubScreen}
            options={({ route }) => ({ title: gameShortName(route.params.game) })}
          />
          <Stack.Screen name="PostFlare" options={{ title: "Send a Flare" }}>
            {({ route }) => (
              <FlareComposer
                target={{ kind: "room", code: route.params.code }}
                openToTrades={route.params.openToTrades}
              />
            )}
          </Stack.Screen>
        </Stack.Navigator>
      </NavigationContainer>
    </StartupGuard>
  );
}
