import type { Env } from "./types";
import { deleteRuns } from "./runs";
import { deleteAllRunLinks } from "./run-links";
import { deleteHighlight, highlightIdsBy } from "./highlights";
import { deletePresence, deleteSessionProfile } from "./presence";

/**
 * DELETE /account: a player deletes everything SpireVault keeps about them.
 *
 * App Store guideline 5.1.1(v) requires an app with sign-in to let people
 * delete their account from inside the app; the iPhone app's Settings calls
 * this. Removes, in order:
 *
 *   - the Steam copy of their runs (`runs:<sid>`)
 *   - every link they made to a run, with its picture
 *   - every highlight they shared, with its comments
 *   - their row on the live roster and their saved persona/avatar
 *   - their co-op devices, search and any party that has not started
 *   - the first-seen and persona records the admin stats keep
 *     (`user:<sid>`, `user-meta:<sid>`)
 *   - the session token that made the call
 *
 * Day-stamped analytics markers (`seen:<day>:<sid>`, `signin:<iso>:<sid>`)
 * expire on their own within 90 and 30 days. Comments left on other
 * players' highlights stay, as they do when a player deletes one by hand.
 * Idempotent: a second call finds nothing and still succeeds.
 */
export async function deleteAccount(env: Env, sid: string, token: string | null): Promise<void> {
  await deleteRuns(env, sid);
  await deleteAllRunLinks(env, sid);
  for (const id of await highlightIdsBy(env, sid)) {
    await deleteHighlight(env, id, sid);
  }
  await deletePresence(env, sid);
  await deleteSessionProfile(env, sid);
  if (env.COOP_PLAY) {
    const play = env.COOP_PLAY.get(env.COOP_PLAY.idFromName("global"));
    await play.removeDevices(sid, null).catch(() => undefined);
    await play.signOut(sid, null).catch(() => undefined);
  }
  await env.LOBBIES.delete(`user:${sid}`);
  await env.LOBBIES.delete(`user-meta:${sid}`);
  if (token) await env.LOBBIES.delete(`session:${token}`);
}
