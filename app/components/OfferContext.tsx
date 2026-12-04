"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { siteContent, type Diploma, type DiplomaId } from "../content";
import {
  AI_CLOSER_POLL_INTERVAL_MS,
  parseSafeAiCloserContext,
  type SafeAiCloserContext,
} from "../lib/aiCloser";
import {
  resolveDiplomaAdvisorContext,
  type DiplomaAdvisorContext,
} from "../lib/chatbase";
import {
  buildPayUrl,
  checkoutEventParameters,
  OFFER_CALL_TIMEOUT_MS,
  PAY_UNLOCK_DEADLINE_MS,
  resolvePayView,
  shouldKeepPolling,
  type PayView,
} from "../lib/offerPay";
import { captureAttribution, createEventId, trackEvent } from "../lib/tracking";

/**
 * One shared read of the lead's secure session and verified offer for the whole
 * thank-you page. The order box, the header, the pinned Pay bar and the chat
 * (DiplomaAdvisor) all read from here, so `/api/ai-closer/context` is called
 * once per poll, never once per component.
 */

export type OfferIdentity = {
  token: string;
  firstName?: string;
  diplomaSlug: DiplomaId;
};

type OfferValue = {
  /** The format this page is locked to. */
  diploma: Diploma;
  /** False until the browser knows which format the lead chose. */
  formatResolved: boolean;
  firstName?: string;
  view: PayView;
  /** Fires InitiateCheckout, then opens Shopify. No-op while the button is locked. */
  beginCheckout: () => void;
  /** Raw shared state for the chat. */
  browserContext: DiplomaAdvisorContext | null;
  contextResolved: boolean;
  sessionIdentity: OfferIdentity | null;
  sessionResolved: boolean;
  verifiedContext: SafeAiCloserContext | null;
  offerSettled: boolean;
  /** An offer call failed. The chat stops waiting for the code, as it always did. */
  offerCallFailed: boolean;
};

const OfferContext = createContext<OfferValue | null>(null);

function parseOfferIdentity(value: unknown): OfferIdentity | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.token !== "string" ||
    record.token.length < 40 ||
    record.token.length > 4096 ||
    (record.diplomaSlug !== "offline" && record.diplomaSlug !== "online")
  ) {
    return null;
  }
  const firstName =
    typeof record.firstName === "string"
      ? record.firstName.trim().slice(0, 60) || undefined
      : undefined;
  return { token: record.token, firstName, diplomaSlug: record.diplomaSlug };
}

