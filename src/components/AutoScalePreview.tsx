'use client';

import React, { useEffect, useRef, useState } from 'react';

interface AutoScalePreviewProps {
  /** Lebar asli kanvas dokumen dalam pixel (240mm @ 96dpi ≈ 907px) */
  documentWidthPx?: number;
  /** Tinggi asli kanvas dokumen dalam pixel (140mm @ 96dpi ≈ 529px) */
  documentHeightPx?: number;
  children: React.ReactNode;
}

export const AutoScalePreview: React.FC<AutoScalePreviewProps> = ({
  documentWidthPx = 907,
  documentHeightPx = 529,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const availableWidth = el.clientWidth - 16;
      if (availableWidth > 0) {
        setScale(Math.min(1, availableWidth / documentWidthPx));
      }
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [documentWidthPx]);

  return (
    <div
      ref={containerRef}
      className="w-full overflow-x-hidden flex justify-start"
      style={{ minHeight: Math.ceil(documentHeightPx * scale) + 16 }}
    >
      <div
        style={{
          width: documentWidthPx,
          height: documentHeightPx,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
        }}
      >
        {children}
      </div>
    </div>
  );
};
