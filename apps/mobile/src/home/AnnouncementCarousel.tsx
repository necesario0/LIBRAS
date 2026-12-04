import { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { MemberAnnouncement } from "@libras/shared";
import { colors, fontFamily, fontSize, lineHeightFor, radii, spacing } from "../theme/tokens";

/**
 * The Announcements carousel at the top of Home: active Announcements first,
 * followed by recent past ones (marked with a "Past" badge). Manual swipe with
 * pagination dots when there is more than one. Tapping any slide opens it.
 */
export function AnnouncementCarousel({
  announcements,
  onOpen,
}: {
  announcements: readonly MemberAnnouncement[];
  onOpen: (id: string) => void;
}) {
  const { width } = useWindowDimensions();
  const [activeIndex, setActiveIndex] = useState(0);

  const handleScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / width);
    setActiveIndex(Math.max(0, Math.min(next, announcements.length - 1)));
  };

  return (
    <View testID="home-announcement-carousel">
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleScrollEnd}
        scrollEventThrottle={16}
      >
        {announcements.map((announcement, index) => (
          <View key={announcement.id} style={[styles.slide, { width }]}>
            <Pressable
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
            </Pressable>
          </View>
        ))}
      </ScrollView>
      {announcements.length > 1 ? (
        <View style={styles.dots} accessibilityRole="tablist" testID="home-announcement-dots">
          {announcements.map((announcement, index) => (
            <View
              key={announcement.id}
              accessibilityState={{ selected: index === activeIndex }}
              style={[styles.dot, index === activeIndex ? styles.dotActive : styles.dotInactive]}
              testID={`home-announcement-dot-${index}`}
            />
          ))}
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
  dots: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.xs,
  },
  dot: {
    height: 6,
    borderRadius: radii.carouselDot,
  },
  dotActive: {
    width: 16,
    backgroundColor: colors.primary,
  },
  dotInactive: {
    width: 6,
    backgroundColor: colors.border,
  },
});
