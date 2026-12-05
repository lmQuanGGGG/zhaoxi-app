// Expo refuses a request whose tokens belong to several Expo projects. Store alerts mix the Partner app's
// tokens with the ZhaoXi host's, so the sender has to split the batch per project.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { resetExpoPushProjects, sendExpoPush, type ExpoPushMessage } from "@/lib/services/expo-push";

const PROJECT: Record<string, string> = { P1: "@zx/zhaoxi-partner", P2: "@zx/zhaoxi-partner", H1: "@zx/zhaoxi", H2: "@zx/zhaoxi" };
const token = (name: string) => `ExponentPushToken[${name}]`;
const message = (name: string): ExpoPushMessage => ({ to: token(name), title: "t" });
const nameOf = (to: string) => to.slice("ExponentPushToken[".length, -1);

describe("sendExpoPush", () => {
  const realFetch = globalThis.fetch;
  let requests: string[][] = [];

  /** Behaves like Expo: one project per request, tickets in order, `GONE` is an unregistered device. */
  beforeEach(() => {
    resetExpoPushProjects();
    requests = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const messages = JSON.parse(String(init?.body)) as ExpoPushMessage[];
      const names = messages.map((m) => nameOf(m.to));
      requests.push(names);
      const projects = new Map<string, string[]>();
      for (const name of names) projects.set(PROJECT[name] ?? "@zx/other", [...(projects.get(PROJECT[name] ?? "@zx/other") ?? []), token(name)]);
      if (projects.size > 1) {
        return new Response(JSON.stringify({ errors: [{ code: "PUSH_TOO_MANY_EXPERIENCE_IDS", message: "mixed", details: Object.fromEntries(projects) }] }), { status: 400 });
      }
      const tickets = names.map((name) => (name === "GONE" ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok", id: `ticket-${name}` }));
      return new Response(JSON.stringify({ data: tickets }), { status: 200 });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it("one project: a single request, tickets in message order", async () => {
    const tickets = await sendExpoPush([message("P1"), message("P2")]);
    assert.deepEqual(requests, [["P1", "P2"]]);
    assert.deepEqual(tickets.map((t) => t.id), ["ticket-P1", "ticket-P2"]);
  });

  it("Partner app + ZhaoXi host tokens: resent per project, everyone gets the alert, order kept", async () => {
    const tickets = await sendExpoPush([message("H1"), message("P1"), message("H2"), message("P2")]);
    assert.deepEqual(tickets.map((t) => [t.status, t.id]), [["ok", "ticket-H1"], ["ok", "ticket-P1"], ["ok", "ticket-H2"], ["ok", "ticket-P2"]]);
    assert.deepEqual(requests, [["H1", "P1", "H2", "P2"], ["H1", "H2"], ["P1", "P2"]]);
  });

  it("the next send is grouped up front: no refused request again", async () => {
    await sendExpoPush([message("H1"), message("P1")]);
    requests = [];
    const tickets = await sendExpoPush([message("P1"), message("H1")]);
    assert.deepEqual(requests, [["P1"], ["H1"]]);
    assert.deepEqual(tickets.map((t) => t.id), ["ticket-P1", "ticket-H1"]);
  });

  it("a new token next to known ones is sorted out the same way", async () => {
    await sendExpoPush([message("H1"), message("P1")]);
    requests = [];
    const tickets = await sendExpoPush([message("H1"), message("P2"), message("H2")]);
    assert.ok(tickets.every((t) => t.status === "ok"));
    assert.deepEqual(tickets.map((t) => t.id), ["ticket-H1", "ticket-P2", "ticket-H2"]);
  });

  it("an unregistered device keeps its own error ticket at its own position", async () => {
    const tickets = await sendExpoPush([message("H1"), message("GONE"), message("P1")]);
    assert.equal(tickets[0].status, "ok");
    assert.equal(tickets[1].details?.error, "DeviceNotRegistered");
    assert.equal(tickets[2].status, "ok");
  });

  it("Expo down: error tickets, nothing thrown", async () => {
    globalThis.fetch = (async () => new Response("oops", { status: 503 })) as typeof fetch;
    const tickets = await sendExpoPush([message("H1")]);
    assert.deepEqual(tickets.map((t) => t.status), ["error"]);
    globalThis.fetch = (async () => { throw new Error("offline"); }) as typeof fetch;
    assert.deepEqual((await sendExpoPush([message("H1")])).map((t) => t.status), ["error"]);
  });

  it("more than 100 messages go out in batches of 100", async () => {
    const many = Array.from({ length: 230 }, (_, i) => message(`N${i}`));
    const tickets = await sendExpoPush(many);
    assert.deepEqual(requests.map((r) => r.length), [100, 100, 30]);
    assert.equal(tickets.filter((t) => t.status === "ok").length, 230);
  });
});
