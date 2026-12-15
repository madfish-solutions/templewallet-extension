import React, { PropsWithChildren, Component, ErrorInfo, FC, useEffect, useState } from 'react';

import clsx from 'clsx';
import { noop } from 'lodash';

import { IconBase } from 'app/atoms/IconBase';
import { ReactComponent as RefreshIcon } from 'app/icons/base/refresh.svg';
import { ReactComponent as SadUniversalIcon } from 'app/icons/monochrome/sad-universal.svg';
import {
  FULL_PAGE_LAYOUT_CONTAINER_CLASSNAME,
  FULL_PAGE_WRAP_CLASSNAME,
  LAYOUT_CONTAINER_CLASSNAME
} from 'app/layouts/containers';
import { t, T } from 'lib/i18n';
import { getOnlineStatus } from 'lib/ui/get-online-status';
import { HistoryAction, navigate } from 'lib/woozie';

export class BoundaryError extends Error {
  constructor(
    public readonly message: string,
    public readonly beforeTryAgain: EmptyFn
  ) {
    super(message);
  }
}

export class DeadEndBoundaryError extends BoundaryError {
  constructor() {
    super('🚧 🛠️ 🔜 🏗️', () => navigate('/', HistoryAction.Push));
  }
}

class PreviewError extends BoundaryError {}

interface ErrorTriggerProps {
  code: 'Digit1' | 'Digit2' | 'Digit3';
}

export const ErrorTrigger: FC<ErrorTriggerProps> = ({ code }) => {
  const [triggered, setTriggered] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== code || !event.altKey || event.shiftKey || event.ctrlKey || event.metaKey || event.repeat)
        return;

      event.preventDefault();
      setTriggered(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [code]);

  if (triggered) throw new PreviewError(t('unexpectedError'), noop);

  return null;
};

interface Props extends PropsWithChildren {
  layout?: 'full-page' | 'window';
  whileMessage?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error: error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (error instanceof PreviewError) return;

    console.error(error.message, errorInfo.componentStack);

    window.dispatchEvent(
      new CustomEvent('temple-error', {
        detail: { error, componentStack: errorInfo.componentStack }
      })
    );
  }

  componentDidMount() {
    window.addEventListener('reseterrorboundary', this.resetError);
  }

  componentWillUnmount() {
    window.removeEventListener('reseterrorboundary', this.resetError);
  }

  resetError = () => {
    if (this.state.error) this.tryAgain();
  };

  tryAgain = () => {
    const { error } = this.state;
    if (error instanceof BoundaryError) {
      error.beforeTryAgain();
    }
    this.setState({ error: null });
  };

  getDefaultErrorMessage() {
    const { whileMessage } = this.props;
    const online = getOnlineStatus();
    const firstPart = whileMessage ? t('smthWentWrongWhile', [whileMessage]) : t('unexpectedError');

    return online ? firstPart : [firstPart, t('mayHappenBecauseYouAreOffline')].join('. ');
  }

  render() {
    const { children, layout } = this.props;
    const { error } = this.state;

    if (!error) return children;

    const errorMessage = error instanceof BoundaryError ? error.message : this.getDefaultErrorMessage();
    const content = <ErrorBoundaryContent errorMessage={errorMessage} onTryAgainClick={this.tryAgain} />;

    if (!layout) return content;

    const fullPage = layout === 'full-page';

    return (
      <div className={clsx('flex min-h-screen font-inter antialiased', fullPage && FULL_PAGE_WRAP_CLASSNAME)}>
        <div
          className={clsx(
            LAYOUT_CONTAINER_CLASSNAME,
            'flex bg-background',
            fullPage && [FULL_PAGE_LAYOUT_CONTAINER_CLASSNAME, 'shadow-bottom']
          )}
        >
          {content}
        </div>
      </div>
    );
  }
}

interface ErrorBoundaryContentProps {
  errorMessage: string;
  onTryAgainClick: EmptyFn;
}

const ErrorBoundaryContent: FC<ErrorBoundaryContentProps> = ({ errorMessage, onTryAgainClick }) => (
  <div className="w-full grow flex flex-col items-center justify-center gap-4 px-2.5 py-5 wrap-anywhere">
    <div className="w-full flex flex-col items-center gap-2">
      <SadUniversalIcon className="size-[92px] fill-grey-3 stroke-grey-3" aria-hidden="true" />
      <span className="text-center text-font-medium-bold text-grey-2">{errorMessage}</span>
    </div>

    <button
      type="button"
      className={clsx(
        'flex items-center px-2 py-1 rounded-md text-font-description-bold',
        'bg-secondary-low text-secondary hover:bg-secondary-hover-low hover:text-secondary-hover'
      )}
      onClick={onTryAgainClick}
    >
      <IconBase Icon={RefreshIcon} size={12} />
      <T id="reload" />
    </button>
  </div>
);
