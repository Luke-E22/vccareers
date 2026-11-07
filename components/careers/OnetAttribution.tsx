import { ONET_ATTRIBUTION } from "./format";

/** The O*NET CC BY 4.0 credit line for modified data (data/sources/README.md), as a caption. */
export function OnetAttribution({ className = "" }: { className?: string }) {
  // [CONFIRM: the credit line names "venturacountycareers.com" as the party that modified the data; should it name the operating organization instead? (data/sources/README.md)]
  return (
    <p className={`type-caption max-w-measure text-ink-muted ${className}`.trim()} data-testid="onet-attribution">
      {ONET_ATTRIBUTION}{" "}
      <a href="https://creativecommons.org/licenses/by/4.0/" className="vcc-link">
        CC BY 4.0 license terms
      </a>
    </p>
  );
}
