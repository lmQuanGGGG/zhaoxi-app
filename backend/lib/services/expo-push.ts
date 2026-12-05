// One place that talks to Expo's push API for store alerts.
//
// Expo refuses a whole request when its tokens belong to more than one Expo project
// (`PUSH_TOO_MANY_EXPERIENCE_IDS`, HTTP 400): nobody in the batch gets anything. A store's devices do mix
// projects: the standalone ZhaoXi Partner app (`@…/zhaoxi-partner`) and the ZhaoXi host app running the Partner
// mini app (`@…/zhaoxi`) each have their own token. Expo's error lists which token belongs to which project,
// so the batch is resent once per project. What was learnt is remembered for the life of the server instance,
// so later sends are grouped up front and do not pay for the refused request again.

export type ExpoPushMessage = { to: string } & Record<string, unknown>;
export type ExpoPushTicket = { status?: string; id?: string; message?: string; details?: { error?: string } };

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";
/** Expo accepts up to 100 messages per request. */
const MAX_BATCH = 100;
const MIXED_PROJECTS = "PUSH_TOO_MANY_EXPERIENCE_IDS";
const MAX_REMEMBERED = 5000;

/** Expo token → Expo project (`@owner/slug`), as told by Expo itself. */
const projectOfToken = new Map<string, string>();

type ExpoError = { code?: string; message?: string; details?: unknown };
type Outcome = { tickets: ExpoPushTicket[] } | { errors: ExpoError[]; status: number };

async function post(messages: readonly ExpoPushMessage[]): Promise<Outcome> {
  const response = await fetch(EXPO_PUSH_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "accept-encoding": "gzip, deflate" },
    body: JSON.stringify(messages),
  });
  const payload = (await response.json().catch(() => null)) as { data?: ExpoPushTicket[] | ExpoPushTicket; errors?: ExpoError[] } | null;
  if (!response.ok || !payload?.data) return { errors: Array.isArray(payload?.errors) ? payload.errors : [], status: response.status };
  // A single message may come back as one ticket instead of a list.
  return { tickets: Array.isArray(payload.data) ? payload.data : [payload.data] };
}

/** `details` of the mixed-project error: `{ "@owner/slug": ["ExponentPushToken[…]", …], … }`. */
function rememberProjects(details: unknown) {
  if (!details || typeof details !== "object") return false;
  let learnt = false;
  for (const [project, tokens] of Object.entries(details as Record<string, unknown>)) {
    if (!Array.isArray(tokens)) continue;
    for (const token of tokens) {
      if (typeof token !== "string") continue;
      if (projectOfToken.size >= MAX_REMEMBERED) projectOfToken.clear();
      projectOfToken.set(token, project);
      learnt = true;
    }
  }
  return learnt;
}

function byProject(messages: readonly ExpoPushMessage[], indexes: readonly number[]) {
  const groups = new Map<string, number[]>();
  for (const index of indexes) {
    const project = projectOfToken.get(messages[index].to) ?? "";
    groups.set(project, [...(groups.get(project) ?? []), index]);
  }
  return groups;
}

/**
 * Sends `messages` and returns one ticket per message, in the same order. Never throws: a message that could
 * not be sent gets a `status: "error"` ticket, and the reason is logged.
 */
export async function sendExpoPush(messages: readonly ExpoPushMessage[]): Promise<ExpoPushTicket[]> {
  const tickets: ExpoPushTicket[] = messages.map(() => ({ status: "error", message: "not sent" }));

  const sendGroup = async (indexes: readonly number[], maySplit: boolean): Promise<void> => {
    for (let start = 0; start < indexes.length; start += MAX_BATCH) {
      const chunk = indexes.slice(start, start + MAX_BATCH);
      let outcome: Outcome;
      try {
        outcome = await post(chunk.map((index) => messages[index]));
      } catch (error) {
        console.error("expo push request failed", error);
        continue;
      }
      if ("tickets" in outcome) {
        chunk.forEach((index, position) => {
          if (outcome.tickets[position]) tickets[index] = outcome.tickets[position];
        });
        continue;
      }
      const mixed = outcome.errors.find((error) => error.code === MIXED_PROJECTS);
      if (mixed && maySplit && rememberProjects(mixed.details)) {
        for (const [project, group] of byProject(messages, chunk)) {
          // Tokens Expo did not name: one request each, so they cannot be refused for mixing again.
          if (project) await sendGroup(group, false);
          else for (const index of group) await sendGroup([index], false);
        }
        continue;
      }
      console.error("expo push refused", outcome.status, outcome.errors.map((error) => `${error.code || "?"}: ${error.message || ""}`).join("; "));
    }
  };

  const all = messages.map((_, index) => index);
  // Tokens of unknown project go together first: usually they are one project, and if not Expo says which is which.
  for (const [, group] of byProject(messages, all)) await sendGroup(group, true);
  return tickets;
}

/** Tests only: forget what Expo said about token projects. */
export function resetExpoPushProjects() {
  projectOfToken.clear();
}
