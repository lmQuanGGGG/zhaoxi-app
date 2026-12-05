"use client";

/*
 * "Mở gian hàng" on the customer web: a signed-in ZhaoXi account applies for a store.
 * Same form model, questions, validation and copy as the partner web and the Partner app (@zhaoxi/store-signup),
 * same backend (/api/onboarding via the /api/platform-onboarding proxies). Admin still approves by hand;
 * an approved store gets a 2-month free trial, then the platform fee (see backend platform-fee-service).
 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useZhaoXiAppLocale, type ZhaoXiAppLocale } from "@zhaoxi/i18n";
import { useZhaoXiSession } from "@zhaoxi/auth";
import { LocationPicker } from "@zhaoxi/onboarding";
import {
  CITIES, OPEN_APPLICATION_LIMIT, SIGNUP_QUESTIONS, STEPS, emptyForm, firstInvalidStep, formFromApplication, isModule,
  onboardingCopy, openApplications, partnerApplications, submitPayload, validateStep,
  type Application, type FieldErrors, type OnboardingForm, type OnboardingStatus, type SignupQuestion, type StoreSignupLocale, type Target,
} from "@zhaoxi/store-signup";

const PETROL = "#00323A";
const ACCENT = "#0a7c86";
const MUTED = "#5b6b70";
const PAGE_PATH = "/mo-gian-hang";
/** The privacy policy lives on the partner web. */
const PARTNER_PRIVACY_URL = `${(process.env.NEXT_PUBLIC_ZHAOXI_PARTNER_URL || "https://zhaoxi-partner.vercel.app").replace(/\/+$/, "")}/privacy`;

/** The shared sign-up copy has no Korean yet: Korean readers get English. */
const signupLocale = (locale: ZhaoXiAppLocale): StoreSignupLocale => (locale === "ko-KR" ? "en-US" : locale);

const pageCopy: Record<ZhaoXiAppLocale, {
  back: string; loginTitle: string; loginBody: string; login: string; trialTitle: string; trialBody: string;
  myStores: string; applications: string; reload: string; guestError: string;
}> = {
  "vi-VN": {
    back: "Tài khoản", loginTitle: "Đăng nhập để mở gian hàng", loginBody: "Hồ sơ gian hàng gắn với tài khoản ZhaoXi của bạn, nên cần đăng nhập bằng tài khoản thật (không dùng chế độ khách).", login: "Đăng nhập",
    trialTitle: "Dùng thử miễn phí 2 tháng", trialBody: "Sau khi ZhaoXi duyệt, gian hàng được dùng miễn phí 2 tháng. Trước khi hết hạn 7 ngày, ZhaoXi sẽ nhắc bạn thanh toán phí sàn 1.000.000đ để tiếp tục nhận đơn.",
    myStores: "Gian hàng của bạn", applications: "Hồ sơ đã gửi", reload: "Tải lại", guestError: "Tài khoản khách không mở được gian hàng. Hãy đăng nhập tài khoản ZhaoXi.",
  },
  "en-US": {
    back: "Account", loginTitle: "Sign in to open a store", loginBody: "Store applications belong to your ZhaoXi account, so you need a real account (not guest mode).", login: "Sign in",
    trialTitle: "2 months free", trialBody: "Once ZhaoXi approves it, your store is free for 2 months. 7 days before the trial ends, ZhaoXi reminds you to pay the 1,000,000 VND platform fee to keep taking orders.",
    myStores: "Your stores", applications: "Applications", reload: "Reload", guestError: "Guest accounts can't open a store. Sign in with a ZhaoXi account.",
  },
  "zh-CN": {
    back: "账户", loginTitle: "登录后开店", loginBody: "店铺申请绑定您的 ZhaoXi 账户，需要使用正式账户登录（不能用游客模式）。", login: "登录",
    trialTitle: "免费试用 2 个月", trialBody: "ZhaoXi 审核通过后，店铺可免费使用 2 个月。试用结束前 7 天，ZhaoXi 会提醒您支付 1,000,000 越盾平台费以继续接单。",
    myStores: "我的店铺", applications: "已提交的申请", reload: "重新加载", guestError: "游客账户无法开店，请登录 ZhaoXi 账户。",
  },
  "zh-TW": {
    back: "帳戶", loginTitle: "登入後開店", loginBody: "店鋪申請綁定您的 ZhaoXi 帳戶，需要使用正式帳戶登入（不能用訪客模式）。", login: "登入",
    trialTitle: "免費試用 2 個月", trialBody: "ZhaoXi 審核通過後，店鋪可免費使用 2 個月。試用結束前 7 天，ZhaoXi 會提醒您支付 1,000,000 越盾平台費以繼續接單。",
    myStores: "我的店鋪", applications: "已送出的申請", reload: "重新載入", guestError: "訪客帳戶無法開店，請登入 ZhaoXi 帳戶。",
  },
  "ko-KR": {
    back: "계정", loginTitle: "로그인 후 매장 열기", loginBody: "매장 신청은 ZhaoXi 계정에 연결되므로 실제 계정으로 로그인해야 합니다(게스트 모드 불가).", login: "로그인",
    trialTitle: "2개월 무료 체험", trialBody: "ZhaoXi 승인 후 매장을 2개월 동안 무료로 사용할 수 있습니다. 체험 종료 7일 전에 주문을 계속 받으려면 플랫폼 이용료 1,000,000동을 결제하라는 알림을 보내 드립니다.",
    myStores: "내 매장", applications: "제출한 신청서", reload: "다시 불러오기", guestError: "게스트 계정으로는 매장을 열 수 없습니다. ZhaoXi 계정으로 로그인하세요.",
  },
};