function useOfferSource(): OfferValue {
  const [browserContext, setBrowserContext] =
    useState<DiplomaAdvisorContext | null>(null);
  const [queryFormat, setQueryFormat] = useState<DiplomaId | null>(null);
  const [contextResolved, setContextResolved] = useState(false);
  const [sessionIdentity, setSessionIdentity] = useState<OfferIdentity | null>(null);
  const [sessionResolved, setSessionResolved] = useState(false);
  const [verifiedContext, setVerifiedContext] =
    useState<SafeAiCloserContext | null>(null);
  const [offerSettled, setOfferSettled] = useState(false);
  const [offerCallFailed, setOfferCallFailed] = useState(false);
  // Sticky: once the Pay button is unlocked it never locks again.
  const [unlocked, setUnlocked] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const query = new URLSearchParams(window.location.search).get("diploma");
      setQueryFormat(query === "online" || query === "offline" ? query : null);
      setBrowserContext(resolveDiplomaAdvisorContext());
      setContextResolved(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Payment is never blocked: whatever the calls below do, the button unlocks.
  useEffect(() => {
    const timer = window.setTimeout(() => setUnlocked(true), PAY_UNLOCK_DEADLINE_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // Keeps "N hours left" honest and drops the code the minute it expires.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timedOut = false;
    // A hanging session check counts as "no session": list price, no code.
    const sessionTimeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
      setSessionResolved(true);
    }, OFFER_CALL_TIMEOUT_MS);
    void fetch("/api/chatbase-session", {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return null;
        return parseOfferIdentity(await response.json());
      })
      .then((identity) => {
        window.clearTimeout(sessionTimeout);
        setSessionIdentity(identity);
        setSessionResolved(true);
      })
      .catch(() => {
        window.clearTimeout(sessionTimeout);
        if (controller.signal.aborted && !timedOut) return;
        // No secure session (direct visit, other device): list price, no code.
        setSessionResolved(true);
      });
    return () => {
      window.clearTimeout(sessionTimeout);
      controller.abort();
    };
  }, []);

  // The offer is authorized by the signed MESKA session cookie, not by Chatbase.
  //
  // The Shopify offer is created asynchronously right after the lead is stored,
  // so the first read usually returns `offer_pending`. Keep polling until the
  // offer reaches a final state. A failed call unlocks Pay at the list price at
  // once and the poll carries on, so a late code still lands in the box.
  useEffect(() => {
    if (!sessionIdentity) return;
    const startedAt = Date.now();
    let cancelled = false;
    let timer = 0;
    let currentCall: AbortController | null = null;

    const load = async (): Promise<void> => {
      if (cancelled) return;
      let context: SafeAiCloserContext | null = null;
      let definitive = false;
      const call = new AbortController();
      currentCall = call;
      const callTimeout = window.setTimeout(() => call.abort(), OFFER_CALL_TIMEOUT_MS);
      try {
        const response = await fetch("/api/ai-closer/context", {
          cache: "no-store",
          credentials: "same-origin",
          signal: call.signal,
        });
        if (response.ok) {
          context = parseSafeAiCloserContext(
            await response.json(),
            sessionIdentity.diplomaSlug,
          );
        } else if (response.status === 401 || response.status === 503) {
          definitive = true;
        }
      } catch {
        // Network error or timeout: handled as a failed call below.
      } finally {
        window.clearTimeout(callTimeout);
      }
      if (cancelled) return;
      if (context) {
        setVerifiedContext(context);
      } else {
        // Failed call: Pay unlocks at the list price at once.
        setUnlocked(true);
        setOfferCallFailed(true);
      }
      if (
        shouldKeepPolling({
          context,
          definitive,
          elapsedMs: Date.now() - startedAt,
        })
      ) {
        timer = window.setTimeout(() => {
          void load();
        }, AI_CLOSER_POLL_INTERVAL_MS);
        return;
      }
      setOfferSettled(true);
    };

    void load();
    return () => {
      cancelled = true;
      currentCall?.abort();
      window.clearTimeout(timer);
    };
  }, [sessionIdentity]);

  // The page is locked to the format the lead chose.
  const format: DiplomaId =
    browserContext?.diplomaSlug ??
    sessionIdentity?.diplomaSlug ??
    queryFormat ??
    "offline";
  const diploma = siteContent.diplomas[format];
  const formatResolved =
    contextResolved &&
    (Boolean(browserContext) || Boolean(queryFormat) || sessionResolved || unlocked);
  const waiting =
    !contextResolved ||
    !sessionResolved ||
    (Boolean(sessionIdentity) && !offerSettled);

  const view = useMemo(
    () =>
      resolvePayView({
        diploma,
        context: verifiedContext,
        waiting,
        unlocked,
        now,
      }),
    [diploma, now, unlocked, verifiedContext, waiting],
  );

  const beginCheckout = useCallback(() => {
    if (view.phase === "pending") return;
    try {
      trackEvent(
        "InitiateCheckout",
        checkoutEventParameters(
          diploma,
          siteContent.trackingNames,
          createEventId("checkout"),
        ),
      );
    } catch {
      // Tracking must never stand between the lead and the checkout.
    }
    let attribution: Record<string, string> = {};
    try {
      attribution = captureAttribution();
    } catch {
      attribution = {};
    }
    window.location.assign(buildPayUrl(diploma, view.code, attribution));
  }, [diploma, view.code, view.phase]);

  const firstName =
    sessionIdentity?.firstName ??
    browserContext?.firstName ??
    (verifiedContext?.leadVerified ? verifiedContext.firstName : undefined);

  return {
    diploma,
    formatResolved,
    firstName,
    view,
    beginCheckout,
    browserContext,
    contextResolved,
    sessionIdentity,
    sessionResolved,
    verifiedContext,
    offerSettled,
    offerCallFailed,
  };
}

export function OfferProvider({ children }: { children: ReactNode }) {
  return (
    <OfferContext.Provider value={useOfferSource()}>{children}</OfferContext.Provider>
  );
}

export function useOffer() {
  const value = useContext(OfferContext);
  if (!value) throw new Error("OfferProvider is missing");
  return value;
}
