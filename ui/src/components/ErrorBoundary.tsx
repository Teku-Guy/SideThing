import { Component, type ReactNode } from "react";

interface Props {
  /**
   * What is inside, such as the screen and the look. When it changes the children are tried again.
   * Leave it out around the whole app: then the words do not promise that anything else still works.
   */
  resetKey?: string;
  children: ReactNode;
}

interface State {
  failed: boolean;
  resetKey: string | undefined;
}

/**
 * Shows a short message in place of children that broke while drawing, so one fault never blanks the
 * display. Any button, the dial's press or a tap tries them again, and a new `resetKey` does too.
 */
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
    if (this.state.failed) this.setState({ failed: false });
  };

  render() {
    if (!this.state.failed) return this.props.children;
    const inside = this.props.resetKey !== undefined;
    return (
      <div role="alert" className="flex h-full flex-col items-center justify-center gap-2 bg-bk px-8 text-center text-fg">
        <p className="text-[28px] font-bold">{inside ? "Something went wrong on this screen" : "Something went wrong"}</p>
        <p className="text-[18px] text-sub">{inside ? "Press any button to try again, or open another screen." : "Press any button to try again."}</p>
      </div>
    );
  }
}
