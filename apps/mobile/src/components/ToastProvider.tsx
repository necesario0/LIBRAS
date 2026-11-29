import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { spacing } from "../theme/tokens";
import { Toast } from "./Toast";

/** How long a message stays, and how long one with an action (such as Undo) stays. */
export const TOAST_MS = 2500;
export const TOAST_WITH_ACTION_MS = 5000;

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
  /** How long it stays. Defaults to `TOAST_MS`, or `TOAST_WITH_ACTION_MS` with an action. */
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
}

interface ToastContextValue {
  show: (options: ToastOptions) => number;
  hide: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

/**
 * The one toast of the signed-in app (approved Tier 3 preview): a dark pill at
 * the foot of the window over every screen and sheet, so a screen or a bottom
 * sheet asks for a message with `useToast()` instead of keeping its own timer.
 * One toast shows at a time; a new one replaces the last. Mounted by the
 * `(app)` layout, above its stack.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState<Shown | undefined>(undefined);
  const nextId = useRef(0);
  // The id of the toast on screen, so a late hide of an earlier one leaves the newer one up.
  const shownId = useRef<number | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const hide = useCallback((id: number) => {
    if (shownId.current !== id) return;
    shownId.current = undefined;
    clearTimeout(timer.current);
    setShown(undefined);
  }, []);

  const show = useCallback(
    (options: ToastOptions) => {
      nextId.current += 1;
      const id = nextId.current;
      shownId.current = id;
      clearTimeout(timer.current);
      setShown({ id, options });
      timer.current = setTimeout(() => hide(id), options.durationMs ?? (options.action === undefined ? TOAST_MS : TOAST_WITH_ACTION_MS));
      return id;
    },
    [hide],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  const value = useMemo<ToastContextValue>(() => ({ show, hide }), [show, hide]);
  const options = shown?.options;
  const action = options?.action;

  return (
    <ToastContext.Provider value={value}>
      <View style={styles.root}>
        {children}
        {shown === undefined || options === undefined ? null : (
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
            bottom={options.bottom ?? insets.bottom + spacing.xl}
            testID={options.testID}
          />
        )}
      </View>
    </ToastContext.Provider>
  );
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
