import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import ts from "typescript";

// Loads app TypeScript modules with their relative imports (CommonJS via the
// TypeScript compiler), so the real thank-you pay logic is tested.
const root = path.dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
const requireNode = createRequire(import.meta.url);
function loadModule(file, cache = new Map()) {
  if (cache.has(file)) return cache.get(file).exports;
  const loaded = { exports: {} };
  cache.set(file, loaded);
  const source = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const localRequire = (specifier) => {
    if (!specifier.startsWith(".")) return requireNode(specifier);
    const base = path.resolve(path.dirname(file), specifier);
    const resolved = [base, `${base}.ts`, `${base}.tsx`].find(
      (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile(),
    );
    if (!resolved) throw new Error(`Cannot resolve ${specifier} from ${file}`);
    return loadModule(resolved, cache);
  };
  vm.runInNewContext(
    source,
    { module: loaded, exports: loaded.exports, require: localRequire, URL, Intl, Date, Number, Math, Object },
    { filename: file },
  );
  return loaded.exports;
}

const offerPay = loadModule(path.join(root, "app/lib/offerPay.ts"));
const { siteContent } = loadModule(path.join(root, "app/content.ts"));
const {
  buildPayUrl,
  checkoutEventParameters,
  OFFER_CALL_TIMEOUT_MS,
  PAY_UNLOCK_DEADLINE_MS,
  resolvePayView,
  resolveVerifiedOffer,
  shouldKeepPolling,
} = offerPay;

const NOW = Date.parse("2026-12-04T10:00:00Z");
const offline = siteContent.diplomas.offline;
const online = siteContent.diplomas.online;
const plain = (value) => JSON.parse(JSON.stringify(value));

function ready(overrides = {}, offer = {}) {
  return {
    schemaVersion: "1",
    leadVerified: true,
    firstName: "Ahmed",
    diplomaSlug: "offline",
    offerState: "offer_ready",
    offer: {
      discountPercent: 10,
      discountCode: "AHMED10-OF-1A2B",
      expiresAt: "2026-12-04T22:00:00Z",
      ...offer,
    },
    safeMessage: "Your verified private enrollment offer is ready.",
    ...overrides,
  };
}
const pending = {
  schemaVersion: "1",
  leadVerified: true,
  diplomaSlug: "offline",
  offerState: "offer_pending",
  offer: null,
  safeMessage: "pending",
};

test("the pay link carries the code only when the offer is ready and the format matches", () => {
  const view = resolvePayView({
    diploma: offline,
    context: ready(),
    waiting: false,
    unlocked: false,
    now: NOW,
  });
  assert.equal(view.phase, "ready");
  assert.equal(view.code, "AHMED10-OF-1A2B");
  assert.equal(view.percent, 10);
  assert.equal(view.listPrice, "EGP 25,000");
  assert.equal(view.payPrice, "EGP 22,500");
  assert.equal(view.payLabel, "Pay EGP 22,500 — code applied");
  assert.equal(view.hoursLeft, 12);
  assert.equal(view.expiryLabel, "05 Dec 2026, 00:00");
  assert.equal(
    view.payUrl,
    "https://aionline.meska.ai/cart/41453348880430:1?discount=AHMED10-OF-1A2B",
  );

  // Online lead, online offer: 20,000 -> 18,000 on the online variant.
  const onlineView = resolvePayView({
    diploma: online,
    context: ready({ diplomaSlug: "online" }, { discountCode: "SARA10-ON-9F" }),
    waiting: false,
    unlocked: false,
    now: NOW,
  });
  assert.equal(onlineView.payPrice, "EGP 18,000");
  assert.equal(
    onlineView.payUrl,
    "https://aionline.meska.ai/cart/41309075341358:1?discount=SARA10-ON-9F",
  );

  // An offer made for the other format never reaches the link.
  const mismatch = resolvePayView({
    diploma: online,
    context: ready(),
    waiting: false,
    unlocked: false,
    now: NOW,
  });
  assert.equal(mismatch.phase, "none");
  assert.equal(mismatch.code, undefined);
  assert.equal(mismatch.payUrl, "https://aionline.meska.ai/cart/41309075341358:1");
  assert.equal(mismatch.payLabel, "Pay EGP 20,000");
});

test("the price follows the offer's own percent, not a fixed 10%", () => {
  const view = resolvePayView({
    diploma: offline,
    context: ready({}, { discountPercent: 15 }),
    waiting: false,
    unlocked: false,
    now: NOW,
  });
  assert.equal(view.percent, 15);
  assert.equal(view.payPrice, "EGP 21,250");
});

test("no code when the offer is pending, expired, unavailable, unverified or there is no session", () => {
  const noCode = (context, extra = {}) =>
    resolvePayView({
      diploma: offline,
      context,
      waiting: false,
      unlocked: false,
      now: NOW,
      ...extra,
    });

  // Pending and still inside the wait: the button is locked, no link at all.
  const locked = noCode(pending, { waiting: true });
  assert.equal(locked.phase, "pending");
  assert.equal(locked.payUrl, undefined);
  assert.equal(locked.payLabel, "Preparing your code…");
  assert.equal(locked.code, undefined);

  const cases = [
    null, // no session / direct visit / other device
    undefined,
    { ...pending }, // poll window closed while still pending
    ready({ offerState: "expired" }, { discountCode: undefined }),
    ready({ offerState: "unavailable", offer: null }),
    ready({ leadVerified: false }),
    ready({}, { expiresAt: "2026-12-04T09:59:59Z" }), // expired by the clock
    ready({}, { expiresAt: "not a date" }),
    ready({}, { discountCode: "   " }),
    ready({}, { discountCode: undefined }),
    ready({}, { discountPercent: 0 }),
    ready({}, { discountPercent: 140 }),
    ready({}, { discountPercent: "10" }),
    ready({ offer: null }),
  ];
  for (const context of cases) {
    const view = noCode(context);
    assert.equal(view.phase, "none");
    assert.equal(view.code, undefined);
    assert.equal(view.payPrice, "EGP 25,000");
    assert.equal(view.payLabel, "Pay EGP 25,000");
    assert.equal(view.payUrl, "https://aionline.meska.ai/cart/41453348880430:1");
    assert.doesNotMatch(view.payUrl, /discount/);
    assert.equal(resolveVerifiedOffer(context, "offline", NOW), null);
  }
});

test("payment is never blocked: full price when the offer call errors or times out", () => {
  assert.equal(PAY_UNLOCK_DEADLINE_MS, 35_000);
  assert.ok(OFFER_CALL_TIMEOUT_MS < PAY_UNLOCK_DEADLINE_MS);

  // A failed or timed-out call leaves no context and unlocks the button, even
  // though the poll is still running in the background.
  const failed = resolvePayView({
    diploma: offline,
    context: null,
    waiting: true,
    unlocked: true,
    now: NOW,
  });
  assert.equal(failed.phase, "none");
  assert.equal(failed.payUrl, "https://aionline.meska.ai/cart/41453348880430:1");
  assert.equal(failed.payLabel, "Pay EGP 25,000");

  // Still pending after 35 s: unlocked at the list price.
  const slow = resolvePayView({
    diploma: offline,
    context: pending,
    waiting: true,
    unlocked: true,
    now: NOW,
  });
  assert.equal(slow.phase, "none");
  assert.equal(slow.payUrl, "https://aionline.meska.ai/cart/41453348880430:1");

  // The code arrives late (the poll runs to 90 s): the box upgrades by itself.
  const late = resolvePayView({
    diploma: offline,
    context: ready(),
    waiting: true,
    unlocked: true,
    now: NOW,
  });
  assert.equal(late.phase, "ready");
  assert.match(late.payUrl, /\?discount=AHMED10-OF-1A2B$/);

  // Every state except the short locked wait has a working link.
  for (const waiting of [true, false]) {
    for (const unlocked of [true, false]) {
      for (const context of [null, pending, ready(), ready({ offerState: "expired" })]) {
        const view = resolvePayView({ diploma: offline, context, waiting, unlocked, now: NOW });
        if (view.phase === "pending") {
          assert.equal(waiting && !unlocked, true);
        } else {
          assert.match(view.payUrl, /^https:\/\/aionline\.meska\.ai\/cart\/41453348880430:1/);
        }
      }
    }
  }
});

test("the poll keeps trying after a failed call and stops on a final answer", () => {
  // Still being created: ask again.
  assert.equal(shouldKeepPolling({ context: pending, definitive: false, elapsedMs: 0 }), true);
  // Failed call (network, timeout, 502): ask again, the code may still come.
  assert.equal(shouldKeepPolling({ context: null, definitive: false, elapsedMs: 3_000 }), true);
  // No session or advisor context not configured: stop.
  assert.equal(shouldKeepPolling({ context: null, definitive: true, elapsedMs: 0 }), false);
  // Final answers: stop.
  assert.equal(shouldKeepPolling({ context: ready(), definitive: false, elapsedMs: 0 }), false);
  assert.equal(
    shouldKeepPolling({ context: ready({ offerState: "expired" }), definitive: false, elapsedMs: 0 }),
    false,
  );
  assert.equal(
    shouldKeepPolling({ context: ready({ offerState: "unavailable", offer: null }), definitive: false, elapsedMs: 0 }),
    false,
  );
  // The 90 s window closes.
  assert.equal(shouldKeepPolling({ context: pending, definitive: false, elapsedMs: 87_000 }), true);
  assert.equal(shouldKeepPolling({ context: pending, definitive: false, elapsedMs: 87_001 }), false);
  assert.equal(shouldKeepPolling({ context: null, definitive: false, elapsedMs: 90_000 }), false);
});

test("the checkout link keeps the UTM pass-through and never overwrites the code", () => {
  const url = new URL(
    buildPayUrl(offline, "AHMED10-OF-1A2B", {
      utm_source: "facebook",
      utm_campaign: "diploma w18",
      fbclid: "abc",
      discount: "ATTACKER",
    }),
  );
  assert.equal(url.origin + url.pathname, "https://aionline.meska.ai/cart/41453348880430:1");
  assert.equal(url.searchParams.get("discount"), "AHMED10-OF-1A2B");
  assert.equal(url.searchParams.get("utm_source"), "facebook");
  assert.equal(url.searchParams.get("utm_campaign"), "diploma w18");
  assert.equal(url.searchParams.get("fbclid"), "abc");

  const plainUrl = new URL(buildPayUrl(online, null, { utm_source: "qa_test" }));
  assert.equal(plainUrl.searchParams.has("discount"), false);
  assert.equal(plainUrl.searchParams.get("utm_source"), "qa_test");
});

test("InitiateCheckout payload is the one the compare-formats button sent", () => {
  assert.deepEqual(
    plain(checkoutEventParameters(offline, siteContent.trackingNames, "checkout-123")),
    {
      tracking_id: "offline_shopify_checkout",
      variant: "offline",
      value: 25000,
      currency: "EGP",
      content_ids: ["41453348880430"],
      content_type: "product",
      event_id: "checkout-123",
    },
  );
  assert.deepEqual(
    plain(checkoutEventParameters(online, siteContent.trackingNames, "checkout-456")),
    {
      tracking_id: "online_shopify_checkout",
      variant: "online",
      value: 20000,
      currency: "EGP",
      content_ids: ["41309075341358"],
      content_type: "product",
      event_id: "checkout-456",
    },
  );
});

test("every Pay button goes through one click handler and one offer read", () => {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const provider = read("app/components/OfferContext.tsx");
  const card = read("app/components/OfferPayCard.tsx");
  const advisor = read("app/components/DiplomaAdvisor.tsx");
  const thankYou = read("app/components/ThankYouPage.tsx");
  const sections = read("app/components/sections.tsx");

  // One shared read: the offer endpoint and the session endpoint are each
  // fetched in exactly one place, the provider.
  const components = fs
    .readdirSync(path.join(root, "app/components"))
    .map((file) => read(`app/components/${file}`))
    .join("\n");
  assert.equal((components.match(/\/api\/ai-closer\/context/g) ?? []).length, 2); // doc comment + fetch
  assert.equal((components.match(/fetch\("\/api\/ai-closer\/context"/g) ?? []).length, 1);
  assert.equal((components.match(/fetch\("\/api\/chatbase-session"/g) ?? []).length, 1);
  assert.doesNotMatch(advisor, /fetch\("\/api\/(ai-closer\/context|chatbase-session)"/);
  assert.match(advisor, /useOffer\(\)/);
  assert.equal((thankYou.match(/<OfferProvider>/g) ?? []).length, 1);

  // The click: InitiateCheckout with the shared parameters, then Shopify with
  // the code and the UTMs. Tracking can never stop the navigation.
  assert.match(
    provider,
    /trackEvent\(\s*"InitiateCheckout",\s*checkoutEventParameters\(\s*diploma,\s*siteContent\.trackingNames,\s*createEventId\("checkout"\),\s*\),\s*\);/,
  );
  assert.match(
    provider,
    /window\.location\.assign\(buildPayUrl\(diploma, view\.code, attribution\)\)/,
  );
  assert.match(provider, /attribution = captureAttribution\(\)/);
  assert.equal((components.match(/"InitiateCheckout"/g) ?? []).length, 2); // provider + unused CheckoutSection

  // Payment is never blocked: the 35 s unlock has its own timer, a failed
  // offer call and a hanging session check unlock too, and unlocking is sticky.
  assert.match(
    provider,
    /window\.setTimeout\(\(\) => setUnlocked\(true\), PAY_UNLOCK_DEADLINE_MS\)/,
  );
  assert.match(provider, /\} else \{[\s\S]{0,120}setUnlocked\(true\);\s*setOfferCallFailed\(true\);/);
  assert.match(provider, /window\.setTimeout\(\(\) => call\.abort\(\), OFFER_CALL_TIMEOUT_MS\)/);
  assert.match(provider, /setSessionResolved\(true\);\s*\}, OFFER_CALL_TIMEOUT_MS\)/);
  assert.equal((provider.match(/setUnlocked\(/g) ?? []).length, 2);
  assert.doesNotMatch(provider, /setUnlocked\(false\)/);
  assert.match(advisor, /offerCallFailed \|\|/);

  // Order box, repeated box and pinned bar all use that handler.
  assert.equal((card.match(/onClick=\{onPay\}/g) ?? []).length, 2); // OfferPayCard (rendered twice) + StickyPay
  assert.equal((card.match(/const onPay = usePayClick\(\);/g) ?? []).length, 2);
  assert.match(card, /beginCheckout\(\);/);
  assert.match(thankYou, /<OfferPayCard id="pay" \/>/);
  assert.match(card, /function PayAgain\(\)[\s\S]*?<OfferPayCard \/>/);
  assert.match(thankYou, /<StickyPay \/>/);

  // The thank-you header keeps header_choose_diploma / PricingView on #pay.
  assert.match(sections, /const opensPricing = ctaHref === "#checkout" \|\| ctaHref === "#pay";/);
  assert.match(sections, /opensPricing \? "PricingView" : "CTAOpenForm"/);
  assert.match(card, /<SiteHeader ctaHref="#pay" ctaLabel=\{label\} \/>/);

  // No hard-coded percent in the thank-you copy.
  assert.doesNotMatch(card, /10%/);
  assert.equal(siteContent.leadOffer.discountPercent, 10);

  // No format switch on the thank-you page.
  assert.doesNotMatch(thankYou + card, /FormatToggle|Prefer online|selectFormat/);
});
