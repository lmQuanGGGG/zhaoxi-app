"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { apiLocale, localizeServiceModuleName, useZhaoXiAppLocale } from "@zhaoxi/i18n";
import { useZhaoXiSession } from "@zhaoxi/auth";
import { serviceModules } from "@zhaoxi/branding";
import { formatMarketplacePrice, type MarketplaceRecommendation } from "@zhaoxi/marketplace";
import CustomerLocationBar from "./CustomerLocationBar";
import PersonalizedHomeFeed from "./PersonalizedHomeFeed";
import { CustomerShell } from "./CustomerShell";
import { CustomerIcon, type CustomerIconName } from "./CustomerIcon";
import { ServiceTile3D } from "@zhaoxi/ui/service-art";
import { CustomerServiceIcon } from "./CustomerServiceIcon";
import { getCustomerServiceHref } from "./customer-service-presentation";
import { useClientSWR } from "../_lib/client-cache";
import { thumbnailSrc } from "../_lib/image";
import { modulePrefetchProps } from "../_lib/service-catalog";
import styles from "../hub.module.css";

type CustomerUiConfig = { recommendationCycleSeconds?: number; bannerContent?: Partial<Record<string, { title: string; subtitle?: string; cityLabel?: string }>> };
type ApiModule = { code?: string; name?: string; description?: string; icon?: string; route?: string };
type PersonalizedRecommendation = MarketplaceRecommendation & {reasonCode?:"favorite"|"recent_view"|"ordered"|"popular"|"new"|"explore";personalizedScore?:number};
const WELCOME_SLIDE_INTERVAL_MS=3000;
const landmarkSlides=[
  {image:"/ui/18.3.3/landmarks/dragon-bridge.webp",label:{"vi-VN":"Cầu Rồng","en-US":"Dragon Bridge","ko-KR":"용다리","zh-CN":"龙桥","zh-TW":"龍橋"}},
  {image:"/ui/18.3.3/landmarks/ba-na-hills.webp",label:{"vi-VN":"Bà Nà Hills","en-US":"Ba Na Hills","ko-KR":"바나힐","zh-CN":"巴拿山","zh-TW":"巴拿山"}},
  {image:"/ui/18.3.3/landmarks/my-khe-beach.webp",label:{"vi-VN":"Biển Mỹ Khê","en-US":"My Khe Beach","ko-KR":"미케 해변","zh-CN":"美溪海滩","zh-TW":"美溪海灘"}},
  {image:"/ui/18.3.3/landmarks/marble-mountains.webp",label:{"vi-VN":"Ngũ Hành Sơn","en-US":"Marble Mountains","ko-KR":"오행산","zh-CN":"五行山","zh-TW":"五行山"}},
  {image:"/ui/18.3.3/landmarks/linh-ung.webp",label:{"vi-VN":"Chùa Linh Ứng","en-US":"Linh Ung Pagoda","ko-KR":"린응사","zh-CN":"灵应寺","zh-TW":"靈應寺"}},
  {image:"/ui/18.3.3/landmarks/han-river.webp",label:{"vi-VN":"Sông Hàn","en-US":"Han River","ko-KR":"한강","zh-CN":"韩江","zh-TW":"韓江"}},
] as const;
const copy = {
  "zh-CN": { welcome:"欢迎来到岘港",subtitle:"赵喜陪伴您的每一天",search:"搜索服务、美食、房源…",recommend:"更多发现",more:"更多",city:"岘港",module:"生活服务",emergency:"紧急求助",popular:"热门",newPartner:"新入驻",available:"探索服务",becauseFavorite:"因为您已收藏",becauseViewed:"因为您最近看过",becauseOrdered:"根据您的订单",becausePopular:"热门推荐",becauseNew:"新入驻",becauseExplore:"为您探索",exploreTitle:"探索",exploreHighlight:"无限精彩",seeAll:"查看全部",qSupport:"客服",qCoupons:"优惠",qFavorites:"收藏",qPayments:"支付",qEmergency:"紧急",emergencyHint:"医院、公安、救援、中文翻译",footer:"赵喜岘港生活服务平台" },
  "zh-TW": { welcome:"歡迎來到峴港",subtitle:"趙喜陪伴您的每一天",search:"搜尋服務、美食、房源…",recommend:"更多探索",more:"更多",city:"峴港",module:"生活服務",emergency:"緊急求助",popular:"熱門",newPartner:"新進駐",available:"探索服務",becauseFavorite:"因為您已收藏",becauseViewed:"因為您最近看過",becauseOrdered:"根據您的訂單",becausePopular:"熱門推薦",becauseNew:"新進駐",becauseExplore:"為您探索",exploreTitle:"探索",exploreHighlight:"無限精彩",seeAll:"查看全部",qSupport:"客服",qCoupons:"優惠",qFavorites:"收藏",qPayments:"支付",qEmergency:"緊急",emergencyHint:"醫院、公安、救援、中文翻譯",footer:"趙喜峴港生活服務平台" },
  "vi-VN": { welcome:"Chào mừng đến Đà Nẵng",subtitle:"ZhaoXi đồng hành cùng bạn mỗi ngày",search:"Tìm dịch vụ, món ăn, nhà…",recommend:"Khám phá thêm",more:"Xem thêm",city:"Đà Nẵng",module:"Dịch vụ đời sống",emergency:"Hỗ trợ khẩn cấp",popular:"Phổ biến",newPartner:"Mới tham gia",available:"Khám phá dịch vụ",becauseFavorite:"Vì bạn đã yêu thích",becauseViewed:"Vì bạn vừa xem",becauseOrdered:"Dựa trên đơn của bạn",becausePopular:"Đang phổ biến",becauseNew:"Đối tác mới",becauseExplore:"Khám phá cho bạn",exploreTitle:"Khám phá",exploreHighlight:"không giới hạn",seeAll:"Xem tất cả",qSupport:"Hỗ trợ",qCoupons:"Ưu đãi",qFavorites:"Yêu thích",qPayments:"Thanh toán",qEmergency:"Khẩn cấp",emergencyHint:"Bệnh viện, công an, cứu hộ, phiên dịch",footer:"Nền tảng dịch vụ đời sống ZhaoXi tại Đà Nẵng" },
  "en-US": { welcome:"Welcome to Da Nang",subtitle:"ZhaoXi is with you every day",search:"Search services, food, homes…",recommend:"Explore more",more:"More",city:"Da Nang",module:"Life services",emergency:"Emergency help",popular:"Popular",newPartner:"New partner",available:"Explore service",becauseFavorite:"Because you favorited it",becauseViewed:"Because you viewed it",becauseOrdered:"Based on your orders",becausePopular:"Popular now",becauseNew:"New partner",becauseExplore:"Explore for you",exploreTitle:"Explore",exploreHighlight:"without limits",seeAll:"See all",qSupport:"Support",qCoupons:"Offers",qFavorites:"Favorites",qPayments:"Payments",qEmergency:"Emergency",emergencyHint:"Hospital, police, rescue, interpretation",footer:"ZhaoXi life services in Da Nang" },
  "ko-KR": { welcome:"다낭에 오신 것을 환영해요",subtitle:"ZhaoXi가 매일 함께할게요",search:"서비스, 음식, 집 검색…",recommend:"더 둘러보기",more:"더 보기",city:"다낭",module:"생활 서비스",emergency:"긴급 지원",popular:"인기",newPartner:"신규 입점",available:"서비스 둘러보기",becauseFavorite:"찜한 항목과 비슷해요",becauseViewed:"최근 본 항목과 비슷해요",becauseOrdered:"주문 내역 기반 추천",becausePopular:"지금 인기",becauseNew:"신규 파트너",becauseExplore:"추천 탐색",exploreTitle:"끝없는",exploreHighlight:"탐색",seeAll:"전체 보기",qSupport:"고객센터",qCoupons:"쿠폰",qFavorites:"찜",qPayments:"결제",qEmergency:"긴급",emergencyHint:"병원, 경찰, 구조, 통역",footer:"다낭 생활 서비스 플랫폼 ZhaoXi" },
} as const;

