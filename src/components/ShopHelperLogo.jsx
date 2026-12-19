import React from 'react';

/**
 * Minimal bespoke inline SVG emblem for Dokan Helper's AI ("Shop Helper").
 * Features a clean rounded-square emerald badge with a subtle shop-roof/ledger
 * arch and a crisp 4-point sparkle in brand emerald (#10B981 / #059669) and white.
 */
export default function ShopHelperLogo({ size = 'md', className = '' }) {
  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7'
      : size === 'lg'
      ? 'w-14 h-14'
      : 'w-8 h-8';

  return (
    <div
      className={`${sizeClass} rounded-xl bg-gradient-to-br from-[#10B981] to-[#059669] border border-emerald-400/30 shadow-xs flex items-center justify-center shrink-0 ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="w-[62%] h-[62%] text-white"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Minimal subtle shop roof / ledger arch */}
        <path
          d="M4.5 10.5L7.2 5.5H16.8L19.5 10.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.88"
        />
        <path
          d="M6 10.5V17.2C6 18.2 6.8 19 7.8 19H16.2C17.2 19 18 18.2 18 17.2V10.5"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.7"
        />
        {/* Clean 4-point sparkle centerpiece */}
        <path
          d="M12 9.4L13 12.1L15.7 13.1L13 14.1L12 16.8L11 14.1L8.3 13.1L11 12.1L12 9.4Z"
          fill="currentColor"
        />
      </svg>
    </div>
  );
}