type Phase = "loading" | "login" | "error" | "hub" | "wizard";
type ApiEnvelope<T> = { ok?: boolean; data?: T; error?: { code?: string; message?: string } };

const card: CSSProperties = { background: "#fff", borderRadius: 22, padding: 18, boxShadow: "0 10px 30px rgba(0,50,58,.08), 0 2px 6px rgba(0,50,58,.05)" };
const glass: CSSProperties = { borderRadius: 22, padding: 16, background: "linear-gradient(145deg,rgba(225,245,246,.9),rgba(255,255,255,.7))", backdropFilter: "blur(18px)", boxShadow: "0 10px 30px rgba(0,50,58,.08), inset 0 1px 0 rgba(255,255,255,.9)" };
const input: CSSProperties = { width: "100%", boxSizing: "border-box", padding: "12px 14px", borderRadius: 14, border: "none", background: "#f1f5f5", fontSize: 15, color: PETROL, outline: "none" };
const primary: CSSProperties = { border: "none", borderRadius: 16, padding: "13px 18px", background: PETROL, color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" };
const secondary: CSSProperties = { ...primary, background: "#e8f1f2", color: PETROL };

const statusChip: Record<string, { bg: string; fg: string }> = {
  approved: { bg: "#e3f6ea", fg: "#0f7a3d" },
  rejected: { bg: "#fdecec", fg: "#b42318" },
  pending: { bg: "#fff4dc", fg: "#9a6400" },
};

export default function OpenStorePage() {
  const { locale } = useZhaoXiAppLocale();
  const session = useZhaoXiSession();
  const t = onboardingCopy[signupLocale(locale)];
  const p = pageCopy[locale] ?? pageCopy["vi-VN"];
  const lang = signupLocale(locale);

  const [phase, setPhase] = useState<Phase>("loading");
  const [status, setStatus] = useState<OnboardingStatus>({ applications: [], partnerOrganizations: [] });
  const [target, setTarget] = useState<Target>({ kind: "new" });
  const [form, setForm] = useState<OnboardingForm>(emptyForm);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [opening, setOpening] = useState(false);

  const isGuest = session?.authMethod === "guest";

  const load = useCallback(async () => {
    setPhase("loading");
    try {
      const response = await fetch("/api/platform-onboarding/status", { cache: "no-store" });
      if (response.status === 401) { setPhase("login"); return; }
      const body = (await response.json().catch(() => null)) as ApiEnvelope<OnboardingStatus> | null;
      if (!response.ok || !body?.ok || !body.data) { setPhase("error"); return; }
      setStatus({ applications: body.data.applications ?? [], partnerOrganizations: body.data.partnerOrganizations ?? [] });
      setPhase("hub");
    } catch {
      setPhase("error");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const applications = useMemo(() => partnerApplications(status), [status]);
  const open = useMemo(() => openApplications(status), [status]);
  const atLimit = open.length >= OPEN_APPLICATION_LIMIT;

  function startWizard(next: Target) {
    setTarget(next);
    setForm(next.kind === "edit" ? formFromApplication(next.app) : emptyForm());
    setStep(0);
    setErrors({});
    setNotice(null);
    setPhase("wizard");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const patch = (values: Partial<OnboardingForm>) => setForm((current) => ({ ...current, ...values }));
  const setAnswer = (key: string, value: string | string[]) => setForm((current) => ({ ...current, answers: { ...current.answers, [key]: value } }));

  function next() {
    const problems = validateStep(STEPS[step], form);
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setStep((value) => Math.min(value + 1, STEPS.length - 1));
  }

  async function submit() {
    const invalid = firstInvalidStep(form);
    if (invalid >= 0) {
      setErrors(validateStep(STEPS[invalid], form));
      setStep(invalid);
      setNotice({ tone: "error", text: t.review.checkFirst });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/platform-onboarding/submit", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(submitPayload(form, target)),
      });
      const body = (await response.json().catch(() => null)) as ApiEnvelope<unknown> | null;
      if (response.status === 401) { setPhase("login"); return; }
      if (!response.ok || !body?.ok) {
        const code = body?.error?.code || "";
        const text = code === "ONBOARDING_GUEST" ? p.guestError : t.apiErrors[code] || t.status.submitFailed;
        setNotice({ tone: "error", text });
        return;
      }
      await load();
      setNotice({ tone: "ok", text: t.status.submitted });
    } catch {
      setNotice({ tone: "error", text: t.status.submitFailed });
    } finally {
      setBusy(false);
    }
  }

  async function openPartner() {
    setOpening(true);
    setNotice(null);
    try {
      const response = await fetch("/api/platform-account/role-switch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ targetRole: "partner" }) });
      const body = (await response.json().catch(() => null)) as ApiEnvelope<{ url?: string }> | null;
      if (response.ok && body?.ok && body.data?.url) { window.location.href = body.data.url; return; }
      setNotice({ tone: "error", text: t.approved.openFailed });
    } catch {
      setNotice({ tone: "error", text: t.approved.openFailed });
    } finally {
      setOpening(false);
    }
  }

  const needLogin = phase === "login" || (isGuest && phase !== "loading");

  return (
    <main style={{ width: "min(100%,560px)", margin: "0 auto", minHeight: "100dvh", padding: "18px 16px 48px", boxSizing: "border-box", background: "linear-gradient(180deg,#eef6f6 0%,#f7faf9 40%)", fontFamily: "Inter,Arial,sans-serif", color: PETROL }}>
      <Link href="/profile" style={{ textDecoration: "none", color: ACCENT, fontWeight: 600 }}>← {p.back}</Link>
      <header style={{ margin: "18px 2px 16px" }}>
        <small style={{ color: ACCENT, fontWeight: 800, letterSpacing: 0.4 }}>{t.eyebrow}</small>
        <h1 style={{ margin: "6px 0 8px", fontSize: 26, lineHeight: 1.2 }}>{t.title}</h1>
        <p style={{ margin: 0, color: MUTED, lineHeight: 1.5 }}>{t.lede}</p>
      </header>

      <section style={{ ...glass, display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 16 }}>
        <span aria-hidden style={{ fontSize: 30, filter: "drop-shadow(0 4px 6px rgba(0,50,58,.2))" }}>🎁</span>
        <div>
          <b>{p.trialTitle}</b>
          <p style={{ margin: "4px 0 0", color: MUTED, fontSize: 14, lineHeight: 1.5 }}>{p.trialBody}</p>
        </div>
      </section>

      {notice && (
        <div role={notice.tone === "error" ? "alert" : "status"} style={{ ...card, padding: 14, marginBottom: 14, background: notice.tone === "ok" ? "#e9f8ef" : "#fff1f1", color: notice.tone === "ok" ? "#0f7a3d" : "#b42318" }}>{notice.text}</div>
      )}

      {phase === "loading" && <div style={{ ...card, color: MUTED }}>{t.status.loading}</div>}

      {phase === "error" && (
        <div style={{ ...card, display: "grid", gap: 12 }}>
          <span style={{ color: "#b42318" }}>{t.status.loadError}</span>
          <button type="button" style={secondary} onClick={() => void load()}>{t.a.retry}</button>
        </div>
      )}

      {needLogin && (
        <section style={{ ...card, display: "grid", gap: 12, textAlign: "center" }}>
          <span aria-hidden style={{ fontSize: 42 }}>🔐</span>
          <h2 style={{ margin: 0, fontSize: 20 }}>{p.loginTitle}</h2>
          <p style={{ margin: 0, color: MUTED, lineHeight: 1.5 }}>{p.loginBody}</p>
          <Link href={`/login?redirect=${encodeURIComponent(PAGE_PATH)}`} style={{ ...primary, textDecoration: "none", display: "block" }}>{p.login}</Link>
        </section>
      )}

      {!needLogin && phase === "hub" && (
        <div style={{ display: "grid", gap: 16 }}>
          {status.partnerOrganizations.length > 0 && (
            <section style={{ ...card, display: "grid", gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 17 }}>{p.myStores}</h2>
              {status.partnerOrganizations.map((org) => (
                <div key={org.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "10px 12px", borderRadius: 16, background: "#f4f8f8" }}>
                  <div>
                    <b>{org.name}</b>
                    <div style={{ color: MUTED, fontSize: 13 }}>{isModule(org.type) ? t.modules[org.type].label : org.type}</div>
                  </div>
                  <button type="button" style={{ ...primary, padding: "9px 14px", fontSize: 14 }} disabled={opening} onClick={() => void openPartner()}>{opening ? t.approved.opening : t.hub.manage}</button>
                </div>
              ))}
            </section>
          )}

          {applications.length > 0 && (
            <section style={{ ...card, display: "grid", gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 17 }}>{p.applications}</h2>
              {applications.map((app) => <ApplicationRow key={app.id} app={app} t={t} onEdit={() => startWizard({ kind: "edit", app })} />)}
            </section>
          )}

          <section style={{ ...card, display: "grid", gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>{t.hub.newTitle}</h2>
            <p style={{ margin: 0, color: MUTED, lineHeight: 1.5 }}>{t.hub.newBody}</p>
            <ul style={{ margin: 0, paddingLeft: 18, color: MUTED, fontSize: 14, lineHeight: 1.7 }}>{t.perks.map((perk) => <li key={perk}>{perk}</li>)}</ul>
            {atLimit
              ? <span style={{ color: "#9a6400", fontSize: 14 }}>{t.hub.limit(open.length)}</span>
              : <button type="button" style={primary} onClick={() => startWizard({ kind: "new" })}>{t.hub.newButton}</button>}
          </section>
        </div>
      )}

      {!needLogin && phase === "wizard" && (
        <section style={{ ...card, display: "grid", gap: 16 }}>
          {target.kind === "edit" && <small style={{ color: ACCENT, fontWeight: 600 }}>{t.hub.editing(target.app.businessName || "")}</small>}
          <Progress step={step} labels={STEPS.map((key) => t.steps[key].label)} stepOf={t.stepOf(step + 1, STEPS.length)} />
          <div>
            <h2 style={{ margin: 0, fontSize: 20 }}>{t.steps[STEPS[step]].title}</h2>
            <p style={{ margin: "4px 0 0", color: MUTED, fontSize: 14 }}>{t.steps[STEPS[step]].desc}</p>
          </div>

          {STEPS[step] === "store" && (
            <>
              <Field label={t.f.businessName} hint={t.f.businessNameHint} error={errors.businessName && t.err[errors.businessName]}>
                <input style={input} value={form.businessName} maxLength={180} placeholder={t.f.businessNamePh} onChange={(e) => patch({ businessName: e.target.value })} />
              </Field>
              <Field label={t.f.intro} optional={t.f.optional} error={errors.intro && t.err[errors.intro]}>
                <textarea style={{ ...input, minHeight: 84, resize: "vertical" }} value={form.intro} maxLength={300} placeholder={t.f.introPh} onChange={(e) => patch({ intro: e.target.value })} />
              </Field>
            </>
          )}

          {STEPS[step] === "service" && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 10 }}>
                {(Object.keys(t.modules) as (keyof typeof t.modules)[]).map((code) => {
                  const selected = form.businessType === code;
                  return (
                    <button key={code} type="button" aria-pressed={selected} onClick={() => patch({ businessType: code, answers: form.businessType === code ? form.answers : {} })}
                      style={{ textAlign: "left", border: "none", cursor: "pointer", borderRadius: 18, padding: 14, background: selected ? PETROL : "#f4f8f8", color: selected ? "#fff" : PETROL, boxShadow: selected ? "0 8px 20px rgba(0,50,58,.25)" : "none" }}>
                      <b style={{ display: "block" }}>{t.modules[code].label}</b>
                      <small style={{ opacity: 0.8 }}>{t.modules[code].desc}</small>
                    </button>
                  );
                })}
              </div>
              {errors.businessType && <ErrorText text={t.err[errors.businessType]} />}
              {isModule(form.businessType) && SIGNUP_QUESTIONS[form.businessType].length > 0 && (
                <div style={{ display: "grid", gap: 14 }}>
                  <b>{t.questionsTitle(t.modules[form.businessType].label)}</b>
                  {SIGNUP_QUESTIONS[form.businessType].map((question) => {
                    const code = errors[`q.${question.key}`];
                    return <QuestionField key={question.key} question={question} lang={lang} value={form.answers[question.key]} optional={t.f.optional} multiHint={t.multiHint} error={code && t.err[code]} onChange={(value) => setAnswer(question.key, value)} />;
                  })}
                </div>
              )}
            </>
          )}

          {STEPS[step] === "location" && (
            <>
              <Field label={t.f.city} error={errors.city && t.err[errors.city]}>
                <select style={input} value={(CITIES as readonly string[]).includes(form.city) ? form.city : "__other"} onChange={(e) => patch({ city: e.target.value === "__other" ? "" : e.target.value })}>
                  {CITIES.map((city) => <option key={city} value={city}>{city}</option>)}
                  <option value="__other">{t.f.cityOther}</option>
                </select>
                {!(CITIES as readonly string[]).includes(form.city) && <input style={{ ...input, marginTop: 8 }} value={form.city} maxLength={120} placeholder={t.f.cityOtherPh} onChange={(e) => patch({ city: e.target.value })} />}
              </Field>
              <Field label={t.f.address} hint={t.f.addressHint} error={errors.addressText && t.err[errors.addressText]}>
                <LocationPicker locale={locale} address={form.addressText} point={form.latitude !== null && form.longitude !== null ? { latitude: form.latitude, longitude: form.longitude } : null}
                  onAddress={(addressText) => patch({ addressText })} onPoint={(point) => patch({ latitude: point.latitude, longitude: point.longitude })} />
                <small style={{ color: form.latitude !== null ? "#0f7a3d" : MUTED }}>{form.latitude !== null ? t.f.pointSet : t.f.pointMissing}</small>
              </Field>
            </>
          )}

          {STEPS[step] === "contact" && (
            <>
              <Field label={t.f.contactName} error={errors.contactName && t.err[errors.contactName]}>
                <input style={input} value={form.contactName} maxLength={120} placeholder={t.f.contactNamePh} autoComplete="name" onChange={(e) => patch({ contactName: e.target.value })} />
              </Field>
              <Field label={t.f.phone} hint={t.f.phoneHint} error={errors.phone && t.err[errors.phone]}>
                <input style={input} value={form.phone} inputMode="tel" autoComplete="tel" placeholder={t.f.phonePh} onChange={(e) => patch({ phone: e.target.value })} />
              </Field>
              <Field label={t.f.email} optional={t.f.optional} error={errors.email && t.err[errors.email]}>
                <input style={input} value={form.email} type="email" autoComplete="email" maxLength={120} placeholder={t.f.emailPh} onChange={(e) => patch({ email: e.target.value })} />
              </Field>
              <Field label={t.f.license} optional={t.f.optional} hint={t.f.licenseHint} error={errors.license && t.err[errors.license]}>
                <input style={input} value={form.license} maxLength={60} placeholder={t.f.licensePh} onChange={(e) => patch({ license: e.target.value })} />
              </Field>
              <Field label={t.f.notes} optional={t.f.optional} error={errors.notes && t.err[errors.notes]}>
                <textarea style={{ ...input, minHeight: 72, resize: "vertical" }} value={form.notes} maxLength={400} placeholder={t.f.notesPh} onChange={(e) => patch({ notes: e.target.value })} />
              </Field>
            </>
          )}

          {STEPS[step] === "review" && (
            <>
              <dl style={{ margin: 0, display: "grid", gap: 10 }}>
                <ReviewRow label={t.summary.store} value={form.businessName} empty={t.review.empty} onEdit={() => setStep(0)} edit={t.a.edit} />
                <ReviewRow label={t.summary.service} value={isModule(form.businessType) ? t.modules[form.businessType].label : ""} empty={t.review.empty} onEdit={() => setStep(1)} edit={t.a.edit} />
                <ReviewRow label={t.summary.address} value={[form.addressText, form.city].filter(Boolean).join(", ")} empty={t.review.empty} onEdit={() => setStep(2)} edit={t.a.edit} />
                <ReviewRow label={t.summary.contact} value={[form.contactName, form.phone, form.email].filter(Boolean).join(" · ")} empty={t.review.empty} onEdit={() => setStep(3)} edit={t.a.edit} />
              </dl>
              <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14, lineHeight: 1.5 }}>
                <input type="checkbox" checked={form.agree} onChange={(e) => patch({ agree: e.target.checked })} style={{ marginTop: 3, accentColor: PETROL }} />
                <span>{t.review.agree} <a href={PARTNER_PRIVACY_URL} target="_blank" rel="noreferrer" style={{ color: ACCENT }}>{t.review.privacy}</a>.</span>
              </label>
              {errors.agree && <ErrorText text={t.err[errors.agree]} />}
            </>
          )}

          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" style={{ ...secondary, flex: 1 }} disabled={busy} onClick={() => (step === 0 ? setPhase("hub") : setStep(step - 1))}>{t.a.back}</button>
            {step < STEPS.length - 1
              ? <button type="button" style={{ ...primary, flex: 2 }} onClick={next}>{t.a.next}</button>
              : <button type="button" style={{ ...primary, flex: 2, opacity: busy ? 0.7 : 1 }} disabled={busy} onClick={() => void submit()}>{busy ? t.a.submitting : t.a.submit}</button>}
          </div>
        </section>
      )}
    </main>
  );
}

