"use client";
import { useEffect, useState } from "react";
import { useZhaoXiLocale, type ZhaoXiLocale } from "@zhaoxi/i18n";
import { Button, Field, FormGrid, InlineStatus, Page, PageHeader, Section, Segmented } from "./_components/panel-kit";

type BannerRow = { title: string; subtitle: string; cityLabel: string };
/** Stored config. bannerEffect, bannerAutoCycle, bannerCycleSeconds and subtitle are kept as saved but no app reads them any more. */
type Config = { bannerEffect: number; bannerAutoCycle: boolean; bannerCycleSeconds: number; recommendationCycleSeconds: number; bannerContent: Record<ZhaoXiLocale, BannerRow> };

const locales: ZhaoXiLocale[] = ["vi-VN", "en-US", "zh-CN", "zh-TW"];
const names = { "zh-CN": "简体中文", "zh-TW": "繁體中文", "vi-VN": "Tiếng Việt", "en-US": "English" } as const;

const COPY = {
  "vi-VN": { title: "Giao diện app khách", save: "Lưu", saved: "Đã lưu", failed: "Không lưu được, thử lại sau.", content: "Banner trang chủ", heading: "Câu chào", city: "Tên thành phố", recommend: "Đổi gợi ý sau (giây)", preview: "Xem trước", note: "Ảnh địa danh Đà Nẵng tự đổi mỗi 3 giây, giống trong app." },
  "en-US": { title: "Customer app look", save: "Save", saved: "Saved", failed: "Could not save, try again later.", content: "Home banner", heading: "Greeting", city: "City name", recommend: "Rotate picks every (seconds)", preview: "Preview", note: "Da Nang landmark photos change every 3 seconds, as in the app." },
  "zh-CN": { title: "客户端外观", save: "保存", saved: "已保存", failed: "保存失败，请稍后重试。", content: "首页横幅", heading: "欢迎语", city: "城市名称", recommend: "推荐轮换间隔（秒）", preview: "预览", note: "岘港地标照片每 3 秒切换一次，与 App 一致。" },
  "zh-TW": { title: "客戶端外觀", save: "儲存", saved: "已儲存", failed: "儲存失敗，請稍後重試。", content: "首頁橫幅", heading: "歡迎語", city: "城市名稱", recommend: "推薦輪換間隔（秒）", preview: "預覽", note: "峴港地標照片每 3 秒切換一次，與 App 一致。" },
} as const;

/** Same photos and order as the customer app hero (apps/customer CustomerHome landmarkSlides). */
const LANDMARKS: { image: string; label: Record<ZhaoXiLocale, string> }[] = [
  { image: "/landmarks/dragon-bridge.webp", label: { "vi-VN": "Cầu Rồng", "en-US": "Dragon Bridge", "zh-CN": "龙桥", "zh-TW": "龍橋" } },
  { image: "/landmarks/ba-na-hills.webp", label: { "vi-VN": "Bà Nà Hills", "en-US": "Ba Na Hills", "zh-CN": "巴拿山", "zh-TW": "巴拿山" } },
  { image: "/landmarks/my-khe-beach.webp", label: { "vi-VN": "Biển Mỹ Khê", "en-US": "My Khe Beach", "zh-CN": "美溪海滩", "zh-TW": "美溪海灘" } },
  { image: "/landmarks/marble-mountains.webp", label: { "vi-VN": "Ngũ Hành Sơn", "en-US": "Marble Mountains", "zh-CN": "五行山", "zh-TW": "五行山" } },
  { image: "/landmarks/linh-ung.webp", label: { "vi-VN": "Chùa Linh Ứng", "en-US": "Linh Ung Pagoda", "zh-CN": "灵应寺", "zh-TW": "靈應寺" } },
  { image: "/landmarks/han-river.webp", label: { "vi-VN": "Sông Hàn", "en-US": "Han River", "zh-CN": "韩江", "zh-TW": "韓江" } },
];
const SLIDE_MS = 3000;

