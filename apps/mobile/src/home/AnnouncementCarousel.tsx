import { useMemo, useState } from "react";
import { Animated, Image, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { MemberAnnouncement } from "@libras/shared";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { PAGE_DOT, pageDots } from "./pageDots";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";
import { DimPressable } from "../components/DimPressable";

/**
 * The Announcements carousel at the top of Home: active Announcements first,
 * followed by recent past ones (marked with a "Past" badge). Manual swipe with
 * pagination dots when there is more than one. Tapping any slide opens it.
 *
 * The page's blue pill follows the swipe (`pageDots`): it slides with the
 * slides as the next dot steps aside, on the native driver, so it never jumps
 * once the slide has settled. With reduced motion it moves to the new page
 * once the slide has settled, at once.
 */
export function AnnouncementCarousel({
  announcements,
  onOpen,
}: {
  announcements: readonly MemberAnnouncement[];
  onOpen: (id: string) => void;
}) {
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  // How far the slides have scrolled, in px: the dots read the page from it.
  const [scrollX] = useState(() => new Animated.Value(0));
  const onScroll = useMemo(
    () => (reduced ? undefined : Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], { useNativeDriver: true })),
    [reduced, scrollX],
  );
  const dots = pageDots(announcements.length);
  // The dots' ranges are in pages; the scroll is in px.
  const byPage = (range: { inputRange: number[]; outputRange: number[] }) =>
    scrollX.interpolate({ inputRange: range.inputRange.map((page) => page * width), outputRange: range.outputRange, extrapolate: "clamp" });

  const handleScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    const index = Math.max(0, Math.min(next, announcements.length - 1));
    setActiveIndex(index);
    // With reduced motion nothing follows the swipe: the pill moves here, once the slide has settled.
    if (reduced) scrollX.setValue(index * width);
  };

  return (
    <View testID="home-announcement-carousel">
      <Animated.ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        onMomentumScrollEnd={handleScrollEnd}
        scrollEventThrottle={16}
      >
        {announcements.map((announcement, index) => (
          <View key={announcement.id} style={[styles.slide, { width }]}>
            <DimPressable
              accessibilityRole="button"
              accessibilityLabel={`${announcement.status === "past" ? "Past announcement" : "Announcement"}: ${announcement.title}. Open it.`}
              onPress={() => onOpen(announcement.id)}
              style={styles.banner}
              testID={index === 0 ? "home-announcement" : `home-announcement-${index}`}
            >
              <Image source={{ uri: announcement.image.bannerUrl }} style={styles.image} resizeMode="cover" />
              {announcement.status === "past" ? (
                <View style={styles.pastBadge} testID={`home-announcement-past-badge-${index}`}>
                  <Text style={styles.pastBadgeText}>Past</Text>
                </View>
              ) : null}
            </DimPressable>
          </View>
        ))}
      </Animated.ScrollView>
      {announcements.length > 1 ? (
        <View style={[styles.dots, { width: dots.width }]} accessibilityRole="tablist" testID="home-announcement-dots">
          {announcements.map((announcement, index) => {
            const dot = dots.dots[index];
            return dot === undefined ? null : (
              <Animated.View
                key={announcement.id}
                accessibilityState={{ selected: index === activeIndex }}
                style={[styles.dot, { left: dot.left, transform: [{ translateX: byPage(dot) }] }]}
                testID={`home-announcement-dot-${index}`}
              />
            );
          })}
          <Animated.View pointerEvents="none" style={[styles.pill, { transform: [{ translateX: byPage(dots.pill) }] }]} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  slide: {
    paddingHorizontal: spacing.home,
    paddingBottom: spacing.xs,
  },
  banner: {
    aspectRatio: 2,
    borderRadius: radii.card,
    backgroundColor: colors.primary,
    overflow: "hidden",
    elevation: 6,
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
  },
  image: { width: "100%", height: "100%" },
  pastBadge: {
    position: "absolute",
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: colors.pastBadge,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.pill,
  },
  pastBadgeText: {
    color: colors.white,
    fontFamily: fontFamily.semiBold,
    fontSize: fontSize.caption,
    lineHeight: lineHeightFor(fontSize.caption),
  },
  // A row of fixed width in the middle; the dots and the pill are placed in it by transforms (`pageDots`).
  dots: {
    alignSelf: "center",
    height: PAGE_DOT.size,
    marginTop: spacing.xs,
  },
  dot: {
    position: "absolute",
    top: 0,
    width: PAGE_DOT.size,
    height: PAGE_DOT.size,
    borderRadius: radii.carouselDot,
    backgroundColor: colors.border,
  },
  // Over the dots: the dot of the page shown lies under it.
  pill: {
    position: "absolute",
    top: 0,
    left: 0,
    width: PAGE_DOT.active,
    height: PAGE_DOT.size,
    borderRadius: radii.carouselDot,
    backgroundColor: colors.primary,
  },
});
