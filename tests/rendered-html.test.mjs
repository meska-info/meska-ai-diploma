import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

async function render(pathname = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${pathname}`, {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the diploma landing page", async () => {
  const response = await render("/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<html lang="en">/i);
  assert.match(html, /<title>AI Co-Pilot Diploma \| Meska AI<\/title>/i);
  assert.match(html, /Meska AI Diploma/i);
  assert.match(html, /Build an/i);
  assert.match(html, /AI solution/i);
  assert.match(html, /to a real business problem in 8 weeks/i);
  assert.match(
    html,
    /Learn AI to solve real business challenges, unlock new opportunities, and build practical solutions alongside managers, CEOs, founders, mentors, trainers, and subject-matter experts/i,
  );
  assert.match(html, /Why We Built the Diploma/i);
  assert.match(html, /Interested\? Get your enrolment options\./i);
  assert.match(html, /No payment is taken on this form\./i);
  assert.match(
    html,
    /Share your details and a Meska advisor will contact you\. Ready now\? You can also enrol on your own right after\./i,
  );
  assert.match(html, /How would you prefer to pay\?/i);
  assert.match(html, /Get details &amp; pricing/i);
  assert.match(html, /data-track-id="header_start_application"/i);
  // The old lead-form wording is gone.
  assert.doesNotMatch(
    html,
    /Talk with a Meska Advisor|Enquiry only|eligibility review|Start Application|Speak with a Meska Advisor|Payment readiness|Submit Enquiry|selection criteria|submitting the application/i,
  );
  assert.match(html, /name="fullName"/i);
  assert.match(html, /type="hidden" name="diploma" value="offline"/i);
  assert.doesNotMatch(html, /<select[^>]+name="diploma"/i);
  assert.match(html, /role="tablist" aria-label="Diploma format"/i);
  assert.match(html, /See my options/i);
  assert.match(html, /Payment preference/i);
  assert.match(html, /name="linkedinUrl"/i);
  assert.match(html, /name="yearsExperience"/i);
  assert.match(html, /name="paymentPreference"/i);
  assert.match(html, /name="startTiming"/i);
  assert.match(html, /Wave 18/i);
  assert.match(html, /26 December 2026/i);
  assert.match(html, /Every Saturday from 11 AM to 4 PM/i);
  assert.doesNotMatch(html, /name="job"|name="company"|name="website"/i);
  assert.match(html, /5 interest-free payments via Sympl\./i);
  assert.doesNotMatch(html, /class="price-benefits"|>Included</i);
  assert.doesNotMatch(html, /Request Diploma Details|View everything included/i);
  assert.match(html, /Explore the complete curriculum/i);
  assert.match(html, /Explore All Sessions/i);
  assert.match(
    html,
    /<video[^>]+autoplay=""[^>]+playsinline=""[^>]+src="\/media\/videos\/original\/meska-ai-diploma-main-video\.mp4"/i,
  );
  assert.doesNotMatch(html, /<video[^>]+muted/i);
  assert.match(
    html,
    /Professionals from Egypt’s Leading Corporations Learn AI with Meska/i,
  );
  assert.match(
    html,
    /\/media\/images\/optimized\/testimonial-ali-elsheikh\.webp/i,
  );
  assert.match(html, /\/media\/logos\/monochrome\/sodic\.png/i);
  assert.match(html, /\/media\/brand\/original\/meska-2026-logo\.png/i);
  assert.match(html, /<details class="curriculum-disclosure">/i);
  assert.match(html, /Graduation project/i);
  assert.doesNotMatch(html, /<dt>Schedule<\/dt>/i);
  assert.equal((html.match(/class="organization-logo"/g) ?? []).length, 32);
  assert.equal((html.match(/class="logo-sequence"/g) ?? []).length, 2);
  assert.match(html, /class="logo-sequence" aria-hidden="true"/i);
  assert.doesNotMatch(html, /Main diploma video.*Media placeholder/is);
  assert.doesNotMatch(html, /One form\. One clear next step\./i);
  assert.doesNotMatch(html, /final_interest_form/i);
  assert.doesNotMatch(html, /hero-art|Course details/i);
  assert.doesNotMatch(html, /www\.chatbase\.co\/embed\.min\.js/i);
  assert.doesNotMatch(html, /lui2mOdc0S4TJNx3RrGqi/i);
});

test("server-renders the thank-you order page", async () => {
  const response = await render("/thank-you?diploma=online");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>Free AI Agent Guide \| Meska AI<\/title>/i);
  // Before the browser has read the lead's session the page waits for the code:
  // the Pay button is locked and carries no link yet.
  assert.match(html, /Thank you\. We’re preparing your 10% code\./i);
  assert.match(html, /It takes a few seconds\. This box updates by itself\./i);
  assert.equal((html.match(/class="offer-pay-card"/g) ?? []).length, 2);
  assert.equal((html.match(/data-offer-state="pending"/g) ?? []).length, 2);
  assert.equal((html.match(/<article[^>]+id="pay"/g) ?? []).length, 1);
  assert.match(html, /Preparing your code…/i);
  assert.doesNotMatch(html, /<a[^>]+offer-pay-button[^>]+href=/i);
  assert.doesNotMatch(html, /discount=/i);
  assert.match(html, /Creating your code…/i);
  assert.match(html, /5 interest-free payments via Sympl\./i);
  assert.match(html, /How you pay/i);
  assert.match(html, /Tap Pay\. Your code is already applied\./i);
  assert.match(html, /Choose Sympl instalments, card or InstaPay\./i);
  assert.match(
    html,
    /Your seat is confirmed\. You get your order confirmation by email\./i,
  );
  assert.match(html, /Prefer to talk first\? A Meska advisor will call you\./i);
  assert.match(html, /Ready to take your seat\?/i);
  // The FAQ lives on this page: new wording, old wording gone.
  assert.match(html, /Does submitting the form charge me\?/i);
  assert.match(html, /After you submit, you see your enrolment options and can enrol on your own\./i);
  assert.match(html, /Who is the diploma best suited to\?/i);
  assert.match(html, /What are the eligibility requirements\?/i);
  assert.doesNotMatch(html, /selection criteria|submitting the application/i);
  // Header button: points at the order box and keeps its tracking id.
  assert.match(
    html,
    /<a[^>]+href="#pay"[^>]+data-track-id="header_choose_diploma"|<a[^>]+data-track-id="header_choose_diploma"[^>]+href="#pay"/i,
  );
  assert.match(html, /Pay with 10% off/i);
  // Removed on purpose: the wait copy, the blue advisor box, compare-formats.
  assert.doesNotMatch(
    html,
    /A Meska advisor will review your information and contact you shortly/i,
  );
  assert.doesNotMatch(html, /While you wait|Compare diploma formats/i);
  assert.doesNotMatch(html, /class="diploma-advisor"|Open advisor|Talk through your next step/i);
  assert.doesNotMatch(html, /One outcome\. Two practical ways to get there\./i);
  assert.doesNotMatch(html, /role="tablist" aria-label="Diploma format"/i);
  assert.doesNotMatch(html, /class="checkout-card checkout-card-unified"/i);
  // Kept: the three video sections and every other section.
  assert.match(html, /Pre-diploma session/i);
  assert.match(html, /See how we build AI Agents for real business problems/i);
  assert.match(html, /class="section free-guide-section shell"/i);
  assert.match(html, /class="section graduation-story shell"/i);
  assert.match(html, /class="section snippets-section"/i);
  assert.match(html, /class="section syllabus-section"/i);
  assert.match(html, /class="section instructor-section shell"/i);
  assert.match(html, /class="section video-testimonials-section"/i);
  assert.match(html, /class="section faq-section shell"/i);
  assert.match(html, /Step inside the diploma and see for yourself\./i);
  assert.doesNotMatch(html, /From AI skills to measurable business value\./i);
  assert.equal((html.match(/<iframe[^>]+cloudflare-stream-player/g) ?? []).length, 20);
  assert.doesNotMatch(html, /<video\b/i);
  assert.match(html, /Step inside the diploma and see for yourself\./i);
  assert.match(html, /See how other professionals experienced the journey\./i);
  assert.match(html, /Omar El Monayar/i);
  assert.doesNotMatch(html, /Ahmed Mostafa/i);
  assert.match(html, /Clear answers before you decide/i);
  assert.match(html, /Sessions are primarily delivered in Arabic/i);
  assert.match(html, /accepted only before 25% of the diploma has been completed/i);
  assert.match(html, /approximately 15 hours per week/i);
  assert.match(html, /name="robots" content="noindex, nofollow"/i);
});

test("keeps reduced-motion, checkout, and video contracts centralized", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const content = readFileSync(new URL("../app/content.ts", import.meta.url), "utf8");
  const sections = readFileSync(
    new URL("../app/components/sections.tsx", import.meta.url),
    "utf8",
  );
  const thankYouPage = readFileSync(
    new URL("../app/components/ThankYouPage.tsx", import.meta.url),
    "utf8",
  );
  const diplomaAdvisor = readFileSync(
    new URL("../app/components/DiplomaAdvisor.tsx", import.meta.url),
    "utf8",
  );
  const chatbaseWidget = readFileSync(
    new URL("../app/components/ChatbaseWidget.tsx", import.meta.url),
    "utf8",
  );
  const chatbase = readFileSync(
    new URL("../app/lib/chatbase.ts", import.meta.url),
    "utf8",
  );
  const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  const apiRoute = readFileSync(
    new URL("../app/api/leads/route.ts", import.meta.url),
    "utf8",
  );
  const streamVideo = readFileSync(
    new URL("../app/components/CloudflareStreamVideo.tsx", import.meta.url),
    "utf8",
  );
  const googleSheets = readFileSync(
    new URL("../app/lib/googleSheets.ts", import.meta.url),
    "utf8",
  );
  const leadAutomation = readFileSync(
    new URL("../app/lib/leadAutomation.ts", import.meta.url),
    "utf8",
  );

  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.logo-rail-track[\s\S]*animation:\s*none/i);
  assert.match(css, /\.logo-sequence\[aria-hidden="true"\][\s\S]*display:\s*none/i);
  assert.match(css, /--blue:\s*#021f94/i);
  assert.match(css, /--blue-bright:\s*#f54f1b/i);
  assert.equal(
    (content.match(/https:\/\/aionline\.meska\.ai\/cart\/\d+:1/g) ?? []).length,
    2,
  );
  assert.equal((content.match(/checkoutUrl:/g) ?? []).length, 3);
  assert.equal((content.match(/inside_diploma_video_\d{2}/g) ?? []).length, 9);
  assert.equal((content.match(/leadDestination: null,/g) ?? []).length, 2);
  assert.equal((content.match(/See my options/g) ?? []).length, 2);
  // Landing tracking ids keep their names; only the visible labels changed.
  assert.match(content, /stickyCta: "sticky_start_application"/);
  assert.match(content, /primaryForm: "primary_interest_form"/);
  assert.match(content, /modalForm: "modal_interest_form"/);
  assert.match(sections, /data-track-id=\{siteContent\.trackingNames\.stickyCta\}/);
  assert.match(sections, /Get details &amp; pricing <span aria-hidden="true">↗<\/span>/);
  assert.match(sections, /trackEvent\("FormStart"/);
  assert.match(sections, /trackEvent\("FormError"/);
  assert.doesNotMatch(content, /Submit Enquiry/);
  assert.match(content, /Wave 18/);
  assert.match(content, /26 December 2026/);
  assert.match(content, /Every Saturday from 11 AM to 4 PM/);
  assert.match(content, /Wave 14/);
  assert.match(content, /27 December 2026/);
  assert.match(content, /Every Sunday from 7 PM to 11 PM/);
  // Programme facts come from app/content.ts only (see lead-route-content test).
  assert.match(apiRoute, /resolveProgrammeContext\(\s*siteContent\.diplomas/);
  assert.doesNotMatch(apiRoute, /Wave 1\d|November 2026/);
  assert.equal((content.match(/5 interest-free payments via Sympl\./g) ?? []).length, 2);
  assert.match(sections, /CloudflareStreamVideo/);
  assert.match(sections, /videoId=\{video\.streamId\}/);
  assert.match(sections, /trackEvent\(\s*"FormSubmit"/);
  assert.match(sections, /trackEvent\("CapabilitySelect"/);
  const tracking = readFileSync(
    new URL("../app/lib/tracking.ts", import.meta.url),
    "utf8",
  );
  const metaPixel = readFileSync(
    new URL("../app/components/MetaPixel.tsx", import.meta.url),
    "utf8",
  );
  assert.match(tracking, /META_PIXEL_ID = "1982493002344234"/);
  assert.match(tracking, /window\.location\.hostname === "diploma\.meska\.ai"/);
  assert.match(tracking, /"ViewContent",\s*"Lead",\s*"InitiateCheckout"/s);
  assert.match(tracking, /standardMetaEvents\.has\(event\) \? "track" : "trackCustom"/);
  assert.match(tracking, /pageviews\.at\(-1\) === pathname/);
  assert.match(tracking, /export function readSessionValue/);
  assert.match(tracking, /export function writeSessionValue/);
  assert.match(sections, /window\.name = `meska-pending-lead:/);
  assert.match(sections, /contentId: shopifyVariantId\(selected\.checkoutUrl\)/);
  assert.match(sections, /content_ids: contentId \? \[contentId\] : undefined/);
  assert.match(sections, /\.\.\.metaProductFields\(selected\)/);
  assert.match(sections, /readSessionValue\("meska-pending-lead"\)/);
  assert.match(sections, /name="companyWebsite"[\s\S]*readOnly[\s\S]*type="hidden"[\s\S]*value=""/);
  assert.match(sections, /\[Meska lead\] Submission rejected/);
  assert.doesNotMatch(apiRoute, /leadMagnet !== "free-ai-agent-guide" \|\|[\s\S]{0,40}honeypot/);
  assert.match(apiRoute, /code: "honeypot_autofill_ignored"/);
  assert.match(sections, /className="is-portrait"[\s\S]*loading="eager"/);
  assert.match(sections, /image\.complete/);
  assert.match(sections, /image\.addEventListener\("error", settle/);
  assert.match(sections, /element\.muted = false/);
  assert.match(sections, /element\.defaultMuted = false/);
  assert.match(sections, /element\.volume = 1/);
  assert.match(sections, /element\.play\(\)\.catch/);
  assert.match(sections, /error instanceof DOMException/);
  assert.match(sections, /document\.addEventListener\("pointerdown", playWithSound/);
  assert.doesNotMatch(sections, /element\.muted = true/);
  assert.match(streamVideo, /player\.muted = false/);
  assert.match(streamVideo, /player\.volume = 1/);
  assert.match(streamVideo, /player\.play\(\)\.catch/);
  assert.match(streamVideo, /autoplay_with_sound_blocked/);
  assert.doesNotMatch(streamVideo, /player\.muted = true/);
  assert.doesNotMatch(streamVideo, /enableAudio/);
  assert.match(apiRoute, /after\(async \(\) =>/);
  assert.match(apiRoute, /runSheetSync\(supabase, persistedLead, vercelOidcToken\)/);
  assert.match(apiRoute, /runAutomation\(supabase, persistedLead\)/);
  assert.match(apiRoute, /runConversion\(supabase, persistedLead\)/);
  assert.match(apiRoute, /Promise\.allSettled/);
  assert.match(apiRoute, /status:\s*201/);
  assert.match(apiRoute, /x-vercel-oidc-token/);
  assert.match(leadAutomation, /N8N_LEAD_WEBHOOK_URL/);
  assert.match(leadAutomation, /N8N_LEAD_WEBHOOK_SECRET/);
  assert.match(leadAutomation, /"X-Meska-Webhook-Secret"/);
  assert.doesNotMatch(leadAutomation, /NEXT_PUBLIC_/);
  assert.match(googleSheets, /GCP_SERVICE_ACCOUNT_EMAIL/);
  assert.match(googleSheets, /sts\.googleapis\.com\/v1\/token/);
  assert.match(googleSheets, /iamcredentials\.googleapis\.com/);
  assert.match(googleSheets, /requestIds\.includes\(lead\.request_id\)/);
  assert.match(googleSheets, /diploma === "offline"/);
  assert.match(thankYouPage, /function FloatingCheckoutCTA/);
  assert.match(thankYouPage, /new IntersectionObserver/);
  assert.match(thankYouPage, /checkoutCard\.getBoundingClientRect\(\)\.top/);
  assert.match(thankYouPage, /tracking_id: "floating_choose_diploma"/);
  assert.doesNotMatch(thankYouPage, /<CheckoutSection|#checkout/);
  assert.match(thankYouPage, /<FreeGuideSection \/>/);
  assert.match(thankYouPage, /<GraduationStory \/>/);
  assert.match(thankYouPage, /<SnippetsCarousel \/>/);
  assert.match(thankYouPage, /<SyllabusSection /);
  assert.match(thankYouPage, /<InstructorSection \/>/);
  assert.match(thankYouPage, /<VideoTestimonialsSection context="thank_you" \/>/);
  assert.match(thankYouPage, /<FAQSection \/>\s*<PayAgain \/>/);
  assert.match(thankYouPage, /<DiplomaAdvisor \/>/);
  assert.match(thankYouPage, /window\.scrollTo\(\{/);
  assert.match(thankYouPage, /headerCtaVisible \|\| checkoutCardVisible/);
  assert.match(metaPixel, /script\.id = "meska-meta-pixel"/);
  assert.match(metaPixel, /if \(!isProductionTrackingHost\(\)\) return;/);
  assert.match(layout, /process\.env\.VERCEL_ENV === "production"/);
  assert.match(metaPixel, /connect\.facebook\.net\/en_US\/fbevents\.js/);
  assert.match(metaPixel, /initializeMetaPixel\(\)/);
  assert.match(metaPixel, /trackMetaPageView\(pathname\)/);
  assert.match(layout, /<ChatbaseWidget \/>/);
  assert.doesNotMatch(layout, /chatbase\.co|lui2mOdc0S4TJNx3RrGqi|dangerouslySetInnerHTML/);
  assert.equal((chatbase.match(/https:\/\/www\.chatbase\.co\/embed\.min\.js/g) ?? []).length, 2);
  assert.equal((chatbase.match(/lui2mOdc0S4TJNx3RrGqi/g) ?? []).length, 2);
  assert.match(chatbaseWidget, /usePathname\(\)/);
  assert.match(chatbaseWidget, /if \(!isChatbaseRoute\(pathname\)\)/);
  assert.match(chatbaseWidget, /new MutationObserver\(observeEmbedScript\)/);
  assert.match(chatbaseWidget, /bootstrapScript\.textContent = CHATBASE_EMBED_SCRIPT/);
  assert.match(chatbaseWidget, /document\.body\.appendChild\(bootstrapScript\)/);
  assert.match(chatbaseWidget, /document\.getElementById\(CHATBASE_AGENT_ID\)\?\.remove\(\)/);
  assert.match(chatbaseWidget, /delete window\.chatbase/);
  assert.match(diplomaAdvisor, /chatbase\.open\(\)/);
  assert.match(diplomaAdvisor, /markAdvisorOpenState\("automatic"\)/);
  // The advisor is headless now: chat logic only, no blue box.
  assert.match(diplomaAdvisor, /return null;\s*\}\s*$/);
  assert.doesNotMatch(diplomaAdvisor, /className="diploma-advisor"|<aside/);
  assert.doesNotMatch(diplomaAdvisor, /trackEvent|fbq|LeadThankYouView/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.offer-pay-loading i\s*\{\s*animation:\s*none;/i);
  assert.match(css, /html\[data-chatbase-status="ready"\] \.sticky-pay\s*\{\s*padding-right:\s*88px;/i);
  assert.match(css, /\.offer-pay-rows code\s*\{[\s\S]*?overflow-wrap:\s*anywhere;/i);
  assert.match(css, /html\[data-chatbase-status="ready"\] \.floating-checkout-cta/);
  assert.match(sections, /name="diploma" type="hidden" value=\{selectedId\}/);
  assert.doesNotMatch(sections, /className="price-benefits"/);
  assert.doesNotMatch(sections, /<select[\s\S]{0,200}name="diploma"/);
  assert.match(
    css,
    /\.skills-session-map\s*\{[\s\S]*?display:\s*inline-flex;[\s\S]*?width:\s*fit-content;[\s\S]*?padding:\s*10px 16px;[\s\S]*?white-space:\s*nowrap;/i,
  );
  assert.doesNotMatch(css, /\.skills-value-panel\s*\{[^}]*min-height:\s*100%/i);
});
