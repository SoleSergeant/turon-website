import React from 'react';
import { useFocusFirst } from '@/hooks/useFocusFirst';

/** The title of a form that opens in place of a list: takes the focus when the form opens. */
export default function FormTitle({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const ref = useFocusFirst();
  return <h2 ref={ref} tabIndex={-1} className={`text-xl font-semibold text-gray-900 outline-none ${className}`}>{children}</h2>;
}
