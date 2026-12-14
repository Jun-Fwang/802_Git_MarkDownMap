import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** What the message calls the part that failed. */
  label: string;
}

interface State {
  error: Error | null;
}

/**
 * Keeps a failing view from blanking the whole window (M206 2026-12-15 item 1): React
 * removes every component when a render throws and nothing catches it. The document's
 * text lives in its Editor, outside this boundary, so nothing typed is lost; the view is
 * drawn again from it with "다시 그리기".
 */
export class ViewErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`${this.props.label} 화면 오류`, error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="document-note error view-error" role="alert">
        <p>{this.props.label} 화면을 그리는 중 오류가 났습니다. 문서 내용은 그대로 있습니다.</p>
        <p className="view-error-message">{error.message}</p>
        <button onClick={() => this.setState({ error: null })}>다시 그리기</button>
      </div>
    );
  }
}
