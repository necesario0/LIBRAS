import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { DESK_SESSION_MS, deskSessionLoans, isCurrentLoan } from "@libras/shared";
import type { DeskSessionLoan, Loan, MyLoansResponse } from "@libras/shared";
import { api } from "../api";
import { ApiError } from "../api/client";
import type { AuthorizedRequest } from "../auth/authorized-request";
import { useOfflineList } from "../cache/useOfflineList";
import { useFocusedFetch } from "../hooks/useFocusedFetch";
import type { FetchState } from "../hooks/useFocusedFetch";

/** What a screen shows of the Member's Loans: when loaded, the Loans, current ones first (the API's order), and the Member's Loan Policy. */
export type LoansState = FetchState<MyLoansResponse>;

/** The Loans whose Copy is still out. */
export function currentLoans(loans: readonly Loan[]): Loan[] {
  return loans.filter(isCurrentLoan);
}

/**
 * The Member's Loans. They are fetched when the screen comes into focus (so
 * Home shows a Loan confirmed while another screen was open) and again on
 * `reload`. A failed refresh keeps the Loans already shown. Where the library
 * service cannot be reached, they are the Loans kept on the phone (the same
 * copy My Books keeps), marked `offline`, so a Book page opened offline still
 * says the Member has the Book out.
 */
export function useLoans(request: AuthorizedRequest) {
  return useFocusedFetch({ request, fetch: api.getLoans, failure: "Your borrowed books could not be loaded. Please try again.", offline: useOfflineList("loans") });
}

/** A refusal or failure as words the Member can read. */
export function loanFailureMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Renews one of the Member's Loans. Resolves with the renewed Loan; rejects with an `ApiError` carrying the refusal. */
export function renewLoan(request: AuthorizedRequest, loanId: string): Promise<Loan> {
  return request((token) => api.renewLoan(token, loanId)).then(({ loan }) => loan);
}

/** How often the Digital ID screen asks whether the Librarian has confirmed a Loan. */
const WATCH_INTERVAL_MS = 2_500;

/**
 * Watches for a Loan that the Librarian confirms while the screen is open and
 * calls `onLoan` with it, once. The app cannot create a Loan: it learns of one
 * from the API. The Loans the Member already had when the screen opened are
 * the baseline; the first current Loan that is not among them is the new one.
 * A failed request is simply tried again at the next turn.
 */
export function useNewLoan(request: AuthorizedRequest, onLoan: (loan: Loan) => void): void {
  const requestRef = useRef(request);
  const onLoanRef = useRef(onLoan);
  useEffect(() => {
    requestRef.current = request;
    onLoanRef.current = onLoan;
  });

  useEffect(() => {
    let stopped = false;
    let known: Set<string> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const look = async () => {
      let body: MyLoansResponse | undefined;
      try {
        body = await requestRef.current((token) => api.getLoans(token));
      } catch {
        body = undefined;
      }
      if (stopped) return;
      if (body !== undefined) {
        if (known === undefined) {
          known = new Set(body.loans.map((loan) => loan.id));
        } else {
          const seen = known;
          const fresh = currentLoans(body.loans).find((loan) => !seen.has(loan.id));
          if (fresh !== undefined) {
            stopped = true;
            onLoanRef.current(fresh);
            return;
          }
        }
      }
      timer = setTimeout(() => void look(), WATCH_INTERVAL_MS);
    };
    void look();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
}

/**
 * The Loans of the Desk session that opened Successfully Borrowed with
 * `anchorLoanId` (`deskSessionLoans`), kept live: while the screen is in focus
 * it asks the API again every few seconds, so each Copy the Librarian confirms
 * next is stacked onto the screen. It stops on blur, and once
 * `DESK_SESSION_MINUTES` have passed since the screen opened or the Desk
 * session's last Loan arrived (each Loan moves the Desk session's end on).
 */
export function useDeskSessionLoans(request: AuthorizedRequest, anchorLoanId: string): { state: LoansState; session: DeskSessionLoan[] } {
  const { state, reload } = useLoans(request);
  const session = state.status === "loaded" ? deskSessionLoans(state.loans, anchorLoanId) : [];
  const count = session.length;
  const watchUntil = useRef(Date.now() + DESK_SESSION_MS);
  useEffect(() => {
    watchUntil.current = Date.now() + DESK_SESSION_MS;
  }, [count]);

  useFocusEffect(
    useCallback(() => {
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const next = () => {
        if (stopped || Date.now() >= watchUntil.current) return;
        timer = setTimeout(() => void reload().finally(next), WATCH_INTERVAL_MS);
      };
      next();
      return () => {
        stopped = true;
        clearTimeout(timer);
      };
    }, [reload]),
  );

  return { state, session };
}