export default function CustomerHome(){
  const {locale}=useZhaoXiAppLocale();const session=useZhaoXiSession();const t=copy[locale];
  const [offset,setOffset]=useState(0);const carouselRef=useRef<HTMLDivElement|null>(null);
  const[bannerEffect,setBannerEffect]=useState(0);

  const { data: uiConfigData } = useClientSWR<CustomerUiConfig|null>("customer_ui_config", async () => {
    const r = await fetch("/api/customer-ui-config", { cache: "no-store" });
    const j = await r.json();
    return j?.ok && j.data ? j.data : null;
  }, { ttlMs: 300000, persist: "local" });
  const uiConfig = uiConfigData;

  const fetchModules = useCallback(async (): Promise<ApiModule[]> => {
    try {
      const r = await fetch(`/api/platform-modules?locale=${encodeURIComponent(apiLocale(locale))}`, { cache: "no-store" });
      const d = await r.json();
      return Array.isArray(d) ? d : Array.isArray(d?.data) ? d.data : [];
    } catch {
      return [];
    }
  }, [locale]);
  const { data: apiModulesData } = useClientSWR<ApiModule[]>(`platform_modules_${locale}`, fetchModules, { ttlMs: 300000, persist: "local" });
  const apiModules = apiModulesData || [];

  // Recommendations are slow to compute upstream: render the last result immediately and refresh in the background.
  const fetchRecommendations = useCallback(async () => {
    const r = await fetch(`/api/customer-recommendations?locale=${encodeURIComponent(apiLocale(locale))}&limit=12&offset=${offset}`, { cache: "no-store" });
    const d = await r.json();
    return { items: (Array.isArray(d?.data) ? d.data : []) as PersonalizedRecommendation[], personalized: Boolean(d?.personalized) };
  }, [locale, offset]);
  const { data: recommendationData } = useClientSWR(`customer_recommendations_${locale}_${offset}`, fetchRecommendations, { ttlMs: 120000, persist: "local", keepPreviousData: true });
  const recommendations = recommendationData?.items || [];
  const personalized = Boolean(recommendationData?.personalized);

  useEffect(()=>{const delay=Math.max(30000,Number(uiConfig?.recommendationCycleSeconds||60)*1000);const timer=window.setInterval(()=>setOffset(current=>(current+3)%12),delay);return()=>window.clearInterval(timer)},[uiConfig?.recommendationCycleSeconds]);
  useEffect(()=>{const timer=window.setInterval(()=>setBannerEffect(v=>(v+1)%landmarkSlides.length),WELCOME_SLIDE_INTERVAL_MS);return()=>window.clearInterval(timer)},[]);
  useEffect(()=>{const delay=Math.max(30000,Number(uiConfig?.recommendationCycleSeconds||60)*1000);const timer=window.setInterval(()=>{const el=carouselRef.current;if(!el)return;const max=el.scrollWidth-el.clientWidth;if(max<8)return;const next=el.scrollLeft+Math.max(160,el.clientWidth*.66);el.scrollTo({left:next>=max-8?0:next,behavior:"smooth"})},delay);return()=>window.clearInterval(timer)},[uiConfig?.recommendationCycleSeconds]);
  const banner=uiConfig?.bannerContent?.[locale]||{title:t.welcome,subtitle:t.subtitle,cityLabel:t.city};
  const activeLandmark=bannerEffect%landmarkSlides.length;
  const nextLandmark=(activeLandmark+1)%landmarkSlides.length;
  const reason=(item:PersonalizedRecommendation)=>item.reasonCode==="favorite"?t.becauseFavorite:item.reasonCode==="recent_view"?t.becauseViewed:item.reasonCode==="ordered"?t.becauseOrdered:item.reasonCode==="popular"?t.becausePopular:item.reasonCode==="new"?t.becauseNew:t.becauseExplore;
  const initials=(session?.displayName||"ZhaoXi").split(/\s+/).filter(Boolean).slice(-2).map(part=>part[0]).join("").toUpperCase()||"ZX";
  // The app's QuickActions row: stroke glyphs tinted with each action's accent.
  const quickActions:{key:string;href:string;icon:CustomerIconName;label:string;accent:string}[]=[
    {key:"support",href:"/support",icon:"support",label:t.qSupport,accent:"#F5A524"},
    {key:"coupons",href:"/coupons",icon:"ticket",label:t.qCoupons,accent:"#EC5B2C"},
    {key:"favorites",href:"/favorites",icon:"heart",label:t.qFavorites,accent:"#E2564A"},
    {key:"payments",href:"/payment",icon:"payment",label:t.qPayments,accent:"#2F72D2"},
    {key:"emergency",href:"/khan-cap",icon:"emergency",label:t.qEmergency,accent:"#D83A3A"},
  ];
  
  const modules=useMemo(()=>{
    const raw = apiModules.length
      ? apiModules.map((item,index)=>{const fallback=serviceModules[index];const code=item.code||fallback?.id||`module-${index}`;return{code,name:(locale==="ko-KR"?localizeServiceModuleName(locale,code,item.name):item.name)||(locale==="vi-VN"?fallback?.vi:fallback?.zh)||code,href:getCustomerServiceHref(code,item.route||`/services/${code}`)}})
      : serviceModules.map(item=>({code:item.id,name:locale==="ko-KR"?localizeServiceModuleName(locale,item.id,item.zh):locale==="vi-VN"?item.vi:item.zh,href:item.customerHref}));
    // Emergency has its own strip below, as in the app.
    return raw.filter(item=>item.code!=="emergency").slice(0, 8);
  },[apiModules,locale]);
  return <CustomerShell className={`${styles.customerShell} ${styles.appHome}`} bare>
    <div className={styles.appHomeBackdrop} aria-hidden="true"/>
    <section className={styles.customerContent}>
      <header className={styles.appHomeHeader}>
        <Link href="/profile" className={styles.appRoundGlass} aria-label={session?.displayName||"ZhaoXi"}><span>{initials}</span></Link>
        <Link className={styles.appSearchRing} href="/search"><span className={styles.appSearchPill}><svg className={styles.appSpark} viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="zx-home-spark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#D9A441"/><stop offset="1" stopColor="#1F6B57"/></linearGradient></defs><path d="M12 2.5c.6 4.6 2.9 6.9 7.5 7.5-4.6.6-6.9 2.9-7.5 7.5-.6-4.6-2.9-6.9-7.5-7.5 4.6-.6 6.9-2.9 7.5-7.5Z" fill="url(#zx-home-spark)"/><path d="M19 15.5c.25 1.9 1.1 2.8 3 3-1.9.25-2.75 1.1-3 3-.25-1.9-1.1-2.75-3-3 1.9-.2 2.75-1.1 3-3Z" fill="#F5B53F"/></svg><span>{t.search}</span></span></Link>
      </header>
      <section className={styles.appHero} aria-roledescription="carousel" aria-label={banner.cityLabel||t.city}>
        <span className={styles.appHeroBack} style={{backgroundImage:`url(${landmarkSlides[nextLandmark].image})`}} aria-hidden="true"/>
        <div className={styles.appHeroCard}>
          <div className={styles.welcomeSlides} aria-hidden="true">{landmarkSlides.map((slide,index)=><span key={slide.image} className={`${styles.welcomeSlide} ${index===activeLandmark?styles.welcomeSlideActive:""}`} style={{backgroundImage:`url(${slide.image})`}}/>)}</div>
          <CustomerLocationBar pill={true}/>
          <div className={styles.appHeroPager}>{landmarkSlides.map((slide,index)=><button key={slide.image} type="button" className={index===activeLandmark?styles.appHeroDotActive:""} onClick={()=>setBannerEffect(index)} aria-label={`${index+1}/${landmarkSlides.length}`} aria-current={index===activeLandmark?"true":undefined}/>)}</div>
          <Link href="/discover" className={styles.appHeroCopy}><small>ZHAOXI · {banner.cityLabel||t.city}</small><h1>{banner.title}</h1><strong>{landmarkSlides[activeLandmark].label[locale]}</strong></Link>
        </div>
      </section>
      <section className={styles.appServiceGrid} aria-label={t.module}>{modules.map(item=><Link href={item.href||"/"} key={item.code} {...modulePrefetchProps(item.href,locale)} className={styles.appServiceItem}><ServiceTile3D code={item.code} size={64}/><b>{item.name}</b></Link>)}</section>
      <Link href="/services" className={styles.appMoreLink}>{t.more} <CustomerIcon name="chevron"/></Link>
      <nav className={styles.appQuickActions} aria-label={t.module}>{quickActions.map(item=><Link key={item.key} href={item.href} className={styles.appQuickItem} style={{"--quick-accent":item.accent} as React.CSSProperties}><span><CustomerIcon name={item.icon}/></span><b>{item.label}</b></Link>)}</nav>
      <PersonalizedHomeFeed/>
      {(!recommendationData||recommendations.length>0)&&<section className={styles.appExplore}>
        <div className={styles.appExploreHead}><h2>{t.exploreTitle} <em>{t.exploreHighlight}</em></h2></div>
        <div className={styles.recommendCarousel} ref={carouselRef}>{recommendationData?recommendations.slice(0,6).map(item=>{const price=formatMarketplacePrice(item.priceFrom,item.currency||"VND",locale);const meta=personalized?reason(item):item.kind==="module_fallback"?t.available:item.isNew?t.newPartner:item.usageCount>0?t.popular:(item.organizationName||t.available);return <Link href={item.href} className={styles.recommendCard} key={`${item.kind}-${item.id}`}><div className={styles.recommendImage} style={item.imageUrl?{backgroundImage:`url(${thumbnailSrc(item.imageUrl,180)})`}:undefined}>{!item.imageUrl&&<ServiceTile3D code={item.moduleCode} size={72}/>}<span className={styles.recommendBadge}><CustomerServiceIcon serviceId={item.moduleCode} size={22}/></span></div><b>{item.title}</b><span>{meta}</span>{price&&<strong>{price}</strong>}</Link>}):[0,1,2].map(index=><span key={index} className={`${styles.recommendCard} ${styles.appSkeletonCard}`} aria-hidden="true"><i className={styles.appSkeleton}/><i className={styles.appSkeleton}/><i className={styles.appSkeleton}/></span>)}</div>
        <Link href="/discover" className={styles.appSeeAll}>{t.seeAll} <CustomerIcon name="chevron"/></Link>
      </section>}
      <Link className={styles.emergencyStrip} href="/khan-cap"><span><CustomerServiceIcon serviceId="emergency" size={34}/></span><div><b>{t.emergency}</b><small>{t.emergencyHint}</small></div><CustomerIcon name="chevron"/></Link>
      <footer className={styles.customerFooter}>{t.footer}</footer>
    </section>
  </CustomerShell>
}
