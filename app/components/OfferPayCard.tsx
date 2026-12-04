"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { siteContent } from "../content";
import { useOffer } from "./OfferContext";
import { SiteHeader } from "./sections";

/** "10" today. Only used for copy shown before the lead's own offer has loaded. */
const expectedPercent = siteContent.leadOffer.discountPercent;

function hoursLeftCopy(hours: number | undefined) {
  if (hours === undefined) return undefined;
  if (hours < 1) return "less than an hour left";
  return `${hours} ${hours === 1 ? "hour" : "hours"} left`;
}

export function ThankYouHeader() {
  const { view } = useOffer();
  const label =
    view.phase === "ready"
      ? `Pay with ${view.percent}% off`
      : view.phase === "pending"
        ? `Pay with ${expectedPercent}% off`
        : "Pay now";
  return <SiteHeader ctaHref="#pay" ctaLabel={label} />;
}

export function OfferHeading() {
  const { firstName, view } = useOffer();
  const eyebrow = view.phase === "ready" ? "Your offer is ready" : "Enquiry received";
  let title: string;
  let line: string;
  if (view.phase === "ready") {
    title = `${firstName ? `${firstName}, your` : "Your"} ${view.percent}% code is ready.`;
    const timeLeft =
      view.hoursLeft === undefined || view.hoursLeft <= 1
        ? "hour"
        : `${view.hoursLeft} hours`;
    line = `Pay in the next ${timeLeft} to keep it. Your seat is confirmed as soon as you pay.`;
  } else if (view.phase === "pending") {
    title = `Thank you${firstName ? `, ${firstName}` : ""}. We’re preparing your ${expectedPercent}% code.`;
    line = "It takes a few seconds. This box updates by itself.";
  } else {
    title = "Thank you — we’ve received your details.";
    line = "You can enrol now. Your seat is confirmed as soon as you pay.";
  }
  return (
    <div className="thank-confirmation-copy">
      <p className="eyebrow"><span aria-hidden="true" /> {eyebrow}</p>
      <h1 id="thank-confirmation-title">{title}</h1>
      <p aria-live="polite">{line}</p>
    </div>
  );
}

function usePayClick() {
  const { beginCheckout, view } = useOffer();
  return (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    if (view.phase === "pending") return;
    beginCheckout();
  };
}

export function OfferPayCard({ id }: { id?: string }) {
  const { diploma, formatResolved, view } = useOffer();
  const onPay = usePayClick();
  const pending = view.phase === "pending";
  const ready = view.phase === "ready";
  const trackingId =
    diploma.id === "offline"
      ? siteContent.trackingNames.offlineCheckout
      : siteContent.trackingNames.onlineCheckout;
  const hoursCopy = hoursLeftCopy(view.hoursLeft);

  return (
    <article
      aria-label="Your order"
      className="offer-pay-card"
      data-format-resolved={formatResolved}
      data-offer-state={view.phase}
      data-selected-format={diploma.id}
      id={id}
    >
      <div className="offer-pay-head">
        <p className="offer-pay-wave">{diploma.wave} · {diploma.label}</p>
        <p className="offer-pay-start">Starts {diploma.startDate} · {diploma.location}</p>
      </div>
      <div className="offer-pay-price">
        {ready ? (
          <>
            <s>{view.listPrice}</s>
            <strong>{view.payPrice}</strong>
            <span className="offer-pay-badge">{view.percent}% OFF</span>
          </>
        ) : (
          <strong>{view.listPrice}</strong>
        )}
      </div>
      <dl className="offer-pay-rows">
        <div>
          <dt>Your code</dt>
          <dd>
            {ready ? (
              <code>{view.code}</code>
            ) : pending ? (
              <span className="offer-pay-loading">
                <i aria-hidden="true" /> Creating your code…
              </span>
            ) : (
              "Check WhatsApp for your personal code"
            )}
          </dd>
        </div>
        {ready && view.expiryLabel ? (
          <div>
            <dt>Valid until</dt>
            <dd>{view.expiryLabel}{hoursCopy ? ` · ${hoursCopy}` : ""}</dd>
          </div>
        ) : null}
        <div>
          <dt>Instalments</dt>
          <dd>{diploma.installmentNote}</dd>
        </div>
      </dl>
      {pending ? (
        <button
          aria-busy="true"
          className="button button-submit offer-pay-button is-pending"
          disabled
          type="button"
        >
          {view.payLabel}
        </button>
      ) : (
        <a
          className="button button-submit offer-pay-button"
          data-checkout-destination={diploma.checkoutUrl}
          data-track-id={trackingId}
          href={view.payUrl}
          onClick={onPay}
        >
          {view.payLabel}
          <span aria-hidden="true">↗</span>
        </a>
      )}
      <p className="checkout-supporting-note">
        {ready
          ? "Your code is already in the link. You review the order before paying."
          : "You will be able to review your order before completing payment."}
      </p>
    </article>
  );
}

