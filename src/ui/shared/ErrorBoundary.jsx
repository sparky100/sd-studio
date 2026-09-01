import { Component } from 'react';

// The first (and, deliberately, only-where-needed) error boundary in this
// codebase — must be a class component, React has no hook equivalent.
// Catches an uncaught render error anywhere in `children` and renders
// `fallback(error, reset)` instead of letting it propagate and blank the
// whole screen (this app has no other error boundaries anywhere, so an
// uncaught error in ANY component takes down the entire page — confirmed
// via repo-wide search — regression: a Causes Strip tile click crash with
// no way back except a full reload).
//
// Deliberately presentation-agnostic: `fallback` is a render function, not
// a fixed message/style, so each caller (which already has useTheme()/
// tokens in scope, unlike this class component) supplies UI that matches
// its own surrounding panel rather than a generic, out-of-place error box.
//
// `resetKey`, when it changes while errored, clears the caught-error state
// so a caller that already remounts its child on a key change (e.g.
// `key={traceRootId}` on CausesStripPanel) doesn't keep showing a stale
// fallback for what is, from the user's perspective, a brand new attempt.
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // React already logs this to the console by default; this just makes
    // the boundary's own involvement explicit when reading logs.
    console.error('ErrorBoundary caught:', error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) return this.props.fallback(this.state.error, this.reset);
    return this.props.children;
  }
}
