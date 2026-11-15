import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * Keeps one broken editor (for example a Baseline that lacks an input) from taking down the whole
 * Project page. Shows the reason instead.
 */
export class EditorBoundary extends Component<
  { children: ReactNode; label: string },
  { error: Error | null }
> {
  override state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`${this.props.label} editor failed`, error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.error) {
      return (
        <p role="status" className="rounded bg-amber-50 p-2 text-amber-900">
          The {this.props.label} editor is not available for this Project:{' '}
          {this.state.error.message}
        </p>
      );
    }
    return this.props.children;
  }
}
