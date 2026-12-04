"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { siteContent } from "../content";
import {
  ADVISOR_AUTO_OPEN_DEADLINE_MS,
  ADVISOR_AUTO_OPEN_DELAY_MS,
  buildVerifiedAdvisorMessages,
  redactSalesText,
} from "../lib/aiCloser";
import {
  configureAdvisorWelcome,
  CHATBASE_STATUS_EVENT,
  type ChatbaseUserMessageEvent,
  type ChatbaseStatus,
  getAdvisorOpenState,
  getChatbaseApi,
  getChatbaseStatus,
  isChatbaseInitialized,
  markAdvisorOpenState,
  setChatbaseStatus,
  shouldAutoOpenAdvisor,
} from "../lib/chatbase";
import { useOffer } from "./OfferContext";

const USER_MESSAGE_STARTED_KEY = "meska_chatbase_user_message_started_v1";
const IDENTIFY_POLL_INTERVAL_MS = 100;
const IDENTIFY_MAX_ATTEMPTS = 50;

function createChatEventId() {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `chat-${random}`;
}

/**
 * Headless chat logic of the thank-you page: Chatbase identify, the welcome
 * with the lead's code, the auto-open timer and the sales events. It renders
 * nothing; the visitor opens the chat from the Chatbase bubble.
 *
 * The secure session and the verified offer come from OfferProvider, which the
 * order box shares, so the offer is read once per poll for the whole page.
 */
