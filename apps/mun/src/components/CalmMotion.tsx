import type { ReactNode } from 'react';
import { MotionConfig } from 'framer-motion';

/** Animations inside follow the visitor's "reduce motion" setting. */
export default function CalmMotion({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
