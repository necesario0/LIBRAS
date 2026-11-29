import { useNavigation, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import type { ComponentRef, ReactNode } from "react";
import { Keyboard, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BackButton } from "../account/BackButton";
import { useScreenTop } from "../hooks/useScreenTop";
import { colors, fontFamily, fontSize, lineHeightFor, spacing } from "../theme/tokens";
import { BookIllustration } from "./BookIllustration";
import { ConsentText } from "./ConsentText";
import { KeyboardAvoiding } from "./KeyboardAvoiding";
import { PopupFloorContext } from "./PopupFloor";
import { StepProgress } from "./StepProgress";

/** True while the on-screen keyboard is up. */
export function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setVisible(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return visible;
}

interface OnboardingScreenProps {
  step: 1 | 2 | 3 | 4;
  /** Space between the subtitle and the form. The frames differ a little from step to step. */
  formGap: number;
  children: ReactNode;
}

/**
 * The frame every profile step shares (Figma "Create your profile"): the
 * wordmark, the book, the heading and one line under it, then the form; the
 * step progress and the consent line stay at the foot. The foot makes room
 * for the keyboard while it is open.
 */
export function OnboardingScreen({ step, formGap, children }: OnboardingScreenProps) {
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const screenTop = useScreenTop();
  const keyboardVisible = useKeyboardVisible();
  // An open select list stops above the footer, which never moves.
  const footer = useRef<ComponentRef<typeof View>>(null);
  const back = () => (navigation.canGoBack() ? router.back() : router.replace("/"));

  return (
    <PopupFloorContext value={footer}>
      <KeyboardAvoiding style={styles.screen}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingTop: screenTop + spacing.xs }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topRow}>
            <BackButton onPress={back} testID="onboarding-back" />
          </View>
          <View style={styles.book}>
            <BookIllustration width={133} height={90} />
          </View>
          <Text style={styles.heading} numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">
            Create your profile
          </Text>
          <View style={[styles.form, { marginTop: Math.min(formGap, spacing.xl) }]}>{children}</View>
        </ScrollView>
        {keyboardVisible ? null : (
          <View ref={footer} style={[styles.footer, { paddingBottom: insets.bottom + spacing.lg }]}>
            <View style={styles.progress}>
              <StepProgress step={step} />
            </View>
            <ConsentText />
          </View>
        )}
      </KeyboardAvoiding>
    </PopupFloorContext>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: spacing.lg },
  topRow: { alignSelf: "stretch", paddingHorizontal: spacing.home, marginBottom: spacing.xs },
  book: { alignSelf: "center" },
  heading: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.title,
    lineHeight: lineHeightFor(fontSize.title),
    letterSpacing: -0.5,
    color: colors.black,
    textAlign: "center",
    marginTop: spacing.sm,
    paddingHorizontal: spacing.screen,
  },
  form: { paddingHorizontal: spacing.screen, gap: spacing.lg },
  footer: { paddingTop: spacing.sm, gap: spacing.md },
  progress: { marginHorizontal: spacing.screen },
});
