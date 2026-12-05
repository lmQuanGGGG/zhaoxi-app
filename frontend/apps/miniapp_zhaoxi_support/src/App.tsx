import type { MiniAppProps } from "@zhaoxi/miniapp-sdk";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { supportApi } from "./api";
import { ChatScreen } from "./ChatScreen";
import { copyFor, type Topic } from "./copy";
import { HomeScreen } from "./HomeScreen";
import { NewChatScreen } from "./NewChatScreen";
import { Art3D, Card, Glass, PrimaryButton } from "./ui";

export type Route =
  | { name: "home" }
  | { name: "new"; topic?: Topic; requestId?: string; subject?: string }
  | { name: "chat"; id: string };

const TOPICS: readonly Topic[] = ["emergency", "order", "payment", "delivery", "account", "app", "other"];

/**
 * Opening params (deep link, push, host screens):
 * `thread=<uuid>` opens that chat; `topic`, `order` (request id) and `subject` prefill a new chat.
 */
function initialRoute(launch: Record<string, string>): Route {
  const thread = (launch.thread || "").replace(/^support:/, "");
  if (thread) return { name: "chat", id: thread };
  const topic = TOPICS.includes(launch.topic as Topic) ? (launch.topic as Topic) : undefined;
  if (topic || launch.order || launch.subject) return { name: "new", topic, requestId: launch.order || undefined, subject: launch.subject || undefined };
  return { name: "home" };
}

/** "Hỗ trợ ZhaoXi": chat with the ZhaoXi team; the host renders the glass "••• ×" capsule top right. */
export default function SupportMiniApp({ context, bridge }: MiniAppProps) {
  const t = copyFor(context.locale);
  const { colors } = context.theme;
  const api = useMemo(() => supportApi(bridge), [bridge]);
  const [route, setRoute] = useState<Route>(() => initialRoute(context.launch));
  const [stack, setStack] = useState<Route[]>([]);
  const [pulse, setPulse] = useState(0);
  const signedIn = Boolean(context.user && !context.user.isGuest);

  const go = (next: Route) => {
    setStack((s) => [...s, route]);
    setRoute(next);
  };
  const back = () => {
    const previous = stack[stack.length - 1];
    if (!previous) return bridge.close();
    setStack((s) => s.slice(0, -1));
    setRoute(previous.name === "new" ? { name: "home" } : previous);
  };

  // A push tapped while the mini app is open (the host leaves it to us) opens its chat; any push refreshes.
  useEffect(() => {
    let cleanup = () => {};
    let cancelled = false;
    import("expo-notifications").then((Notifications) => {
      if (cancelled) return;
      const tap = Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data as Record<string, unknown> | undefined;
        if (data?.miniappId === context.app.id && typeof data.thread === "string") {
          setStack([{ name: "home" }]);
          setRoute({ name: "chat", id: data.thread });
        }
      });
      const received = Notifications.addNotificationReceivedListener(() => setPulse((n) => n + 1));
      cleanup = () => {
        tap.remove();
        received.remove();
      };
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      cleanup();
    };
  }, [context.app.id]);

  const title = route.name === "new" ? t.newChat : route.name === "chat" ? t.title : t.title;
  const top = context.capsule.top;
  const barHeight = Math.max(44, context.capsule.height);
  const header = (
    <Glass style={[styles.header, { paddingTop: top, height: top + barHeight + 8, paddingRight: context.capsule.width + context.capsule.right + 8 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.back} onPress={back} hitSlop={10} style={styles.backButton}>
        <Ionicons name={route.name === "home" ? "close" : "chevron-back"} size={24} color={colors.ink} />
      </Pressable>
      <Text style={[styles.headerTitle, { color: colors.ink }]} numberOfLines={1}>{title}</Text>
    </Glass>
  );
  const headerHeight = top + barHeight + 8;

  let body;
  if (!signedIn) {
    body = (
      <View style={[styles.center, { paddingTop: headerHeight + 24 }]}>
        <Card style={{ alignItems: "center", gap: 12, padding: 24 }}>
          <Art3D kind="chat" size={72} />
          <Text style={[styles.signInTitle, { color: colors.ink }]}>{t.signIn}</Text>
          <Text style={[styles.signInHint, { color: colors.textSecondary }]}>{t.signInHint}</Text>
          <PrimaryButton label={t.signInButton} color={colors.brand} onPress={bridge.requestLogin} />
        </Card>
      </View>
    );
  } else if (route.name === "chat") {
    body = <ChatScreen key={route.id} id={route.id} api={api} bridge={bridge} context={context} t={t} topInset={headerHeight} pulse={pulse} />;
  } else if (route.name === "new") {
    body = <NewChatScreen api={api} bridge={bridge} context={context} t={t} topInset={headerHeight} prefill={route} onCreated={(id) => { setStack([{ name: "home" }]); setRoute({ name: "chat", id }); }} />;
  } else {
    body = <HomeScreen api={api} bridge={bridge} context={context} t={t} topInset={headerHeight} pulse={pulse} onOpen={(id) => go({ name: "chat", id })} onNew={() => go({ name: "new" })} />;
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.bgSoft }]}>
      {body}
      {header}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { position: "absolute", left: 0, right: 0, top: 0, flexDirection: "row", alignItems: "center", paddingLeft: 8, gap: 4 },
  backButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: "800" },
  center: { flex: 1, padding: 20 },
  signInTitle: { fontSize: 18, fontWeight: "800", textAlign: "center" },
  signInHint: { fontSize: 14, textAlign: "center", lineHeight: 20 },
});
