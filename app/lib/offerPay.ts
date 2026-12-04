import type { Diploma, DiplomaId } from "../content";
import {
  ADVISOR_AUTO_OPEN_DEADLINE_MS,
  AI_CLOSER_POLL_INTERVAL_MS,
  AI_CLOSER_POLL_MAX_MS,
  formatOfferExpiry,
  type SafeAiCloserContext,
} from "./aiCloser";
import { metaProductFields } from "./metaProduct";

/**
 * Pay logic of the thank-you order box. Rule one: payment is never blocked.
 * Whatever the offer call does (fails, hangs, returns something unexpected),
 * the Pay button ends up working at the list price.
 */

// The Pay button waits for the personal code this long, then unlocks at the
// list price. Same deadline the chat welcome uses.
export const PAY_UNLOCK_DEADLINE_MS = ADVISOR_AUTO_OPEN_DEADLINE_MS;
// One offer call may not hang longer than this (the route's own upstream
// timeout is 8 s).
export const OFFER_CALL_TIMEOUT_MS = 10_000;

export type PayPhase = "pending" | "ready" | "none";

export type VerifiedOffer = {
  code: string;
  percent: number;
  expiresAt: string;
};

export type PayDiploma = Pick<
  Diploma,
  "id" | "price" | "priceValue" | "currency" | "checkoutUrl"
>;

export const formatMoney = (value: number) =>
  `EGP ${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)}`;

/**
 * The lead's code, only when the offer is ready, not expired, and made for the
 * format shown on the page. Anything else means "no code".
 */
export function resolveVerifiedOffer(
  context: SafeAiCloserContext | null | undefined,
  format: DiplomaId,
  now = Date.now(),
): VerifiedOffer | null {
  if (
    !context ||
    context.leadVerified !== true ||
    context.offerState !== "offer_ready" ||
    context.diplomaSlug !== format
  ) {
    return null;
  }
  const code =
    typeof context.offer?.discountCode === "string"
      ? context.offer.discountCode.trim()
      : "";
  const percent = context.offer?.discountPercent;
  const expiresAt = context.offer?.expiresAt;
  const expiryTime = expiresAt ? new Date(expiresAt).getTime() : Number.NaN;
  if (
    !code ||
    typeof percent !== "number" ||
    !Number.isFinite(percent) ||
    percent <= 0 ||
    percent > 100 ||
    !expiresAt ||
    !Number.isFinite(expiryTime) ||
    expiryTime <= now
  ) {
    return null;
  }
  return { code, percent, expiresAt };
}

/** Checkout link: the format's cart link, the code when there is one, then UTMs. */
export function buildPayUrl(
  diploma: Pick<Diploma, "checkoutUrl">,
  code?: string | null,
  attribution: Record<string, string> = {},
) {
  const destination = new URL(diploma.checkoutUrl);
  if (code) destination.searchParams.set("discount", code);
  Object.entries(attribution).forEach(([key, value]) => {
    if (!destination.searchParams.has(key)) destination.searchParams.set(key, value);
  });
  return destination.toString();
}

/** InitiateCheckout parameters: identical to the former compare-formats button. */
export function checkoutEventParameters(
  diploma: PayDiploma,
  trackingNames: { offlineCheckout: string; onlineCheckout: string },
  eventId: string,
) {
  return {
    tracking_id:
      diploma.id === "offline"
        ? trackingNames.offlineCheckout
        : trackingNames.onlineCheckout,
    variant: diploma.id,
    ...metaProductFields(diploma),
    event_id: eventId,
  };
}

export function hoursLeft(expiresAt: string | undefined, now = Date.now()) {
  const msLeft = expiresAt ? new Date(expiresAt).getTime() - now : Number.NaN;
  if (!Number.isFinite(msLeft) || msLeft <= 0) return undefined;
  return Math.round(msLeft / 3_600_000);
}

export type PayView = {
  phase: PayPhase;
  code?: string;
  percent?: number;
  listPrice: string;
  payPrice: string;
  expiryLabel?: string;
  hoursLeft?: number;
  /** Undefined only while the button is locked. */
  payUrl?: string;
  payLabel: string;
};

/**
 * What the order box shows.
 * - `waiting`: the page still expects a code (session check or offer poll running).
 * - `unlocked`: the wait is over (35 s passed, or an offer call failed). Sticky.
 */
export function resolvePayView({
  diploma,
  context,
  waiting,
  unlocked,
  now = Date.now(),
}: {
  diploma: PayDiploma;
  context: SafeAiCloserContext | null | undefined;
  waiting: boolean;
  unlocked: boolean;
  now?: number;
}): PayView {
  const offer = resolveVerifiedOffer(context, diploma.id, now);
  const listPrice = diploma.price;
  if (offer) {
    const payPrice = formatMoney(
      Math.round(diploma.priceValue * (1 - offer.percent / 100)),
    );
    return {
      phase: "ready",
      code: offer.code,
      percent: offer.percent,
      listPrice,
      payPrice,
      expiryLabel: formatOfferExpiry(offer.expiresAt),
      hoursLeft: hoursLeft(offer.expiresAt, now),
      payUrl: buildPayUrl(diploma, offer.code),
      payLabel: `Pay ${payPrice} — code applied`,
    };
  }
  if (waiting && !unlocked) {
    return {
      phase: "pending",
      listPrice,
      payPrice: listPrice,
      payLabel: "Preparing your code…",
    };
  }
  return {
    phase: "none",
    listPrice,
    payPrice: listPrice,
    payUrl: buildPayUrl(diploma),
    payLabel: `Pay ${listPrice}`,
  };
}

/**
 * Keep asking for the code while it is still being created, and after a failed
 * call (network, timeout, bad gateway), until the 90 s window closes. A final
 * answer (ready, expired, unavailable) or a definitive refusal stops the poll.
 */
export function shouldKeepPolling({
  context,
  definitive,
  elapsedMs,
}: {
  context: SafeAiCloserContext | null;
  /** The server said this session can never get a context (401 / 503). */
  definitive: boolean;
  elapsedMs: number;
}) {
  if (definitive) return false;
  if (elapsedMs + AI_CLOSER_POLL_INTERVAL_MS > AI_CLOSER_POLL_MAX_MS) return false;
  if (!context) return true;
  return context.leadVerified === true && context.offerState === "offer_pending";
}
