/**
 * Whether the shop is open (2026-12-03), on its own now, apart from Pro.
 *
 * Pro and the Embers shop were hidden together for the App Store launch
 * (pro-enabled.ts). The founder then asked for the shop back, rebuilt
 * "like discord for cosmetics", with packs and Embers bought in the
 * app. So the shop opens without Pro: cosmetics are for everyone, bought
 * with Embers earned trading or bought with money. Pro stays hidden.
 *
 * Twinned at mobile/src/shop-enabled.ts; tests hold the two equal.
 */
export const SHOP_ENABLED = true;
