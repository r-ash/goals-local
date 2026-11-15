import { forwardRef, type ReactNode } from 'react';
import { Button, type ButtonProps } from './button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './tooltip';

export interface IconButtonProps extends Omit<ButtonProps, 'children' | 'size' | 'aria-label'> {
  /** Accessible name and tooltip text. Required: an icon alone says nothing to a screen reader. */
  label: string;
  /** The icon (decorative; it is hidden from assistive technology). */
  icon: ReactNode;
}

/** An icon-only button whose tooltip and `aria-label` are the same text. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, variant = 'ghost', disabled, ...props },
  ref,
) {
  const button = (
    <Button
      ref={ref}
      variant={variant}
      size="icon"
      aria-label={label}
      disabled={disabled}
      {...props}
    >
      <span aria-hidden="true" className="inline-flex">
        {icon}
      </span>
    </Button>
  );
  return (
    <TooltipProvider delayDuration={250}>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* A disabled button gets no pointer or focus events: wrap it so the tooltip still works. */}
          {disabled ? (
            <span tabIndex={0} className="inline-flex rounded-md" data-tooltip-wrapper>
              {button}
            </span>
          ) : (
            button
          )}
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
});
