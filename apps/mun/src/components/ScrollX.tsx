import React from 'react';
import { useScrollEdges } from '@/hooks/useScrollEdges';

/** A wide table on a narrow screen: scrolls sideways, and fades at the side where there is more. */
export default function ScrollX({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const ref = useScrollEdges<HTMLDivElement>();
  return <div ref={ref} className={`scroll-edges overflow-x-auto ${className}`}>{children}</div>;
}
