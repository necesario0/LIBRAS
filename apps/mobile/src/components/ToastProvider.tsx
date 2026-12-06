import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { spacing } from "../theme/tokens";
import { Toast } from "./Toast";
import { toastTimeout } from "./toastTimeout";

export { TOAST_MS, TOAST_WITH_ACTION_MS } from "./toastTimeout";

/** A text button in the toast, such as Undo. Pressing it takes the toast down, then runs `onPress`. */
export interface ToastAction {
  label: string;
  onPress: () => void;
  testID: string;
}

export interface ToastOptions {
  message: string;
  action?: ToastAction;
  /** The toast's testID, named after the screen that shows it ("saved-toast", "book-toast"). */
  testID: string;
  /**
   * How far the toast floats above the bottom of the window. Defaults to just
   * above the navigation bar; a tab screen passes `useTabBarSpace()` to clear
   * the floating tab bar.
   */
  bottom?: number;
  /**
   * How long it stays. Defaults to `TOAST_MS`, or `TOAST_WITH_ACTION_MS` with an action. Android lengthens
   * it to the "Time to take action" accessibility setting, and one with an action stays while a screen
   * reader is on (`toastTimeout`).
   */
  durationMs?: number;
}

export interface ToastControls {
  /** Shows a toast in place of any other, for its duration. */
  showToast: (options: ToastOptions) => void;
  /** Takes the toast down, if it is still the last one this caller showed. */
  hideToast: () => void;
}

interface Shown {
  id: number;
  options: ToastOptions;
  /** Taken down: it is going away and is removed once it has gone. */
  leaving: boolean;
}

interface ToastContextValue {
  show: (options: ToastOptions) => number;
  hide: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

/** Where the toast is drawn: the toast itself, the outlet on top (undefined: the provider's own layer), and how an outlet signs up. */
interface ToastLayer {
  toast: ReactNode;
  topOutlet: number | undefined;
  register: () => { id: number; unregister: () => void };
}

const ToastLayerContext = createContext<ToastLayer | undefined>(undefined);

/**
 * The one toast of the signed-in app (approved Tier 3 preview): a dark pill at
 * the foot of the window over every screen and sheet, so a screen or a bottom
 * sheet asks for a message with `useToast()` instead of keeping its own timer.
 * One toast shows at a time; a new one replaces the last. Mounted by the
 * `(app)` layout, above its stack.
 *
 * A React Native `Modal` (every `BottomSheet`) is a window of its own on
 * Android, above the one the provider draws in, so a toast drawn here would be
 * hidden behind it. Such a sheet places a `ToastOutlet` inside its window: while
 * an outlet is mounted the toast is drawn there instead (the last one mounted wins).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState<Shown | undefined>(undefined);
  const nextId = useRef(0);
  // The id of the toast on screen, so a late hide of an earlier one leaves the newer one up.
  const shownId = useRef<number | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [outlets, setOutlets] = useState<number[]>([]);
  const nextOutlet = useRef(0);
  // Whether TalkBack (or another screen reader) is on, kept current for `show`.
  const screenReader = useRef(false);

  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (live) screenReader.current = on;
    });
    const subscription = AccessibilityInfo.addEventListener("screenReaderChanged", (on: boolean) => {
      screenReader.current = on;
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);

  // A toast taken down stays drawn while it goes away (Toast's exit), then `gone` removes it.
  const hide = useCallback((id: number) => {
    if (shownId.current !== id) return;
    shownId.current = undefined;
    clearTimeout(timer.current);
    setShown((current) => (current?.id === id ? { ...current, leaving: true } : current));
  }, []);

  const gone = useCallback((id: number) => {
    setShown((current) => (current?.id === id && current.leaving ? undefined : current));
  }, []);

  const show = useCallback(
    (options: ToastOptions) => {
      nextId.current += 1;
      const id = nextId.current;
      shownId.current = id;
      clearTimeout(timer.current);
      // In place of any other, at once: the new one arriving is the change to see.
      setShown({ id, options, leaving: false });
      const timeout = toastTimeout({ hasAction: options.action !== undefined, screenReader: screenReader.current, durationMs: options.durationMs });
      if (timeout !== undefined) {
        // At least as long as the Member asked Android to give them to act (Accessibility, "Time to take action").
        void AccessibilityInfo.getRecommendedTimeoutMillis(timeout)
          .catch(() => timeout)
          .then((ms) => {
            if (shownId.current === id) timer.current = setTimeout(() => hide(id), ms);
          });
      }
      return id;
    },
    [hide],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  const register = useCallback(() => {
    nextOutlet.current += 1;
    const id = nextOutlet.current;
    setOutlets((current) => [...current, id]);
    return { id, unregister: () => setOutlets((current) => current.filter((outlet) => outlet !== id)) };
  }, []);

  const value = useMemo<ToastContextValue>(() => ({ show, hide }), [show, hide]);
  const bottomDefault = insets.bottom + spacing.xl;
  const toast = useMemo(() => {
    if (shown === undefined) return null;
    const { options } = shown;
    const action = options.action;
    return (
      <Toast
        key={shown.id}
        message={options.message}
        action={
          action === undefined
            ? undefined
            : {
                label: action.label,
                testID: action.testID,
                onPress: () => {
                  hide(shown.id);
                  action.onPress();
                },
              }
        }
        bottom={options.bottom ?? bottomDefault}
        leaving={shown.leaving}
        onGone={() => gone(shown.id)}
        testID={options.testID}
      />
    );
  }, [shown, hide, gone, bottomDefault]);
  const topOutlet = outlets[outlets.length - 1];
  const layer = useMemo<ToastLayer>(() => ({ toast, topOutlet, register }), [toast, topOutlet, register]);

  return (
    <ToastContext.Provider value={value}>
      <ToastLayerContext.Provider value={layer}>
        <View style={styles.root}>
          {children}
          {topOutlet === undefined ? toast : null}
        </View>
      </ToastLayerContext.Provider>
    </ToastContext.Provider>
  );
}

/**
 * Draws the toast inside a window of its own (a `Modal`), above which the
 * provider's layer cannot reach. Place it last in the window's content. Draws
 * nothing outside `ToastProvider` (a sheet before sign-in) and while a later
 * outlet is mounted.
 */
export function ToastOutlet() {
  const layer = useContext(ToastLayerContext);
  const register = layer?.register;
  const [id, setId] = useState<number | undefined>(undefined);
  useEffect(() => {
    if (register === undefined) return undefined;
    const outlet = register();
    setId(outlet.id);
    return outlet.unregister;
  }, [register]);
  return layer !== undefined && id !== undefined && layer.topOutlet === id ? layer.toast : null;
}

/**
 * Shows and takes down toasts from a screen or a sheet. A toast this caller
 * showed goes away when the caller unmounts, as it did when each screen drew
 * its own; a screen that stays mounted when the Member leaves it (a tab) calls
 * `hideToast` on blur.
 */
export function useToast(): ToastControls {
  const context = useContext(ToastContext);
  if (context === undefined) throw new Error("useToast needs ToastProvider above it (the (app) layout)");
  const { show, hide } = context;
  const own = useRef<number | undefined>(undefined);

  const showToast = useCallback(
    (options: ToastOptions) => {
      own.current = show(options);
    },
    [show],
  );
  const hideToast = useCallback(() => {
    if (own.current !== undefined) hide(own.current);
  }, [hide]);

  useEffect(() => hideToast, [hideToast]);

  return useMemo(() => ({ showToast, hideToast }), [showToast, hideToast]);
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
