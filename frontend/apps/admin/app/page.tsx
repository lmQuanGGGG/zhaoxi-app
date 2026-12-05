"use client";
import { Activity, useEffect, useState, type ReactNode } from "react";
import { useZhaoXiLocale } from "@zhaoxi/i18n";
import { logoutZhaoXiSession, useZhaoXiSession } from "@zhaoxi/auth";
import { Art3D, ServiceArt3D, type Art3DKind, type ServiceArtCode } from "@zhaoxi/ui";
import AdminOverview from "./_components/AdminOverview";
import ServiceModulePanel from "./_components/ServiceModulePanel";
import { adminCopy, type AdminCopy } from "./_lib/admin-copy";
import dynamic from "next/dynamic";
import styles from "./adminGlass.module.css";
import { adminTabEnabled } from "./_lib/feature-switches";

// Panels render only after their tab is opened; load each one on demand to keep the admin shell small.
const PanelLoading = () => <div className={styles.module} aria-busy="true" />;
const OperationsBoard = dynamic(() => import("./OperationsBoard"), { loading: PanelLoading });
const AnalyticsDashboard = dynamic(() => import("./AnalyticsDashboard"), { loading: PanelLoading });
const CustomerExperiencePanel = dynamic(() => import("./CustomerExperiencePanel"), { loading: PanelLoading });
const CustomerSupportPanel = dynamic(() => import("./CustomerSupportPanel"), { loading: PanelLoading });
const DeliveryPricingPanel = dynamic(() => import("./DeliveryPricingPanel"), { loading: PanelLoading });
const RestaurantOversightPanel = dynamic(() => import("./RestaurantOversightPanel"), { loading: PanelLoading });
const SettlementPanel = dynamic(() => import("./SettlementPanel"), { loading: PanelLoading });
const HousingOversightPanel = dynamic(() => import("./HousingOversightPanel"), { loading: PanelLoading });
const TravelOversightPanel = dynamic(() => import("./TravelOversightPanel"), { loading: PanelLoading });
const CustomerRelationshipHub = dynamic(() => import("./CustomerRelationshipHub"), { loading: PanelLoading });
const OperationsCommandCenter = dynamic(() => import("./OperationsCommandCenter"), { loading: PanelLoading });
const OperationsRoutingPanel = dynamic(() => import("./OperationsRoutingPanel"), { loading: PanelLoading });
const OperationsWorkflowCenter = dynamic(() => import("./OperationsWorkflowCenter"), { loading: PanelLoading });
const PartnerPaymentGatewayOversight = dynamic(() => import("./PartnerPaymentGatewayOversight"), { loading: PanelLoading });
const PaymentProviderHealthPanel = dynamic(() => import("./PaymentProviderHealthPanel"), { loading: PanelLoading });
const PaymentProviderRuntimePanel = dynamic(() => import("./PaymentProviderRuntimePanel"), { loading: PanelLoading });
const PaymentReconciliationPanel = dynamic(() => import("./PaymentReconciliationPanel"), { loading: PanelLoading });
const PaymentExceptionPanel = dynamic(() => import("./PaymentExceptionPanel"), { loading: PanelLoading });
const PaymentSupportEscalationPanel = dynamic(() => import("./PaymentSupportEscalationPanel"), { loading: PanelLoading });
const PaymentSupportAnalyticsPanel = dynamic(() => import("./PaymentSupportAnalyticsPanel"), { loading: PanelLoading });
const PartnerQualityRiskPanel = dynamic(() => import("./PartnerQualityRiskPanel"), { loading: PanelLoading });
const PartnerComplianceCasePanel = dynamic(() => import("./PartnerComplianceCasePanel"), { loading: PanelLoading });
const PartnerTrustCenter = dynamic(() => import("./PartnerTrustCenter"), { loading: PanelLoading });
const PartnerTrustGovernancePanel = dynamic(() => import("./PartnerTrustGovernancePanel"), { loading: PanelLoading });
const MiniAppRegistryPanel = dynamic(() => import("./MiniAppRegistryPanel"), { loading: PanelLoading });