const empty: Config = {
  bannerEffect: 0, bannerAutoCycle: false, bannerCycleSeconds: 20, recommendationCycleSeconds: 60,
  bannerContent: {
    "zh-CN": { title: "欢迎来到岘港", subtitle: "赵喜陪伴您的每一天", cityLabel: "岘港" },
    "zh-TW": { title: "歡迎來到峴港", subtitle: "趙喜陪伴您的每一天", cityLabel: "峴港" },
    "vi-VN": { title: "Chào mừng đến Đà Nẵng", subtitle: "ZhaoXi đồng hành cùng bạn mỗi ngày", cityLabel: "Đà Nẵng" },
    "en-US": { title: "Welcome to Da Nang", subtitle: "ZhaoXi is with you every day", cityLabel: "Da Nang" },
  },
};

/** Home-screen banner and recommendation carousel of the customer app. */
export default function CustomerExperiencePanel() {
  const { locale } = useZhaoXiLocale();
  const t = COPY[locale] ?? COPY["vi-VN"];
  const [cfg, setCfg] = useState<Config>(empty);
  const [editLocale, setEditLocale] = useState<ZhaoXiLocale>(locale);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<boolean | null>(null);
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    fetch("/api/customer-ui-config", { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => {
        if (j?.ok) setCfg({ ...empty, ...j.data, bannerContent: { ...empty.bannerContent, ...j.data.bannerContent } });
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setSlide((v) => (v + 1) % LANDMARKS.length), SLIDE_MS);
    return () => window.clearInterval(timer);
  }, []);

  async function save() {
    setSaving(true);
    setResult(null);
    try {
      const r = await fetch("/api/customer-ui-config", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(cfg) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) throw new Error();
      setCfg((v) => ({ ...v, ...j.data }));
      setResult(true);
    } catch {
      setResult(false);
    } finally {
      setSaving(false);
    }
  }
  const row = cfg.bannerContent[editLocale] ?? empty.bannerContent[editLocale];
  const updateRow = (patch: Partial<BannerRow>) => {
    setCfg((v) => ({ ...v, bannerContent: { ...v.bannerContent, [editLocale]: { ...v.bannerContent[editLocale], ...patch } } }));
    setResult(null);
  };

  return (
    <Page>
      <PageHeader
        icon="push"
        title={t.title}
        aside={result !== null ? <InlineStatus tone={result ? "ok" : "error"}>{result ? t.saved : t.failed}</InlineStatus> : undefined}
        primary={<Button tone="primary" disabled={saving} onClick={() => void save()}>{t.save}</Button>}
      />
      <div className="zx-split">
        <Section title={t.content} aside={<Segmented label={t.content} value={editLocale} onChange={setEditLocale} options={locales.map((x) => ({ value: x, label: names[x] }))} />}>
          <FormGrid>
            <Field label={t.heading} wide><input value={row.title} onChange={(e) => updateRow({ title: e.target.value })} /></Field>
            <Field label={t.city} wide><input value={row.cityLabel} onChange={(e) => updateRow({ cityLabel: e.target.value })} /></Field>
            <Field label={t.recommend} wide>
              <input type="number" min={30} max={300} value={cfg.recommendationCycleSeconds} onChange={(e) => { setCfg((v) => ({ ...v, recommendationCycleSeconds: Number(e.target.value) })); setResult(null); }} />
            </Field>
          </FormGrid>
        </Section>
        <Section title={t.preview}>
          <div className="zx-hero-preview" aria-roledescription="carousel" aria-label={row.cityLabel}>
            {LANDMARKS.map((x, i) => (
              <span key={x.image} className={`zx-hero-preview__slide${i === slide ? " is-active" : ""}`} style={{ backgroundImage: `url(${x.image})` }} aria-hidden="true" />
            ))}
            <span className="zx-hero-preview__city">📍 {row.cityLabel}</span>
            <div className="zx-hero-preview__dots">
              {LANDMARKS.map((x, i) => (
                <button key={x.image} type="button" className={i === slide ? "is-active" : ""} onClick={() => setSlide(i)} aria-label={`${i + 1}/${LANDMARKS.length}`} aria-current={i === slide ? "true" : undefined} />
              ))}
            </div>
            <div className="zx-hero-preview__copy">
              <small>ZHAOXI · {row.cityLabel}</small>
              <strong className="zx-hero-preview__title">{row.title}</strong>
              <b>{LANDMARKS[slide].label[editLocale]}</b>
            </div>
          </div>
          <p className="zx-muted-note">{t.note}</p>
        </Section>
      </div>
    </Page>
  );
}
