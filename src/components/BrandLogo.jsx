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
      className={`${sizeCls} rounded-xl bg-white/95 p-0.5 flex items-center justify-center shadow-sm border border-emerald-200/60 overflow-hidden shrink-0 ${className}`}
    >
      <img
        src="/logo.png"
        alt="Dokan Helper"
        className="w-full h-full object-contain rounded-lg"
      />
    </div>
  );
}
