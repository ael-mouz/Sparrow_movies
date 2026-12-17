import { Component, type ReactNode } from 'react';

let support: boolean | undefined;

/** True when the browser can create a WebGL context (some machines and remote browsers cannot). */
export function hasWebGL(): boolean {
  if (support !== undefined) return support;
  try {
    const c = document.createElement('canvas');
    support = Boolean(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    support = false;
  }
  return support;
}

/** Keeps a failed 3D scene from taking the whole page down: renders `fallback` instead. */
export class GLBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
