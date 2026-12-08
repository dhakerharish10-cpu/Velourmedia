import { BadgeCheck } from 'lucide-react';

interface VerifiedBadgeProps {
  verified?: boolean;
  size?: number;
}

export function VerifiedBadge({ verified = true, size = 16 }: VerifiedBadgeProps) {
  if (!verified) return null;

  return (
    <BadgeCheck
      size={size}
      className="inline-block shrink-0 text-emerald-500 fill-emerald-500/15"
      aria-label="Verified creator"
    />
  );
}
