import { PricingTier, type PricingTierProps } from "@/components/ui/PricingTier";

export interface TierGridProps {
  tiers: readonly PricingTierProps[];
  className?: string;
}

/** The four PricingTiers in one row at desktop (2-up at 768px, 1-up below), each the same height. */
export function TierGrid({ tiers, className = "" }: TierGridProps) {
  return (
    <ul className={`grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4 ${className}`.trim()} aria-label="Membership tiers">
      {tiers.map((tier) => (
        // pt-4 leaves room for the popular tier's flag, which sits on the top border.
        <li key={tier.name} className="flex pt-4">
          <PricingTier {...tier} className="w-full" />
        </li>
      ))}
    </ul>
  );
}
