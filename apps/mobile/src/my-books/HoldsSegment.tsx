import { useState } from "react";
import { useRouter } from "expo-router";
import { ActivityIndicator, Text, View } from "react-native";
import { isActiveHold } from "@libras/shared";
import type { Hold } from "@libras/shared";
import { useAddToCalendar } from "../calendar/addToCalendar";
import { useCirculation, useCirculationStore } from "../circulation/CirculationContext";
import { Button } from "../components/Button";
import { OfflineStrip } from "../components/OfflineStrip";
import { ClockIcon } from "../components/OutlineIcons";
import { HoldRow } from "../holds/HoldRow";
import { useTabBarSpace } from "../navigation/FloatingTabBar";
import { useOpenBook } from "../navigation/useOpenBook";
import { StandingNotice } from "../standing/StandingNotice";
import { colors, radii } from "../theme/tokens";
import { EmptyState } from "./EmptyState";
import { panelStyles as styles } from "./panelStyles";
import { Reveal } from "../components/Reveal";

/**
 * The Holds segment of My Books (the Tier 2 My Holds screen): the Member's
 * Holds in two groups, Active (waiting, ready for pickup) and Past (borrowed,
 * expired, cancelled). A ready Hold shows the end of its Pickup Window and the
 * way to the Digital ID and Add to calendar; a waiting or ready Hold can be cancelled.
 */
export function HoldsSegment() {
  const router = useRouter();
  const { holds: state, goodStanding } = useCirculation(["holds", "clearance"]);
  const store = useCirculationStore();
  const reload = () => store.refresh("holds");

  const cancel = async (hold: Hold) => {
    await store.cancelHold(hold.id);
  };
  const showDigitalId = () => router.navigate("/digital-id");
  const openBook = useOpenBook();
  const calendar = useAddToCalendar(useTabBarSpace());

  const active = state.status === "loaded" ? state.holds.filter((hold) => isActiveHold(hold.status)) : [];
  const past = state.status === "loaded" ? state.holds.filter((hold) => !isActiveHold(hold.status)) : [];

  // Already loaded when the segment is chosen: the list is there at once; it fades in only after its spinner.
  const [loadedOnArrival] = useState(state.status !== "loading");
  return (
    <View style={styles.segment} testID="holds-segment">
      <OfflineStrip state={state} testID="holds-offline" />
      {state.status === "loading" ? <ActivityIndicator color={colors.primary} style={styles.spinner} testID="holds-loading" /> : null}
      {state.status === "loading" ? null : (
        // Fades in where the spinner was, or as the segment is chosen (Motion: reveal).
        <Reveal style={styles.segment} instant={loadedOnArrival}>
          {state.status === "error" ? (
            <View style={[styles.panel, styles.failed]} testID="holds-error">
              <Text style={[styles.panelTitle, styles.failedTitle]} accessibilityRole="alert">
                Your Holds did not load
              </Text>
              <Text style={styles.panelBody}>{state.message}</Text>
              <Button label="Try again" radius={radii.formButton} onPress={() => void reload()} testID="holds-retry" />
            </View>
          ) : null}

          {state.status === "loaded" && state.holds.length === 0 ? (
            goodStanding !== undefined && !goodStanding.inGoodStanding ? (
              <EmptyState
                icon={<ClockIcon color={colors.textMuted} size={28} />}
                title="No holds yet"
                footer={<StandingNotice title="You can’t place a hold right now" reasons={goodStanding.reasons} from="tab" testID="holds-standing" />}
                testID="holds-empty"
              />
            ) : (
              <EmptyState
                icon={<ClockIcon color={colors.textMuted} size={28} />}
                title="No holds yet"
                line="When a book has no available copy, open it and place a hold to join the queue."
                hint="Tip: Once a Copy is returned, your Hold becomes ready and you get a Pickup Window to collect it at the desk."
                testID="holds-empty"
              />
            )
          ) : null}

          {active.length > 0 ? (
            <View testID="holds-active">
              <Text style={styles.section}>Active</Text>
              {active.map((hold) => (
                <HoldRow key={hold.id} hold={hold} onCancel={cancel} onShowDigitalId={showDigitalId} onOpenBook={openBook} onAddToCalendar={calendar.hold} />
              ))}
            </View>
          ) : null}

          {past.length > 0 ? (
            <View testID="holds-past">
              <Text style={styles.section}>Past</Text>
              {past.map((hold) => (
                <HoldRow key={hold.id} hold={hold} onCancel={cancel} onShowDigitalId={showDigitalId} onOpenBook={openBook} onAddToCalendar={calendar.hold} />
              ))}
            </View>
          ) : null}
        </Reveal>
      )}
    </View>
  );
}
