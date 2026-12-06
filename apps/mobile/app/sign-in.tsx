import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import type { ComponentRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { TextInput } from "react-native";
import { emailSchema } from "@libras/shared";
import { ApiError } from "../src/api/client";
import { useAuth } from "../src/auth/AuthContext";
import { BookIllustration } from "../src/components/BookIllustration";
import { Button } from "../src/components/Button";
import { KeyboardAvoiding } from "../src/components/KeyboardAvoiding";
import { FieldError, TextField } from "../src/components/TextField";
import { Wordmark } from "../src/components/Wordmark";
import { useScreenBottom, useScreenTop } from "../src/hooks/useScreenTop";
import { check } from "../src/sign-up/validate";
import { colors, fontFamily, fontSize, lineHeightFor, minTouchTarget, spacing } from "../src/theme/tokens";
import { DimPressable } from "../src/components/DimPressable";

/**
 * "Login with account" (Figma "iPhone 17 - 9", error states 13, 14 and 96): the
 * wordmark, the book, the tagline, then email, password and Continue.
 *
 * "Forgot password?" under Continue opens Forgot password (the frame writes it
 * "forgot password?"), carrying the email typed so far. Under it, "New to
 * LIBRAS? Sign up" opens the first sign-up step, so a Member who came here
 * first need not go back to the welcome screen (not in the frames).
 *
 * Deliberate difference from the frames: the error frames swap the tagline for the
 * university's name, which here stays the tagline so the layout does not jump
 * when an error appears. A wrong email or password marks both fields and says
 * "The email or password is incorrect", never which one.
 */
export default function SignInScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const screenTop = useScreenTop();
  const screenBottom = useScreenBottom(spacing.xl);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);

  function clearErrors() {
    setEmailError(undefined);
    setPasswordError(undefined);
    setFormError(undefined);
  }

  async function onContinue() {
    if (submitting) return;
    clearErrors();
    const trimmed = email.trim();
    const emailProblem = trimmed === "" ? "Enter your email address." : check(emailSchema, trimmed);
    const passwordProblem = password === "" ? "Enter your password." : undefined;
    if (emailProblem !== undefined || passwordProblem !== undefined) {
      setEmailError(emailProblem);
      setPasswordError(passwordProblem);
      return;
    }

    setSubmitting(true);
    try {
      await signIn({ email: trimmed, password });
      // The navigation guard now shows the signed-in screens.
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === "email_not_verified") {
        // The password was right but sign-up was never finished: carry on at the code step.
        router.push({ pathname: "/sign-up/verify", params: { email: trimmed.toLowerCase() } });
      } else {
        setFormError(failure instanceof Error ? failure.message : "Something went wrong. Please try again.");
      }
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoiding style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: screenTop + 16, paddingBottom: screenBottom }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Wordmark />
        <View style={styles.book}>
          <BookIllustration width={220} height={134} />
        </View>
        <Text style={styles.tagline} accessibilityRole="header">
          {"Every shelf,\nwithin reach."}
        </Text>
        <View style={styles.form}>
          <TextField
            bare
            label="Email"
            placeholder="Email"
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              clearErrors();
            }}
            error={emailError}
            invalid={formError !== undefined}
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="next"
            onSubmitEditing={() => passwordInput.current?.focus()}
            testID="sign-in-email"
          />
          <TextField
            bare
            secure
            revealable
            label="Password"
            placeholder="Password"
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              clearErrors();
            }}
            error={passwordError}
            invalid={formError !== undefined}
            autoComplete="current-password"
            returnKeyType="done"
            onSubmitEditing={() => void onContinue()}
            inputRef={passwordInput}
            testID="sign-in-password"
          />
          <FieldError message={formError} testID="sign-in-error" />
          <Button label="Continue" onPress={() => void onContinue()} loading={submitting} testID="sign-in-continue" />
          <DimPressable
            onPress={() => router.push({ pathname: "/forgot-password", params: { email: email.trim() } })}
            accessibilityRole="link"
            style={styles.forgot}
            testID="sign-in-forgot-password"
          >
            <Text style={styles.forgotLabel}>Forgot password?</Text>
          </DimPressable>
          <DimPressable
            onPress={() => router.push("/sign-up/account-type")}
            accessibilityRole="link"
            accessibilityLabel="New to LIBRAS? Sign up"
            style={styles.signUp}
            testID="sign-in-sign-up"
          >
            <Text style={styles.signUpText}>
              {"New to LIBRAS? "}
              <Text style={styles.signUpLink}>Sign up</Text>
            </Text>
          </DimPressable>
        </View>
      </ScrollView>
    </KeyboardAvoiding>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.white },
  content: { flexGrow: 1, alignItems: "center", paddingBottom: spacing.xl },
  book: { marginTop: spacing.lg },
  tagline: {
    fontFamily: fontFamily.medium,
    fontSize: fontSize.idHeading,
    lineHeight: lineHeightFor(fontSize.idHeading),
    letterSpacing: -0.6,
    color: colors.black,
    textAlign: "center",
    marginTop: spacing.md,
    paddingHorizontal: spacing.screen,
  },
  form: { alignSelf: "stretch", paddingHorizontal: spacing.screen, marginTop: spacing.xl, gap: spacing.md },
  forgot: { alignSelf: "center", minHeight: minTouchTarget, justifyContent: "center", paddingHorizontal: spacing.md, marginTop: -spacing.xs },
  signUp: { alignSelf: "center", minHeight: minTouchTarget, justifyContent: "center", paddingHorizontal: spacing.md, marginTop: -spacing.sm },
  signUpText: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.textMuted },
  signUpLink: { color: colors.black, textDecorationLine: "underline" },
  forgotLabel: { fontFamily: fontFamily.regular, fontSize: fontSize.small, lineHeight: lineHeightFor(fontSize.small), color: colors.black, textDecorationLine: "underline" },
});
