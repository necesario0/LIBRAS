import type { BottomTabBarProps } from "expo-router/js-tabs";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Animated, Keyboard, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { useOnboardingTourTarget } from "../onboarding/OnboardingTourContext";
import { animate, tabBarMotion, tabFocusMotion } from "../theme/motion";
import { colors, contentMaxWidth, fontFamily, fontSize, radii, spacing, tabBar, tabBarShadow } from "../theme/tokens";
import { useTabBarHidden } from "./TabBarVisibility";
import { DimPressable } from "../components/DimPressable";

/** How far the bar floats above the bottom edge: the preview's 18 pt, or clear of Android's navigation bar. */
function useBarBottom(): number {
  const { bottom } = useSafeAreaInsets();
  return Math.max(tabBar.bottom, bottom + spacing.sm);
}

/** The room a tab screen leaves under its content so the floating bar never covers the end of it. */
export function useTabBarSpace(): number {
  return useBarBottom() + tabBar.height + spacing.lg;
}

function useKeyboardShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setShown(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

/**
 * A tab's icon: when the tab becomes active it settles from 0.92 to full size
 * in 140 ms, without bounce (not with reduced motion).
 */
function TabIcon({ focused, children }: { focused: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const wasFocused = useRef(focused);

  // Before the frame is drawn, so the icon never shows at full size first.
  useLayoutEffect(() => {
    const became = focused && !wasFocused.current;
    wasFocused.current = focused;
    const settle = tabFocusMotion(reduced);
    if (!became || settle.fromScale === 1) return;
    scale.setValue(settle.fromScale);
    animate(scale, 1, settle.move).start();
  }, [focused, reduced, scale]);

  return <Animated.View style={[styles.iconWrap, { transform: [{ scale }] }]}>{children}</Animated.View>;
}

/**
 * The floating tab bar of the signed-in screens (Figma style, laid out as the
 * approved Tier 3 preview): a white pill over the bottom of the screen with
 * one icon and label per tab, the active one in blue. Each tab's `title`,
 * `tabBarIcon`, `tabBarButtonTestID` and `tabBarItemStyle` come from the tabs layout; a
 * `tabBarBadge` shows as a red dot, never a number. It steps aside while the
 * keyboard is up and while a tab screen asks (`useHideTabBar`).
 *
 * Stepping aside, the bar and its backdrop fade out as the bar drops 24 in
 * 180 ms, speeding away; coming back takes 220 ms, slowing into place. With
 * reduced motion both only fade, in 150 ms. Once gone the bar is unmounted,
 * as before; while it fades out it takes no touches and TalkBack skips it.
 */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  // As wide as the screens' column (`contentMaxWidth`), centred, on a window wider than a phone.
  const { width } = useWindowDimensions();
  const side = tabBar.side + Math.max(0, (width - contentMaxWidth) / 2);
  const bottom = useBarBottom();
  const keyboardShown = useKeyboardShown();
  const hidden = useTabBarHidden();
  const myBooksTargetRef = useOnboardingTourTarget("tab-my-books");
  const digitalIdTargetRef = useOnboardingTourTarget("tab-digital-id");
  const isHidden = hidden || keyboardShown;
  const reduced = useReducedMotion();
  const motion = tabBarMotion(reduced);
  // 0 is gone (dropped, clear), 1 is in place.
  const shown = useRef(new Animated.Value(isHidden ? 0 : 1)).current;
  // The bar stays mounted after it is hidden, until it has faded out.
  const [mounted, setMounted] = useState(!isHidden);
  if (!isHidden && !mounted) setMounted(true);

  useEffect(() => {
    const { show, hide } = tabBarMotion(reduced);
    if (!isHidden) {
      animate(shown, 1, show).start();
      return;
    }
    animate(shown, 0, hide).start(({ finished }) => {
      if (finished) setMounted(false);
    });
  }, [isHidden, reduced, shown]);

  if (!mounted) return null;

  const translateY = shown.interpolate({ inputRange: [0, 1], outputRange: [motion.travel, 0] });

  return (
    <>
      <Animated.View pointerEvents="none" style={[styles.backdrop, { opacity: shown }]}>
        <View style={styles.backdropFade} />
        <View style={[styles.backdropSolid, { height: bottom + Math.round(tabBar.height * 0.55) }]} />
      </Animated.View>
      <Animated.View
        style={[styles.bar, { bottom, left: side, right: side, opacity: shown, transform: [{ translateY }] }]}
        pointerEvents={isHidden ? "none" : "auto"}
        importantForAccessibility={isHidden ? "no-hide-descendants" : "auto"}
        accessibilityRole="tablist"
        testID="tab-bar"
      >
        {state.routes.map((route, index) => {
          const descriptor = descriptors[route.key];
          if (descriptor === undefined) return null;
          const { options } = descriptor;
          const focused = index === state.index;
          const color = focused ? colors.primary : colors.black;
          const label = options.title ?? route.name;
          const dot = options.tabBarBadge !== undefined;

          const onPress = () => {
            const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };

          return (
            <View
              key={route.key}
              ref={route.name === "my-books" ? myBooksTargetRef : route.name === "digital-id" ? digitalIdTargetRef : undefined}
              collapsable={false}
              style={styles.tabWrap}
            >
              <DimPressable
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={dot ? `${label}, needs your attention` : label}
                onPress={onPress}
                style={[styles.tab, options.tabBarItemStyle]}
                testID={options.tabBarButtonTestID}
              >
                <TabIcon focused={focused}>
                  {options.tabBarIcon?.({ focused, color, size: tabBar.icon })}
                  {dot ? <View style={styles.dot} testID={`${options.tabBarButtonTestID ?? route.name}-dot`} /> : null}
                </TabIcon>
                <Text style={[styles.label, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                  {label}
                </Text>
              </DimPressable>
            </View>
          );
        })}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  backdropFade: {
    height: spacing.md,
    backgroundColor: colors.tabFade,
  },
  backdropSolid: {
    backgroundColor: colors.white,
  },
  bar: {
    position: "absolute",
    height: tabBar.height,
    flexDirection: "row",
    borderRadius: radii.tabBar,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.white,
    boxShadow: tabBarShadow,
  },
  tabWrap: { flex: 1 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 },
  iconWrap: { width: 26, height: 26, alignItems: "center", justifyContent: "center" },
  label: { fontFamily: fontFamily.medium, fontSize: fontSize.caption, lineHeight: 15 },
  dot: {
    position: "absolute",
    top: -2,
    right: -4,
    width: tabBar.dot,
    height: tabBar.dot,
    borderRadius: tabBar.dot / 2,
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: colors.danger,
  },
});
