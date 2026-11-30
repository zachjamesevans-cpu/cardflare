import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import type { StackParams } from "../App";

/**
 * The one way to open the live room, wherever the room lives.
 *
 * Room is a stack screen now, whichever way the Local switch is set:
 * its tab slot is Nights (the founder, 2026-10-03: "Trying to keep our
 * tabs to our 'hero's'"), and the Nights screen's "Scan or enter a
 * code" is the door to it. Every door into the room still goes through
 * here, so if the room ever moves again they all move at once.
 */
export function openRoom(
  navigation: Pick<NativeStackNavigationProp<StackParams>, "navigate">,
): void {
  navigation.navigate("Room");
}

/**
 * The code the phone just ARRIVED at: matched to the store's pin by the
 * store banner, or read off the counter's QR by the camera. The room
 * joins by itself only for this code (autoJoin in screens/room.tsx).
 * Opening a remembered room at home must never join it: the simulator
 * relaunched onto Dragon's Lair's room and opened a walk-in room there
 * with nobody in the shop (2026-11-29). In memory only, so a relaunch
 * forgets it, and taken once.
 */
let arrival: string | null = null;

export function markArrival(code: string): void {
  arrival = code.trim().toUpperCase();
}

export function takeArrival(code: string): boolean {
  const here = arrival !== null && arrival === code.trim().toUpperCase();
  if (here) arrival = null;
  return here;
}