type SignupCopy = (typeof onboardingCopy)[StoreSignupLocale];

function ApplicationRow({ app, t, onEdit }: { app: Application; t: SignupCopy; onEdit: () => void }) {
  const state = app.status === "approved" ? t.approved : app.status === "rejected" ? t.rejected : t.pending;
  const chip = statusChip[app.status] ?? statusChip.pending;
  const sentAt = app.submittedAt ? new Date(app.submittedAt).toLocaleDateString() : "";
  return (
    <div style={{ display: "grid", gap: 6, padding: 12, borderRadius: 16, background: "#f4f8f8" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <b>{app.businessName || t.review.empty}</b>
        <span style={{ padding: "3px 10px", borderRadius: 999, fontSize: 12, fontWeight: 700, background: chip.bg, color: chip.fg }}>{state.chip}</span>
      </div>
      <small style={{ color: MUTED }}>{isModule(app.businessType) ? t.modules[app.businessType].label : app.businessType}{sentAt ? ` · ${t.pending.sentAt}: ${sentAt}` : ""}</small>
      {app.status === "rejected" && app.reviewNote && <div style={{ fontSize: 14, color: "#b42318" }}><b>{t.rejected.note}:</b> {app.reviewNote}</div>}
      {app.status !== "approved" && (
        <button type="button" onClick={onEdit} style={{ ...secondary, padding: "9px 12px", fontSize: 14, justifySelf: "start" }}>{app.status === "rejected" ? t.rejected.fix : t.pending.update}</button>
      )}
    </div>
  );
}

function Progress({ step, labels, stepOf }: { step: number; labels: string[]; stepOf: string }) {
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <small style={{ color: MUTED, fontWeight: 600 }}>{stepOf} · {labels[step]}</small>
      <div style={{ display: "flex", gap: 6 }} aria-hidden>
        {labels.map((label, index) => <span key={label} style={{ flex: 1, height: 6, borderRadius: 6, background: index <= step ? PETROL : "#dfe9ea" }} />)}
      </div>
    </div>
  );
}

function Field({ label, hint, optional, error, children }: { label: string; hint?: string; optional?: string; error?: string | false; children: ReactNode }) {
  return (
    <label style={{ display: "grid", gap: 6 }}>
      <span style={{ fontWeight: 600, fontSize: 14 }}>{label}{optional && <span style={{ color: MUTED, fontWeight: 400 }}> ({optional})</span>}</span>
      {children}
      {hint && !error && <small style={{ color: MUTED }}>{hint}</small>}
      {error && <ErrorText text={error} />}
    </label>
  );
}

function ErrorText({ text }: { text: string }) {
  return <small role="alert" style={{ color: "#b42318" }}>{text}</small>;
}

function QuestionField({ question, lang, value, optional, multiHint, error, onChange }: {
  question: SignupQuestion; lang: StoreSignupLocale; value: string | string[] | undefined; optional: string; multiHint: string; error?: string | false; onChange: (value: string | string[]) => void;
}) {
  const label = question.label[lang];
  const placeholder = question.placeholder?.[lang];
  if (question.kind === "choice" || question.kind === "multi") {
    const selected = Array.isArray(value) ? value : value ? [value] : [];
    const toggle = (option: string) => {
      if (question.kind === "choice") onChange(option);
      else onChange(selected.includes(option) ? selected.filter((item) => item !== option) : [...selected, option]);
    };
    return (
      <div style={{ display: "grid", gap: 6 }}>
        <span style={{ fontWeight: 600, fontSize: 14 }}>{label}{!question.required && <span style={{ color: MUTED, fontWeight: 400 }}> ({optional})</span>}</span>
        {question.kind === "multi" && <small style={{ color: MUTED }}>{multiHint}</small>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {(question.options ?? []).map((option) => {
            const on = selected.includes(option.value);
            return <button key={option.value} type="button" aria-pressed={on} onClick={() => toggle(option.value)} style={{ border: "none", cursor: "pointer", borderRadius: 999, padding: "8px 14px", fontSize: 14, background: on ? PETROL : "#eef4f4", color: on ? "#fff" : PETROL }}>{option.label[lang]}</button>;
          })}
        </div>
        {error && <ErrorText text={error} />}
      </div>
    );
  }
  return (
    <Field label={label} optional={question.required ? undefined : optional} error={error}>
      <input style={input} value={typeof value === "string" ? value : ""} inputMode={question.kind === "number" ? "numeric" : undefined} maxLength={question.max} placeholder={placeholder}
        onChange={(e) => onChange(question.kind === "number" ? e.target.value.replace(/\D/g, "") : e.target.value)} />
    </Field>
  );
}

function ReviewRow({ label, value, empty, edit, onEdit }: { label: string; value: string; empty: string; edit: string; onEdit: () => void }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, padding: "10px 12px", borderRadius: 14, background: "#f4f8f8" }}>
      <div style={{ minWidth: 0 }}>
        <dt style={{ color: MUTED, fontSize: 12 }}>{label}</dt>
        <dd style={{ margin: "2px 0 0", fontWeight: 600, overflowWrap: "anywhere" }}>{value || empty}</dd>
      </div>
      <button type="button" onClick={onEdit} style={{ border: "none", background: "none", color: ACCENT, fontWeight: 600, cursor: "pointer" }}>{edit}</button>
    </div>
  );
}