export function DiplomaAdvisor() {
  const {
    browserContext,
    contextResolved,
    sessionIdentity,
    sessionResolved,
    verifiedContext: sharedContext,
    offerSettled,
    offerCallFailed,
  } = useOffer();
  const [status, setStatus] = useState<ChatbaseStatus>("loading");
  // The chat is personalized only for the lead who submitted in this browser
  // tab, and only when the secure session is for the same format.
  const identity =
    browserContext && sessionIdentity?.diplomaSlug === browserContext.diplomaSlug
      ? sessionIdentity
      : null;
  const verifiedContext = identity ? sharedContext : null;
  const [identityReady, setIdentityReady] = useState(false);
  const [identifySettled, setIdentifySettled] = useState(false);
  // Personalization is "settled" once the verified offer is known, or once we
  // know it will never arrive. The auto-open must never wait on it forever.
  const personalizationSettled =
    identifySettled ||
    offerSettled ||
    // As before: a failed offer call ends the chat's wait for the code.
    offerCallFailed ||
    (contextResolved && sessionResolved && !identity);
  const [autoOpenDeadlineReached, setAutoOpenDeadlineReached] = useState(false);
  const [autoOpenDelayReached, setAutoOpenDelayReached] = useState(false);
  const openedThisMount = useRef(false);
  const identifiedToken = useRef<string | null>(null);
  const userMessageStarted = useRef(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setStatus(getChatbaseStatus());
    });

    const handleStatus = (event: Event) => {
      const detail = (event as CustomEvent<{ status?: ChatbaseStatus }>).detail;
      if (
        detail?.status === "loading" ||
        detail?.status === "ready" ||
        detail?.status === "unavailable"
      ) {
        setStatus(detail.status);
      }
    };
    window.addEventListener(CHATBASE_STATUS_EVENT, handleStatus);
    return () => {
      active = false;
      window.removeEventListener(CHATBASE_STATUS_EVENT, handleStatus);
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setAutoOpenDeadlineReached(true),
      ADVISOR_AUTO_OPEN_DEADLINE_MS,
    );
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setAutoOpenDelayReached(true),
      ADVISOR_AUTO_OPEN_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (
      status !== "ready" ||
      !identity ||
      identifiedToken.current === identity.token
    ) {
      return;
    }
    let active = true;
    let timer = 0;
    let attempts = 0;
    const identifyWhenInitialized = () => {
      if (!active) return;
      if (!isChatbaseInitialized()) {
        attempts += 1;
        if (attempts < IDENTIFY_MAX_ATTEMPTS) {
          timer = window.setTimeout(
            identifyWhenInitialized,
            IDENTIFY_POLL_INTERVAL_MS,
          );
        } else {
          setIdentifySettled(true);
        }
        return;
      }
      const chatbase = getChatbaseApi();
      if (!chatbase) {
        setIdentifySettled(true);
        return;
      }
      try {
        chatbase("identify", {
          token: identity.token,
          name: identity.firstName,
        });
        identifiedToken.current = identity.token;
        setIdentityReady(true);
      } catch {
        // Identification failure must never break the Thank You page.
        setIdentifySettled(true);
      }
    };
    identifyWhenInitialized();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [identity, status]);

  const initialMessages = useMemo(() => {
    const diplomaSlug = identity?.diplomaSlug ?? browserContext?.diplomaSlug;
    return buildVerifiedAdvisorMessages(verifiedContext, {
      firstName: identity?.firstName ?? browserContext?.firstName,
      diplomaSlug,
      currentOffer: diplomaSlug ? siteContent.diplomas[diplomaSlug] : undefined,
      applicationReceived: Boolean(browserContext),
    });
  }, [browserContext, identity, verifiedContext]);

  // Declared before the auto-open effect so the widget always carries the best
  // available copy by the time it is opened. It waits on the same deadline as
  // the auto-open, so the widget never opens on the generic dashboard welcome
  // that does not know the visitor's format.
  useEffect(() => {
    if (
      status !== "ready" || !contextResolved ||
      (browserContext && !personalizationSettled && !autoOpenDeadlineReached)
    ) return;
    let active = true;
    let timer = 0;
    const configureWhenInitialized = () => {
      if (!active) return;
      if (!isChatbaseInitialized()) {
        timer = window.setTimeout(configureWhenInitialized, IDENTIFY_POLL_INTERVAL_MS);
        return;
      }
      const chatbase = getChatbaseApi();
      if (!chatbase) return;
      try {
        configureAdvisorWelcome(chatbase, browserContext?.leadId ?? null, initialMessages);
      } catch {
        // Keep the normal launcher available without personalized context.
      }
    };
    configureWhenInitialized();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    autoOpenDeadlineReached,
    browserContext,
    contextResolved,
    initialMessages,
    personalizationSettled,
    status,
  ]);

  useEffect(() => {
    if (!identityReady) return;
    const chatbase = getChatbaseApi();
    if (!chatbase) return;
    try {
      userMessageStarted.current =
        window.sessionStorage.getItem(USER_MESSAGE_STARTED_KEY) === "1";
    } catch {
      userMessageStarted.current = false;
    }

    const handleUserMessage = (event: ChatbaseUserMessageEvent) => {
      const content = event?.data?.content;
      if (
        event?.type !== "user-message" ||
        typeof content !== "string" ||
        !content.trim()
      ) {
        return;
      }
      const eventType = userMessageStarted.current
        ? "chat_message"
        : "chat_started";
      userMessageStarted.current = true;
      try {
        window.sessionStorage.setItem(USER_MESSAGE_STARTED_KEY, "1");
      } catch {
        // The in-memory guard still prevents duplicate chat_started events.
      }
      void fetch("/api/ai-closer/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          event: eventType,
          eventId: createChatEventId(),
          occurredAt: new Date().toISOString(),
          // Contact details a visitor retypes in chat are masked before they
          // ever leave the browser.
          summary: redactSalesText(content),
        }),
      }).catch(() => {
        // Sales-event delivery must not interrupt the conversation.
      });
    };

    try {
      chatbase.addEventListener("user-message", handleUserMessage);
    } catch {
      return;
    }
    return () => {
      try {
        chatbase.removeEventListener("user-message", handleUserMessage);
      } catch {
        // The widget may already have been removed during route cleanup.
      }
    };
  }, [identityReady]);

  // Nothing to personalize, or a widget that never loaded, counts as settled
  // too: the auto-open must not stall waiting on data that cannot arrive.
  const personalizationResolved =
    personalizationSettled ||
    status === "unavailable" ||
    (contextResolved && !browserContext);

  useEffect(() => {
    if (!contextResolved || !autoOpenDelayReached) return;
    if (
      !shouldAutoOpenAdvisor({
        status,
        hasContext:
          Boolean(browserContext) &&
          (personalizationResolved || autoOpenDeadlineReached),
        openedThisMount: openedThisMount.current,
        storedOpenState: getAdvisorOpenState(),
      })
    ) {
      return;
    }

    try {
      const chatbase = getChatbaseApi();
      if (!chatbase) return;
      chatbase.open();
      openedThisMount.current = true;
      markAdvisorOpenState("automatic");
    } catch {
      setChatbaseStatus("unavailable");
    }
  }, [
    autoOpenDeadlineReached,
    autoOpenDelayReached,
    browserContext,
    contextResolved,
    personalizationResolved,
    status,
  ]);

  return null;
}
