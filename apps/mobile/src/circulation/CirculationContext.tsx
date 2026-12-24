import { useFocusEffect } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { AppState } from "react-native";
import type { Loan } from "@libras/shared";
import { api } from "../api";
import { useAuth, useMember } from "../auth/AuthContext";
import { offlineCache } from "../cache";
import { createCirculationStore } from "./circulationStore";
import type {
  CirculationPort,
  CirculationSlice,
  CirculationSnapshot,
  CirculationStore,
  LoansState,
} from "./circulationStore";
import type { DeskSessionLoan } from "../loans/deskSessionLoans";

const CirculationContext = createContext<CirculationStore | undefined>(undefined);

function slicesKey(slices: readonly CirculationSlice[] | undefined): string {
  if (slices === undefined || slices.length === 0) return "";
  return [...new Set(slices)].sort().join(",");
}

function parseSlices(key: string): CirculationSlice[] | undefined {
  if (key === "") return undefined;
  return key.split(",") as CirculationSlice[];
}

/**
 * Provides one `CirculationStore` per signed-in Member, mounted in
 * `app/(app)/_layout.tsx` above both the tabs and every pushed screen (Book,
 * Successfully Borrowed, Settings). Reloads Loans, Holds and Clearance when
 * the app returns to the foreground, and disposes timers and in-flight fetches
 * on sign-out or Member change.
 */
export function CirculationProvider({ children }: { children: ReactNode }) {
  const { id: memberId } = useMember();
  const { request } = useAuth();
  const requestRef = useRef(request);
  requestRef.current = request;

  const store = useMemo<CirculationStore>(() => {
    const port: CirculationPort = {
      getLoans: () => requestRef.current((token) => api.getLoans(token)),
      getHolds: () => requestRef.current((token) => api.getHolds(token)),
      getSavedBooks: () => requestRef.current((token) => api.getSavedBooks(token)),
      getClearance: () => requestRef.current((token) => api.getClearance(token)),
      renewLoan: (loanId) => requestRef.current((token) => api.renewLoan(token, loanId)),
      placeHold: (bookId) => requestRef.current((token) => api.placeHold(token, bookId)),
      cancelHold: (holdId) => requestRef.current((token) => api.cancelHold(token, holdId)),
      saveBook: (bookId) => requestRef.current((token) => api.saveBook(token, bookId)),
      unsaveBook: (bookId) => requestRef.current((token) => api.unsaveBook(token, bookId)),
    };
    return createCirculationStore({ port, cache: offlineCache, memberId });
  }, [memberId]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (appState) => {
      if (appState === "active") void store.refresh("loans", "holds", "clearance");
    });
    return () => {
      subscription.remove();
      store.dispose();
    };
  }, [store]);

  return <CirculationContext.Provider value={store}>{children}</CirculationContext.Provider>;
}

/** Returns the shared `CirculationStore` without subscribing to snapshot changes. */
export function useCirculationStore(): CirculationStore {
  const store = useContext(CirculationContext);
  if (store === undefined) throw new Error("useCirculationStore needs CirculationProvider above it");
  return store;
}

/** Subscribes to the shared `CirculationSnapshot`, optionally limited to specific slices. */
export function useCirculation(slices?: readonly CirculationSlice[]): CirculationSnapshot {
  const store = useCirculationStore();
  const key = slicesKey(slices);
  const subscribe = useCallback(
    (listener: () => void) => store.subscribe(listener, parseSlices(key)),
    [store, key],
  );
  return useSyncExternalStore(subscribe, store.get, store.get);
}

/** Refreshes the named circulation slices whenever the calling screen comes into focus. */
export function useRefreshCirculation(...slices: CirculationSlice[]): void {
  const store = useCirculationStore();
  const key = slicesKey(slices);
  useFocusEffect(
    useCallback(() => {
      const target = parseSlices(key);
      if (target === undefined) void store.refresh();
      else void store.refresh(...target);
    }, [store, key]),
  );
}

/**
 * Watches for a Loan that the Librarian confirms while the screen is open and
 * calls `onLoan` with it, once.
 */
export function useNewLoan(onLoan: (loan: Loan) => void): void {
  const store = useCirculationStore();
  const onLoanRef = useRef(onLoan);
  onLoanRef.current = onLoan;

  useEffect(() => store.watchNewLoan((loan) => onLoanRef.current(loan)), [store]);
}

/**
 * The Loans of the Desk session that opened Successfully Borrowed with
 * `anchorLoanId`, kept live while the screen is in focus.
 */
export function useDeskSessionLoans(anchorLoanId: string): { state: LoansState; session: DeskSessionLoan[] } {
  const store = useCirculationStore();
  const snapshot = useCirculation(["loans"]);

  useFocusEffect(useCallback(() => store.watchDeskSession(anchorLoanId), [store, anchorLoanId]));

  return { state: snapshot.loans, session: snapshot.deskSession(anchorLoanId) };
}
