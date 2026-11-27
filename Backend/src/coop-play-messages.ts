/**
 * What a co-op ping says — pure, no I/O.
 *
 * Browser pings are empty: the service worker (Web/sw.js) asks the Worker
 * what happened and writes the words itself. The iPhone app's pings travel
 * through Apple and must carry their words, so the Worker writes them here
 * from the player's current view. Keep the two in step: same titles, same
 * sentences, same link.
 */

import type { PlayView } from "./coop-play-core";
import type { PushKind } from "./coop-play-pushq";

export interface PingMessage {
  readonly kind: PushKind;
  readonly title: string;
  readonly body: string;
  /** Where a tap takes the player, inside the app. */
  readonly url: string;
  /**
   * The notification's buttons, registered by the app under these names:
   * "COOP_MATCHED" has On my way and Pass. The others have none.
   */
  readonly category: "COOP_MATCHED" | "COOP_ENDED" | "COOP_LOOKING";
  /** A party found breaks through Focus (time-sensitive); the rest do not. */
  readonly urgent: boolean;
  /** One notification per kind on the lock screen: a newer ping replaces the older. */
  readonly collapseId: string;
}

function names(list: readonly string[]): string {
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/**
 * The ping for `kind`, written from the player's view at send time (a party
 * may have changed since the ping was queued, so the names are current).
 */
export function pingMessage(kind: PushKind, view: PlayView | undefined): PingMessage {
  if (kind === "matched") {
    const match = view?.match;
    const others = (match?.members ?? []).filter((m) => !m.isYou).map((m) => m.name);
    return {
      kind,
      title: "Party found!",
      body: others.length
        ? `${names(others)} ${others.length === 1 ? "is" : "are"} ready to climb. Open SpireVault to team up.`
        : "Your co-op party is ready. Open SpireVault to team up.",
      url: match ? `/party/${match.matchId}` : "/coop",
      category: "COOP_MATCHED",
      urgent: true,
      collapseId: "coop-matched",
    };
  }
  if (kind === "ended") {
    return {
      kind,
      title: "Your co-op search ended",
      body: "Nobody joined in time. Tap Play when you're back and you'll be first in line for the next player.",
      url: "/coop",
      category: "COOP_ENDED",
      urgent: false,
      collapseId: "coop-ended",
    };
  }
  return {
    kind,
    title: "Someone's looking for co-op",
    body: "A player just tapped Play on SpireVault. Tap Play now and you'll be matched.",
    url: "/coop",
    category: "COOP_LOOKING",
    urgent: false,
    collapseId: "coop-looking",
  };
}
