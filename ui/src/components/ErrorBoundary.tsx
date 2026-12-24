import { Component, type ReactNode } from "react";

interface Props {
  /**
   * When this changes the children are tried again, so another screen or look recovers. Without one
   * (around the whole app, where nothing is left to change it) any button or touch tries again.
   */
  resetKey?: string;
  children: ReactNode;
}

interface State {
  failed: boolean;
  resetKey: string | undefined;
}

/** Shows a short message in place of children that broke while drawing, so one fault never blanks the display. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.resetKey ? null : { failed: false, resetKey: props.resetKey };
  }

  componentDidMount() {
    window.addEventListener("keydown", this.retry);
    window.addEventListener("pointerdown", this.retry);
  }

  componentWillUnmount() {
    window.removeEventListener("keydown", this.retry);
    window.removeEventListener("pointerdown", this.retry);
  }

  retry = () => {
    if (this.state.failed && this.props.resetKey === undefined) this.setState({ failed: false });
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-2 bg-bk px-8 text-center text-fg">
        <p className="text-[28px] font-bold">Something went wrong on this screen</p>
        <p className="text-[18px] text-sub">The rest keeps working. Press another button, or Back.</p>
      </div>
    );
  }
}