type Tab =
  | "overview" | "services" | "payments" | "paymentGateways" | "paymentSupport" | "trust"
  | "carRental" | "visa" | "translation" | "otherServices" | "module"
  | "command" | "routing" | "workflow" | "analytics" | "operations" | "customer" | "customers" | "support"
  | "restaurants" | "housing" | "travel" | "settlements" | "delivery" | "miniapps";

type Icon = { art: Art3DKind } | { service: ServiceArtCode };
type NavItem = [Tab, Icon, string];

/** Tabs kept in the address bar (?view=...), so a reload or a shared link opens the same screen. */
const URL_TABS: readonly Tab[] = ["services", "payments", "paymentGateways", "paymentSupport", "trust", "command", "routing", "workflow", "analytics", "operations", "customer", "customers", "support", "restaurants", "housing", "travel", "settlements", "delivery", "miniapps", "carRental", "visa", "translation", "otherServices"];
/** Service modules that have a tab; any other module opens the generic module view. */
const MODULE_TAB: Record<string, Tab> = { food: "restaurants", housing: "housing", travel: "travel", "car-rental": "carRental", visa: "visa", translation: "translation" };

const LEGACY_TABS: Record<string, Tab> = { relationships: "customers", customerOps: "customers" };

function initialTab(): Tab {
  if (typeof window === "undefined") return "overview";
  const raw = new URLSearchParams(window.location.search).get("view");
  // "Quan hệ khách hàng" and "Chăm sóc khách" became the one "Khách hàng" screen; old links still open it.
  const view = (raw && LEGACY_TABS[raw]) || (raw as Tab | null);
  return view && URL_TABS.includes(view) && adminTabEnabled(view) ? view : "overview";
}

function NavIcon({ icon, size = 22 }: { icon: Icon; size?: number }) {
  return "art" in icon ? <Art3D kind={icon.art} size={size} /> : <ServiceArt3D code={icon.service} size={size} />;
}

function navGroups(t: AdminCopy): [string, NavItem[]][] {
  return allNavGroups(t)
    .map(([title, items]): [string, NavItem[]] => [title, items.filter(([tab]) => adminTabEnabled(tab))])
    .filter(([, items]) => items.length > 0);
}

function allNavGroups(t: AdminCopy): [string, NavItem[]][] {
  return [
    ["", [["overview", { art: "sparkle" }, t.overview]]],
    [t.groupOps, [
      ["command", { art: "attention" }, t.command],
      ["routing", { art: "compass" }, t.routing],
      ["workflow", { art: "clipboard" }, t.workflow],
      ["operations", { art: "orders" }, t.operations],
      ["customers", { art: "people" }, t.customers],
      ["support", { art: "help" }, t.support],
      ["trust", { art: "security" }, t.trust],
      ["analytics", { art: "medal" }, t.analytics],
    ]],
    [t.groupServices, [
      ["services", { service: "market" }, t.services],
      ["restaurants", { service: "food" }, t.restaurants],
      ["housing", { service: "housing" }, t.housing],
      ["travel", { service: "travel" }, t.travel],
    ]],
    [t.groupFinance, [
      ["payments", { service: "payment" }, t.payments],
      ["settlements", { art: "wallet" }, t.settlements],
      ["delivery", { art: "delivery" }, t.delivery],
    ]],
    [t.groupPlatform, [
      ["customer", { art: "push" }, t.customer],
      ["miniapps", { art: "gift" }, t.miniapps],
    ]],
  ];
}