export function PaySteps() {
  const { view } = useOffer();
  // The code line is only true while a code is expected or applied.
  const firstStep =
    view.phase === "none" ? "Tap Pay." : "Tap Pay. Your code is already applied.";
  return (
    <section className="shell pay-steps" aria-label="How you pay">
      <p className="pay-steps-title">How you pay</p>
      <ol>
        <li><b aria-hidden="true">1</b><span>{firstStep}</span></li>
        <li><b aria-hidden="true">2</b><span>Choose Sympl instalments, card or InstaPay.</span></li>
        <li><b aria-hidden="true">3</b><span>Your seat is confirmed. You get your order confirmation by email.</span></li>
      </ol>
      <p className="pay-talk-first">Prefer to talk first? A Meska advisor will call you.</p>
    </section>
  );
}

export function PayAgain() {
  return (
    <section className="shell pay-again" aria-labelledby="pay-again-title">
      <h2 id="pay-again-title">Ready to take your seat?</h2>
      <OfferPayCard />
    </section>
  );
}

/** Pinned Pay bar on phones. Hidden while an order box is on screen. */
export function StickyPay() {
  const { diploma, view } = useOffer();
  const onPay = usePayClick();
  const [orderBoxVisible, setOrderBoxVisible] = useState(true);
  const pending = view.phase === "pending";
  const trackingId =
    diploma.id === "offline"
      ? siteContent.trackingNames.offlineCheckout
      : siteContent.trackingNames.onlineCheckout;

  useEffect(() => {
    const boxes = Array.from(
      document.querySelectorAll<HTMLElement>(".offer-pay-card"),
    );
    if (boxes.length === 0 || typeof IntersectionObserver === "undefined") {
      const frame = window.requestAnimationFrame(() => setOrderBoxVisible(false));
      return () => window.cancelAnimationFrame(frame);
    }
    const visible = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visible.add(entry.target);
          else visible.delete(entry.target);
        });
        setOrderBoxVisible(visible.size > 0);
      },
      { threshold: [0, 0.15] },
    );
    boxes.forEach((box) => observer.observe(box));
    return () => observer.disconnect();
  }, []);

  if (orderBoxVisible) return null;

  return (
    <div className="sticky-pay" data-offer-state={view.phase}>
      <div className="sticky-pay-copy">
        <small>{diploma.label}</small>
        <strong>{view.payPrice}</strong>
      </div>
      {pending ? (
        <button
          aria-busy="true"
          className="button sticky-pay-button is-pending"
          disabled
          type="button"
        >
          Preparing…
        </button>
      ) : (
        <a
          className="button sticky-pay-button"
          data-checkout-destination={diploma.checkoutUrl}
          data-track-id={trackingId}
          href={view.payUrl}
          onClick={onPay}
        >
          Pay now <span aria-hidden="true">↗</span>
        </a>
      )}
    </div>
  );
}
