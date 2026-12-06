import React from 'react';

export default function BrandLogo({ size = 'md', className = '' }) {
  const sizeCls =
    size === 'sm'
      ? 'w-8 h-8'
      : size === 'lg'
      ? 'w-11 h-11'
      : 'w-9 h-9';

  return (
    <div
      className={`${sizeCls} rounded-xl bg-gradient-to-br from-[#10B981] to-[#059669] flex items-center justify-center shadow-sm border border-white/20 shrink-0 ${className}`}
    >
      <svg
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-[62%] h-[62%]"
        aria-hidden="true"
      >
        {/* Minimalist Storefront Roof / Canopy */}
        <path
          d="M6 12.5L8.2 7.5H23.8L26 12.5C26 14.15 24.65 15.5 23 15.5C21.35 15.5 20 14.15 20 12.5C20 14.15 18.65 15.5 17 15.5C15.35 15.5 14 14.15 14 12.5C14 14.15 12.65 15.5 11 15.5C9.35 15.5 8 14.15 8 12.5"
          stroke="white"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Store Base */}
        <path
          d="M8.5 16V24.5H23.5V16"
          stroke="white"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* AI Sparkle Star Inside Store */}
        <path
          d="M16 18.2L16.75 19.95L18.5 20.7L16.75 21.45L16 23.2L15.25 21.45L13.5 20.7L15.25 19.95L16 18.2Z"
          fill="white"
        />
      </svg>
    </div>
  );
}
