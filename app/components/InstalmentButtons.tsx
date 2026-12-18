"use client";

import { trackEvent } from "../lib/tracking";

const CONVERT_ORIGIN = "https://convert.meska.ai";

type Provider = "sympl" | "instapay";

/**
 * The two instalment options under the full-payment button. Each opens the
 * course's guide on convert.meska.ai, which carries its own permanent 10% code.
 */
export function InstalmentButtons({ convertPath }: { convertPath: string }) {
  const href = (provider: Provider) =>
    `${CONVERT_ORIGIN}/${convertPath}?tab=${provider}`;
  const onSelect = (provider: Provider) => () =>
    trackEvent("PayOptionSelect", { provider, destination: convertPath });

  return (
    <>
      <a
        className="button pay-option pay-option-sympl"
        data-track-id="thank_you_pay_sympl"
        href={href("sympl")}
        onClick={onSelect("sympl")}
      >
        <span className="pay-option-label">
          Pay in 5 instalments with
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny static logo */}
          <img alt="Sympl" height={18} src="/media/brand/sympl-white.png" width={54} />
        </span>
        <span aria-hidden="true">↗</span>
      </a>
      <a
        className="button pay-option pay-option-instapay"
        data-track-id="thank_you_pay_instapay"
        href={href("instapay")}
        onClick={onSelect("instapay")}
      >
        <span className="pay-option-label is-stacked">
          Pay in 2 simple instalments with Meska
          {/* eslint-disable-next-line @next/next/no-img-element -- tiny static logo */}
          <img alt="via InstaPay" height={13} src="/media/brand/instapay-white.png" width={106} />
        </span>
        <span aria-hidden="true">↗</span>
      </a>
    </>
  );
}
