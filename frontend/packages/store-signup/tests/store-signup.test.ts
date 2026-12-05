// Shared store sign-up model: the Partner app and partner web must ask and write the same thing.
// Run: cd frontend/packages/store-signup && npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import * as web from "../../../apps/partner/app/_lib/store-modules";
import * as webForm from "../../../apps/partner/app/onboarding/form";
import { onboardingCopy as webCopy } from "../../../apps/partner/app/onboarding/copy";
import { SIGNUP_QUESTIONS, STORE_MODULES, STORE_SIGNUP_LOCALES, composeNotes, emptyForm, formFromApplication, onboardingCopy, submitPayload, validateStep, type OnboardingForm } from "../src";

// Until partner web re-exports this package, its copies must not drift from it.
test("partner web asks the same questions as the shared model", () => {
  assert.deepEqual([...web.STORE_MODULES], [...STORE_MODULES]);
  assert.deepEqual(web.SIGNUP_QUESTIONS, SIGNUP_QUESTIONS);
  assert.deepEqual(Object.keys(webCopy), Object.keys(onboardingCopy));
  for (const locale of STORE_SIGNUP_LOCALES) assert.equal(JSON.stringify(webCopy[locale]), JSON.stringify(onboardingCopy[locale]), locale);
});

const housing: OnboardingForm = {
  ...emptyForm(),
  businessName: "Nhà Hỷ",
  businessType: "housing",
  addressText: "12 Võ Nguyên Giáp, Sơn Trà",
  contactName: "Chị Lan",
  phone: "0905 123 456",
  license: "0401234567",
  answers: { propertyKinds: ["apartment", "homestay"], units: "6", areas: "Sơn Trà" },
};

test("partner web and the shared model write the same application", () => {
  assert.deepEqual(submitPayload(housing), webForm.submitPayload(housing));
  assert.equal(composeNotes(housing), webForm.composeNotes(housing));
});

test("every service's required questions are checked on the service step", () => {
  for (const module of STORE_MODULES) {
    const errors = validateStep("service", { ...emptyForm(), businessType: module });
    const required = SIGNUP_QUESTIONS[module].filter((q) => q.required).map((q) => `q.${q.key}`);
    assert.deepEqual(Object.keys(errors).sort(), required.sort(), module);
  }
  assert.deepEqual(validateStep("service", emptyForm()), { businessType: "required" });
});

test("an application read back keeps its service answers", () => {
  const sent = submitPayload(housing);
  const back = formFromApplication({ id: "a1", role: "partner", status: "rejected", ...sent });
  assert.deepEqual(back.answers, { propertyKinds: ["apartment", "homestay"], units: "6", areas: "Sơn Trà" });
  assert.equal(back.license, "0401234567");
  assert.equal(back.phone, "0905123456");
});

test("every question has text in all four languages", () => {
  for (const module of STORE_MODULES) for (const q of SIGNUP_QUESTIONS[module]) {
    for (const locale of STORE_SIGNUP_LOCALES) {
      assert.ok(q.label[locale], `${module}.${q.key} ${locale}`);
      for (const option of q.options || []) assert.ok(option.label[locale], `${module}.${q.key}.${option.value} ${locale}`);
    }
  }
});