export default function AdminHome() {
  const { locale } = useZhaoXiLocale();
  const t = adminCopy(locale);
  const session = useZhaoXiSession();
  // The shell renders in the browser only (PlatformGate waits for the session), so the
  // first tab can come straight from the address bar.
  const [tab, setTab] = useState<Tab>(initialTab);
  const [moduleCode, setModuleCode] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [visited, setVisited] = useState<Set<Tab>>(() => new Set<Tab>(["overview", initialTab()]));
  const groups = navGroups(t);

  useEffect(() => {
    const open = () => setMenuOpen(true);
    window.addEventListener("zhaoxi:mobile-menu", open);
    const mark = () => {
      const w = window.innerWidth;
      document.documentElement.dataset.zxDevice = w < 768 ? "phone" : w < 1200 ? "tablet" : "desktop";
    };
    mark();
    window.addEventListener("resize", mark);
    return () => {
      window.removeEventListener("zhaoxi:mobile-menu", open);
      window.removeEventListener("resize", mark);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const show = (id: Tab) => {
    setTab(id);
    setVisited((prev) => new Set(prev).add(id));
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };
  /** Each screen change is a history entry, so the browser's Back button returns to the previous screen. */
  const choose = (id: Tab) => {
    if (id !== tab) {
      const url = id === "overview" ? "/" : URL_TABS.includes(id) ? `/?view=${id}` : window.location.pathname + window.location.search;
      window.history.pushState({ zxTab: id }, "", url);
    }
    show(id);
  };
  useEffect(() => {
    window.history.replaceState({ zxTab: initialTab() }, "");
    const onPop = (e: PopStateEvent) => show((e.state as { zxTab?: Tab } | null)?.zxTab ?? initialTab());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // show only calls state setters, which never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const openModule = (code: string) => {
    const known = MODULE_TAB[code];
    if (known) return choose(known);
    setModuleCode(code);
    choose("module");
  };
  const label = (id: Tab) => groups.flatMap(([, items]) => items).find(([key]) => key === id)?.[2] || (t as unknown as Record<string, string>)[id] || t.title;

  /** Mounted on first visit, then kept (hidden) so switching back is instant and keeps state. */
  const pane = (id: Tab, children: ReactNode) =>
    visited.has(id) ? (
      <Activity key={id} mode={tab === id ? "visible" : "hidden"}>
        <div className={styles.module}>{children}</div>
      </Activity>
    ) : null;

  const nav = (
    <nav aria-label={t.title}>
      {groups.map(([group, items]) => (
        <section key={group || "home"}>
          {group && <small>{group}</small>}
          {items.map(([id, icon, text]) => (
            <button key={id} type="button" className={tab === id ? styles.active : ""} aria-current={tab === id ? "page" : undefined} onClick={() => choose(id)}>
              <i><NavIcon icon={icon} /></i>
              <span>{text}</span>
            </button>
          ))}
        </section>
      ))}
    </nav>
  );
  const identity = (
    <div className={styles.adminId}>
      <i>{(session?.displayName || "喜").trim().slice(0, 1).toUpperCase()}</i>
      <span>
        <b>{session?.displayName || t.roleAdmin}</b>
        <small>{session?.phone || t.roleAdmin}</small>
      </span>
    </div>
  );
  const logout = () => void logoutZhaoXiSession().finally(() => { window.location.href = "/"; });

  return (
    <main className={styles.shell}>
      <aside className={styles.sidebar}>
        {nav}
        {identity}
      </aside>
      <section className={styles.workspace}>
        <header className={styles.localHead}>
          <button type="button" className={styles.menuButton} onClick={() => setMenuOpen(true)} aria-label={t.menu} aria-expanded={menuOpen}>
            <span aria-hidden="true" />
          </button>
          {tab !== "overview" && (
            <button type="button" className={styles.backButton} onClick={() => choose("overview")} aria-label={t.back} title={t.back}>
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          )}
          <b>{tab === "overview" ? t.title : tab === "module" ? t.services : label(tab)}</b>
        </header>
        <Activity mode={tab === "overview" ? "visible" : "hidden"}>
          <div className={styles.module}>
            <AdminOverview onOpenModule={openModule} onOpenServices={() => choose("services")} />
          </div>
        </Activity>
        {pane("services", <Hub t={t} title={t.services} sub={t.hubServicesSub} choose={choose} items={[
          ["restaurants", { service: "food" }, t.restaurants, t.hubRestaurants],
          ["housing", { service: "housing" }, t.housing, t.hubHousing],
          ["travel", { service: "travel" }, t.travel, t.hubTravel],
          ["carRental", { service: "car-rental" }, t.carRental, t.hubModule],
          ["visa", { service: "visa" }, t.visa, t.hubModule],
          ["translation", { service: "translation" }, t.translation, t.hubModule],
          ["otherServices", { service: "market" }, t.otherServices, t.otherModulesHint],
        ]} />)}
        {pane("payments", <Hub t={t} title={t.payments} sub={t.hubPaymentsSub} choose={choose} items={[
          ["settlements", { art: "wallet" }, t.settlements, t.hubSettlements],
          ["paymentGateways", { service: "payment" }, t.paymentGateways, t.hubGateways],
          ["paymentSupport", { art: "help" }, t.paymentSupport, t.hubPaymentSupport],
          ["delivery", { art: "delivery" }, t.delivery, t.hubDelivery],
        ]} />)}
        {pane("paymentGateways", <><PartnerPaymentGatewayOversight /><PaymentProviderHealthPanel /><PaymentProviderRuntimePanel /></>)}
        {pane("paymentSupport", <><PaymentReconciliationPanel /><PaymentExceptionPanel /><PaymentSupportEscalationPanel /><PaymentSupportAnalyticsPanel /></>)}
        {pane("trust", <><PartnerQualityRiskPanel /><PartnerComplianceCasePanel /><PartnerTrustCenter /><PartnerTrustGovernancePanel /></>)}
        {pane("carRental", <ServiceModulePanel code="car-rental" title={t.carRental} />)}
        {pane("visa", <ServiceModulePanel code="visa" title={t.visa} />)}
        {pane("translation", <ServiceModulePanel code="translation" title={t.translation} />)}
        {pane("otherServices", <ServiceModulePanel code={null} title={t.otherServices} onOpenModule={openModule} />)}
        {tab === "module" && moduleCode && (
          <div className={styles.module}><ServiceModulePanel key={moduleCode} code={moduleCode} title={t.services} /></div>
        )}
        {adminTabEnabled("workflow") && pane("workflow", <OperationsWorkflowCenter />)}
        {adminTabEnabled("routing") && pane("routing", <OperationsRoutingPanel />)}
        {adminTabEnabled("command") && pane("command", <OperationsCommandCenter />)}
        {pane("analytics", <AnalyticsDashboard />)}
        {pane("operations", <OperationsBoard />)}
        {pane("restaurants", <RestaurantOversightPanel />)}
        {pane("housing", <HousingOversightPanel />)}
        {pane("travel", <TravelOversightPanel />)}
        {pane("settlements", <SettlementPanel />)}
        {pane("customer", <CustomerExperiencePanel />)}
        {pane("customers", <CustomerRelationshipHub />)}
        {pane("support", <CustomerSupportPanel />)}
        {pane("miniapps", <MiniAppRegistryPanel />)}
        {pane("delivery", <DeliveryPricingPanel />)}
      </section>
      {menuOpen && (
        <div className={styles.drawerBackdrop} onClick={() => setMenuOpen(false)}>
          <aside className={styles.drawer} role="dialog" aria-modal="true" aria-label={t.title} onClick={(e) => e.stopPropagation()}>
            <header>
              <b>{t.title}</b>
              <button type="button" onClick={() => setMenuOpen(false)} aria-label={t.close}>×</button>
            </header>
            {identity}
            {nav}
            <button type="button" className={styles.drawerLogout} onClick={logout}>{t.logout}</button>
          </aside>
        </div>
      )}
    </main>
  );
}

function Hub({ title, sub, items, choose }: { t: AdminCopy; title: string; sub: string; items: [Tab, Icon, string, string][]; choose: (id: Tab) => void }) {
  return (
    <div className={styles.hub}>
      <header className="zx-admin-card">
        <h1>{title}</h1>
        <p>{sub}</p>
      </header>
      <div className={styles.hubGrid}>
        {items.map(([id, icon, name, note]) => (
          <button key={id} type="button" className="zx-admin-card" onClick={() => choose(id)}>
            <NavIcon icon={icon} size={44} />
            <span><b>{name}</b><small>{note}</small></span>
            <em aria-hidden="true">›</em>
          </button>
        ))}
      </div>
    </div>
  );
}
