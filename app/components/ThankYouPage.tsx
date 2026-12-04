"use client";

import { useEffect, useState } from "react";
import { trackEvent } from "../lib/tracking";
import { DiplomaAdvisor } from "./DiplomaAdvisor";
import { OfferProvider } from "./OfferContext";
import {
  OfferHeading,
  OfferPayCard,
  PayAgain,
  PaySteps,
  StickyPay,
  ThankYouHeader,
} from "./OfferPayCard";

import {
  FAQSection,
  FreeGuideSection,
  GraduationStory,
  InstructorSection,
  SiteFooter,
  SnippetsCarousel,
  SyllabusSection,
  ThankYouLeadTracker,
  VideoTestimonialsSection,
} from "./sections";

function FloatingCheckoutCTA() {
  const [headerCtaVisible, setHeaderCtaVisible] = useState(true);
  const [checkoutCardVisible, setCheckoutCardVisible] = useState(false);

  useEffect(() => {
    const headerCta = document.querySelector<HTMLElement>(
      '[data-track-id="header_choose_diploma"]',
    );
    // Both order boxes (first screen and after the FAQ) hide the button.
    const checkoutCards = Array.from(
      document.querySelectorAll<HTMLElement>(".offer-pay-card"),
    );
    if (!headerCta || checkoutCards.length === 0) return;

    const observeVisibility = (
      node: HTMLElement,
      update: (visible: boolean) => void,
    ) => {
      const observer = new IntersectionObserver(
        ([entry]) => update(entry.isIntersecting && entry.intersectionRatio >= 0.15),
        { threshold: [0, 0.15, 0.5] },
      );
      observer.observe(node);
      return observer;
    };

    const headerObserver = observeVisibility(headerCta, setHeaderCtaVisible);
    const visibleCards = new Set<HTMLElement>();
    const checkoutObservers = checkoutCards.map((card) =>
      observeVisibility(card, (visible) => {
        if (visible) visibleCards.add(card);
        else visibleCards.delete(card);
        setCheckoutCardVisible(visibleCards.size > 0);
      }),
    );
    return () => {
      headerObserver.disconnect();
      checkoutObservers.forEach((observer) => observer.disconnect());
    };
  }, []);

  if (headerCtaVisible || checkoutCardVisible) return null;

  return (
    <div className="floating-checkout-cta">
      <button
        aria-controls="pay"
        className="button"
        data-track-id="floating_choose_diploma"
        onClick={() => {
          trackEvent("PricingView", {
            tracking_id: "floating_choose_diploma",
            cta_location: "floating",
          });
          const checkoutCard = document.querySelector<HTMLElement>("#pay");
          if (!checkoutCard) return;
          const header = document.querySelector<HTMLElement>(".site-header");
          const headerPosition = header
            ? window.getComputedStyle(header).position
            : "static";
          const headerOffset =
            header && (headerPosition === "fixed" || headerPosition === "sticky")
              ? header.getBoundingClientRect().height + 12
              : 0;
          const top =
            window.scrollY + checkoutCard.getBoundingClientRect().top - headerOffset;
          window.scrollTo({
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
              ? "auto"
              : "smooth",
            top,
          });
        }}
        type="button"
      >
        Pay now <span aria-hidden="true">↗</span>
      </button>
    </div>
  );
}

export function ThankYouPage() {
  return (
    <OfferProvider>
      <main id="top" className="thank-you-page">
        <ThankYouLeadTracker />
        <ThankYouHeader />

        <section className="thank-confirmation shell" aria-labelledby="thank-confirmation-title">
          <div className="thank-confirmation-main">
            <OfferHeading />
          </div>
          <OfferPayCard id="pay" />
        </section>
        <PaySteps />
        {/* Chat logic only (identify, welcome with the code, auto-open, sales events). */}
        <DiplomaAdvisor />
        <FreeGuideSection />
        <SyllabusSection description="Each session supports the next stage of an eight-week journey from practical AI foundations to a working, real-world build." />
        <GraduationStory />
        <SnippetsCarousel />
        <InstructorSection />
        <VideoTestimonialsSection context="thank_you" />
        <FAQSection />
        <PayAgain />
        <SiteFooter light />
        <FloatingCheckoutCTA />
        <StickyPay />
      </main>
    </OfferProvider>
  );
}
