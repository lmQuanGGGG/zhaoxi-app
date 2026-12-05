import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  GroupLinkError,
  MAX_GROUP_LINKS,
  normalizeGroupLinks,
  normalizeGroupLinkUrl,
  publicGroupLinks,
  storedGroupLinks,
} from "../lib/services/support-group-links";

const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof GroupLinkError, String(error));
    return { code: error.code, index: error.index };
  }
  assert.fail("expected a GroupLinkError");
};

describe("support group link URLs", () => {
  it("accepts Zalo group invite links and canonicalizes them", () => {
    assert.equal(normalizeGroupLinkUrl("zalo", "https://zalo.me/g/abcdef123"), "https://zalo.me/g/abcdef123");
    assert.equal(normalizeGroupLinkUrl("zalo", "  https://ZALO.me/g/AbC_dEf-12/  "), "https://zalo.me/g/AbC_dEf-12");
    assert.equal(normalizeGroupLinkUrl("zalo", "https://www.zalo.me/g/xyzw1234?src=qr"), "https://zalo.me/g/xyzw1234");
  });

  it("rejects Zalo links that are not https zalo.me/g/…", () => {
    for (const url of [
      "http://zalo.me/g/abcdef123", // not https
      "https://zalo.me/0961499943", // a personal chat, not a group
      "https://zalo.me/g/", // no group code
      "https://zalo.me.evil.com/g/abcdef123",
      "https://chat.zalo.me/g/abcdef123",
      "https://user:pw@zalo.me/g/abcdef123",
      "https://zalo.me:8443/g/abcdef123",
      "zalo.me/g/abcdef123",
      "javascript:alert(1)",
      "",
      null,
    ]) {
      assert.deepEqual(code(() => normalizeGroupLinkUrl("zalo", url)), { code: "GROUP_LINK_ZALO_URL_INVALID", index: null }, String(url));
    }
  });

  it("accepts Telegram invite and public group links", () => {
    assert.equal(normalizeGroupLinkUrl("telegram", "https://t.me/+AbCdEf12345"), "https://t.me/+AbCdEf12345");
    assert.equal(normalizeGroupLinkUrl("telegram", "https://t.me/joinchat/AbCdEf12345"), "https://t.me/joinchat/AbCdEf12345");
    assert.equal(normalizeGroupLinkUrl("telegram", "https://T.ME/zhaoxi_support/"), "https://t.me/zhaoxi_support");
  });

  it("rejects Telegram links that are not https t.me/…", () => {
    for (const url of ["http://t.me/+AbCdEf12345", "https://telegram.org/zhaoxi", "https://t.me/", "https://t.me/ab", "https://t.me/zhaoxi/123/456", "tg://join?invite=abc", "https://t.me.example.com/zhaoxi"]) {
      assert.equal(code(() => normalizeGroupLinkUrl("telegram", url)).code, "GROUP_LINK_TELEGRAM_URL_INVALID", url);
    }
  });

  it("other links: any public https URL", () => {
    assert.equal(normalizeGroupLinkUrl("other", "https://chat.whatsapp.com/AbC123#x"), "https://chat.whatsapp.com/AbC123");
    for (const url of ["http://example.com/g", "https://localhost/g", "https://192.168.1.10/g", "ftp://example.com", "https://exa mple.com", `https://example.com/${"a".repeat(600)}`]) {
      assert.equal(code(() => normalizeGroupLinkUrl("other", url)).code, "GROUP_LINK_URL_INVALID", url);
    }
  });
});

describe("support group link lists", () => {
  it("normalizes a list: labels, ids, order renumbered by the given order", () => {
    const links = normalizeGroupLinks([
      { kind: "telegram", label: "  Nhóm   Telegram ", url: "https://t.me/+AbCdEf12345", order: 5, id: "tg" },
      { kind: "zalo", label: "Nhóm Zalo", url: "https://zalo.me/g/abcdef123", order: 1, enabled: false },
      { kind: "other", url: "https://chat.whatsapp.com/AbC123", order: 5 },
    ]);
    assert.deepEqual(links.map((l) => [l.kind, l.order, l.enabled]), [["zalo", 0, false], ["telegram", 1, true], ["other", 2, true]]);
    assert.equal(links[1].label, "Nhóm Telegram");
    assert.equal(links[1].id, "tg");
    assert.match(links[0].id, /^gl_[a-f0-9]{12}$/, "a link without an id gets one");
    assert.equal(links[2].label, "", "label is optional: the apps show a default per kind");
  });

  it("gives duplicate ids a fresh one", () => {
    const links = normalizeGroupLinks([
      { id: "same", kind: "zalo", url: "https://zalo.me/g/abcdef123" },
      { id: "same", kind: "zalo", url: "https://zalo.me/g/abcdef456" },
    ]);
    assert.equal(new Set(links.map((l) => l.id)).size, 2);
  });

  it("rejects bad lists and names the link to fix", () => {
    assert.deepEqual(code(() => normalizeGroupLinks("nope")), { code: "GROUP_LINKS_INVALID", index: null });
    assert.deepEqual(code(() => normalizeGroupLinks(Array.from({ length: MAX_GROUP_LINKS + 1 }, () => ({ kind: "zalo", url: "https://zalo.me/g/abcdef123" })))), { code: "GROUP_LINKS_TOO_MANY", index: null });
    assert.deepEqual(code(() => normalizeGroupLinks([{ kind: "zalo", url: "https://zalo.me/g/abcdef123" }, { kind: "facebook", url: "https://fb.com/x" }])), { code: "GROUP_LINK_KIND_INVALID", index: 1 });
    assert.deepEqual(code(() => normalizeGroupLinks([{ kind: "zalo", label: "x".repeat(61), url: "https://zalo.me/g/abcdef123" }])), { code: "GROUP_LINK_LABEL_TOO_LONG", index: 0 });
    assert.deepEqual(code(() => normalizeGroupLinks([{ kind: "telegram", url: "https://zalo.me/g/abcdef123" }])), { code: "GROUP_LINK_TELEGRAM_URL_INVALID", index: 0 });
    assert.deepEqual(code(() => normalizeGroupLinks([null])), { code: "GROUP_LINKS_INVALID", index: 0 });
  });

  it("reading stored data drops bad entries instead of failing, and customers get enabled links only", () => {
    const stored = [
      { id: "b", kind: "telegram", label: "TG", url: "https://t.me/+AbCdEf12345", enabled: true, order: 2 },
      { id: "bad", kind: "zalo", label: "Hacked", url: "javascript:alert(1)", enabled: true, order: 0 },
      { id: "a", kind: "zalo", label: "Zalo", url: "https://zalo.me/g/abcdef123", enabled: true, order: 1 },
      { id: "off", kind: "other", label: "Off", url: "https://example.com/g", enabled: false, order: 3 },
    ];
    assert.deepEqual(storedGroupLinks(stored).map((l) => [l.id, l.order]), [["a", 0], ["b", 1], ["off", 2]]);
    assert.deepEqual(publicGroupLinks(stored), [
      { id: "a", kind: "zalo", label: "Zalo", url: "https://zalo.me/g/abcdef123", order: 0 },
      { id: "b", kind: "telegram", label: "TG", url: "https://t.me/+AbCdEf12345", order: 1 },
    ]);
    assert.deepEqual(publicGroupLinks(null), []);
    assert.deepEqual(publicGroupLinks({}), []);
  });
});
