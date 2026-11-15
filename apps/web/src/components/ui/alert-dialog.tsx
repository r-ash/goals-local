import { forwardRef, type ComponentPropsWithoutRef, type ElementRef } from 'react';
import * as AlertPrimitive from '@radix-ui/react-alert-dialog';
import { cn } from './cn';
import { Button, type ButtonProps } from './button';
export { DialogFooter as AlertDialogFooter, DialogHeader as AlertDialogHeader } from './dialog';

export const AlertDialog = AlertPrimitive.Root;
export const AlertDialogTrigger = AlertPrimitive.Trigger;

export const AlertDialogContent = forwardRef<
  ElementRef<typeof AlertPrimitive.Content>,
  ComponentPropsWithoutRef<typeof AlertPrimitive.Content>
>(function AlertDialogContent({ className, ...props }, ref) {
  return (
    <AlertPrimitive.Portal>
      <AlertPrimitive.Overlay className="ui-overlay fixed inset-0 z-50 bg-slate-900/40" />
      <AlertPrimitive.Content
        ref={ref}
        className={cn(
          'fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2',
          'rounded-lg border border-slate-200 bg-white p-5 shadow-xl',
          className,
        )}
        {...props}
      />
    </AlertPrimitive.Portal>
  );
});

export const AlertDialogTitle = forwardRef<
  ElementRef<typeof AlertPrimitive.Title>,
  ComponentPropsWithoutRef<typeof AlertPrimitive.Title>
>(function AlertDialogTitle({ className, ...props }, ref) {
  return (
    <AlertPrimitive.Title ref={ref} className={cn('text-lg font-semibold', className)} {...props} />
  );
});

export const AlertDialogDescription = forwardRef<
  ElementRef<typeof AlertPrimitive.Description>,
  ComponentPropsWithoutRef<typeof AlertPrimitive.Description>
>(function AlertDialogDescription({ className, ...props }, ref) {
  return (
    <AlertPrimitive.Description
      ref={ref}
      className={cn('text-sm text-slate-600', className)}
      {...props}
    />
  );
});

/** Confirms the action. Styled as a Button; `variant="destructive"` for deletions. */
export function AlertDialogAction({ variant = 'primary', ...props }: ButtonProps) {
  return (
    <AlertPrimitive.Action asChild>
      <Button variant={variant} {...props} />
    </AlertPrimitive.Action>
  );
}

export function AlertDialogCancel(props: ButtonProps) {
  return (
    <AlertPrimitive.Cancel asChild>
      <Button variant="secondary" {...props} />
    </AlertPrimitive.Cancel>
  );
}
