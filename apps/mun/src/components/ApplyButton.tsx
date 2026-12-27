import type { ComponentProps } from 'react';
import { CustomButton } from '@/components/ui/custom-button';
import { useFormSettings } from '@/hooks/useFormSettings';
import { useContent } from '@/content/store';

/**
 * "Apply" while delegate applications are open, "Get notified on Telegram"
 * while they are closed, so no page sends people to a form that isn't there.
 */
export default function ApplyButton({ label, closedLabel = 'Get notified on Telegram', ...props }: { label: string; closedLabel?: string } & Omit<ComponentProps<typeof CustomButton>, 'to' | 'external' | 'children'>) {
  const { isEffectivelyClosed, loading, failed } = useFormSettings('delegate');
  const { telegram_url } = useContent('general');
  // Keeps its place while loading, so nothing jumps.
  if (loading) return <CustomButton {...props} className={`${props.className ?? ''} invisible`} tabIndex={-1} aria-hidden>{closedLabel}</CustomButton>;
  // Couldn't ask: the apply page says so and offers to try again.
  return isEffectivelyClosed && !failed
    ? <CustomButton {...props} to={telegram_url} external>{closedLabel}</CustomButton>
    : <CustomButton {...props} to="/register">{label}</CustomButton>;
}
