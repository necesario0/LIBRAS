import { useRouter } from "expo-router";
import { useCallback, useEffect } from "react";
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NOTIFICATION_MESSAGES } from "@libras/shared";
import type { MemberNotification } from "@libras/shared";
import { BellIcon } from "../../src/components/OutlineIcons";
import { Reveal } from "../../src/components/Reveal";
import { TextLink } from "../../src/components/TextLink";
import { useToast } from "../../src/components/ToastProvider";
import { useRefreshControl } from "../../src/hooks/useRefreshControl";
import { useScreenTop } from "../../src/hooks/useScreenTop";
import { PushedHeader } from "../../src/navigation/PushedHeader";
import { openNotificationDestination } from "../../src/notifications/destination";
import { NotificationRow } from "../../src/notifications/NotificationRow";
import { useNotificationsInbox, useNotificationsStore } from "../../src/notifications/UnreadNotifications";
import { colors, fontFamily, fontSize, lineHeightFor, spacing } from "../../src/theme/tokens";

const RING = 64;

/**
 * The Notifications screen, pushed from the bell on Home. State, pagination,
 * race guarding, and unread-badge synchronization live in `NotificationsStore`.
 */
export default function NotificationsScreen() {
  const router = useRouter();
  const screenTop = useScreenTop();
  const insets = useSafeAreaInsets();
  const { showToast } = useToast();
  const store = useNotificationsStore();
  const { inbox: state, markingAll, anyUnread } = useNotificationsInbox();

  useEffect(() => {
    void store.loadInbox();
  }, [store]);

  const refresh = useCallback(async () => {
    const result = await store.refreshInbox();
    if (!result.ok) {
      showToast({
        message: result.message,
        bottom: insets.bottom + spacing.xxl,
        testID: "notifications-toast",
      });
    }
  }, [store, showToast, insets.bottom]);
  const refreshControl = useRefreshControl([refresh]);

  const open = async (notification: MemberNotification) => {
    const destination = await store.openNotification(notification);
    if (destination !== undefined) {
      openNotificationDestination(router, destination, { fromPushed: true });
    }
  };

  const markAll = async () => {
    const result = await store.markAllRead();
    if (!result.ok) {
      showToast({ message: result.message, bottom: insets.bottom + spacing.xxl, testID: "notifications-toast" });
    }
  };

  const now = new Date();

  return (
    <View style={[styles.screen, { paddingTop: screenTop }]}>
      <PushedHeader
        title="Notifications"
        testID="notifications-back"
        action={
          state.status === "loaded" && state.notifications.length > 0 ? (
            <TextLink
              accessibilityRole="button"
              accessibilityState={{ disabled: !anyUnread || markingAll }}
              disabled={!anyUnread || markingAll}
              label="Mark all as read"
              onPress={() => void markAll()}
              textStyle={[styles.markAll, !anyUnread && styles.markAllOff]}
              testID="notifications-mark-all"
            />
          ) : null
        }
      />

      {state.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="notifications-loading" /> : null}

      {state.status === "error" ? (
        <View style={styles.failed} testID="notifications-error">
          <Text style={styles.failedText}>{state.message}</Text>
          <TextLink accessibilityRole="button" label="Try again" onPress={() => void store.loadInbox()} textStyle={styles.retry} testID="notifications-retry" />
        </View>
      ) : null}

      {state.status === "loaded" ? (
        // Fades in where the spinner was (Motion: reveal).
        <Reveal style={styles.list}>
          <FlatList
            style={styles.fill}
            contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }}
            data={state.notifications}
            keyExtractor={(entry) => entry.id}
            renderItem={({ item }) => <NotificationRow notification={item} now={now} onOpen={(entry) => void open(entry)} />}
            onEndReached={() => void store.loadMore()}
            onEndReachedThreshold={0.5}
            ListFooterComponent={state.loadingMore ? <ActivityIndicator color={colors.primary} style={styles.more} /> : undefined}
            ListEmptyComponent={
              <View style={styles.empty} testID="notifications-empty">
                <View style={styles.ring}>
                  <BellIcon color={colors.textMuted} size={28} />
                </View>
                <Text style={styles.emptyLine}>{NOTIFICATION_MESSAGES.empty}</Text>
              </View>
            }
            showsVerticalScrollIndicator={false}
            refreshControl={refreshControl}
            testID="notifications-list"
          />
        </Reveal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  markAll: { fontFamily: fontFamily.medium, fontSize: fontSize.action, lineHeight: lineHeightFor(fontSize.action), color: colors.primary },
  markAllOff: { color: colors.textMuted },
  spinner: { marginTop: spacing.xxl },
  list: { flex: 1, marginTop: spacing.md },
  fill: { flex: 1 },
  more: { marginVertical: spacing.lg },
  failed: { alignItems: "center", gap: spacing.sm, marginTop: spacing.xxl, paddingHorizontal: spacing.home },
  failedText: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textMuted, textAlign: "center" },
  retry: { fontFamily: fontFamily.semiBold, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.primary },
  empty: { alignItems: "center", gap: spacing.md, paddingTop: 72, paddingHorizontal: spacing.xl },
  ring: { width: RING, height: RING, borderRadius: RING / 2, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  emptyLine: {
    maxWidth: 260,
    fontFamily: fontFamily.regular,
    fontSize: fontSize.small,
    lineHeight: lineHeightFor(fontSize.small),
    color: colors.textMuted,
    textAlign: "center",
  },
});
