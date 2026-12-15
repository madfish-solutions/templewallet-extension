import React, { PropsWithChildren, ComponentProps, FC, Suspense, useMemo } from 'react';

import 'lib/keep-bg-worker-alive/script';
import 'lib/ledger/proxy/foreground';
import 'lib/local-storage/migrations';

import AwaitFontFamily from 'app/a11y/AwaitFonts';
import AwaitI18N from 'app/a11y/AwaitI18N';
import BootAnimation from 'app/a11y/BootAnimation';
import DisableOutlinesForClick from 'app/a11y/DisableOutlinesForClick';
import RootSuspenseFallback from 'app/a11y/RootSuspenseFallback';
import ConfirmPage from 'app/ConfirmPage';
import { AppEnvProvider, WindowType } from 'app/env';
import ErrorBoundary, { ErrorTrigger } from 'app/ErrorBoundary';
import { useSyncConfirmationIdToUrl } from 'app/hooks/use-sync-confirmation-id-to-url';
import Dialogs from 'app/layouts/Dialogs';
import { PageRouter } from 'app/PageRouter';
import { IS_DEV_ENV } from 'lib/env';
import { TempleProvider, useTempleClient } from 'lib/temple/front';
import { DialogsProvider } from 'lib/ui/dialog';
import * as Woozie from 'lib/woozie';

import { useLoadHypelabScriptModule } from './load-hypelab-script';
import { RegisterOpenedWindow } from './register-opened-window';
import { AppRootHooks, ConfirmWindowRootHooks } from './root-hooks';
import { StoreProvider } from './store/provider';
import { ToasterProvider } from './toaster';

interface Props extends PropsWithChildren {
  env: ComponentProps<typeof AppEnvProvider>;
}

export const App: FC<Props> = ({ env }) => (
  <ErrorBoundary
    whileMessage="booting a wallet"
    layout={env.windowType === WindowType.FullPage && !env.confirmWindow ? 'full-page' : 'window'}
  >
    {IS_DEV_ENV && <ErrorTrigger code="Digit1" />}
    <DialogsProvider>
      <Suspense fallback={<RootSuspenseFallback />}>
        <AppProvider env={env}>
          <Dialogs />

          <DisableOutlinesForClick />

          <AwaitI18N />

          <LoadOtherScripts />

          <AwaitFonts>
            <BootAnimation>
              {env.confirmWindow ? (
                <ConfirmContent />
              ) : env.windowType === WindowType.Sidebar ? (
                <SidebarContent />
              ) : (
                <MainAppContent />
              )}
            </BootAnimation>
          </AwaitFonts>

          <RegisterOpenedWindow />
        </AppProvider>
      </Suspense>
    </DialogsProvider>
  </ErrorBoundary>
);

const SidebarContent = () => {
  const { dAppPendingConfirmationId } = useTempleClient();
  const { search, pathname } = Woozie.useLocation();

  useSyncConfirmationIdToUrl(dAppPendingConfirmationId);

  const isConfirmation = useMemo(() => {
    const searchParams = new URLSearchParams(search);
    const currentConfirmationId = searchParams.get('id');

    return (
      Boolean(currentConfirmationId) &&
      currentConfirmationId === dAppPendingConfirmationId &&
      searchParams.size === 1 &&
      pathname === '/'
    );
  }, [dAppPendingConfirmationId, pathname, search]);

  return isConfirmation ? <ConfirmContent /> : <MainAppContent />;
};

const ConfirmContent = () => (
  <>
    <ConfirmWindowRootHooks />
    <ConfirmPage />
    <ToasterProvider />
  </>
);

const MainAppContent = () => (
  <>
    <AppRootHooks />
    <PageRouter />
    <ToasterProvider />
  </>
);

const AppProvider: FC<Props> = ({ children, env }) => (
  <AppEnvProvider {...env}>
    <StoreProvider>
      <Woozie.Provider>
        <TempleProvider>{children}</TempleProvider>
      </Woozie.Provider>
    </StoreProvider>
  </AppEnvProvider>
);

const FONTS_WEIGHTS = [300, 400, 500, 600];

const AwaitFonts: FC<PropsWithChildren> = ({ children }) => (
  <AwaitFontFamily name="Inter" weights={FONTS_WEIGHTS} className="antialiased font-inter!">
    <AwaitFontFamily name="Rubik" weights={FONTS_WEIGHTS} className="antialiased">
      {children}
    </AwaitFontFamily>
  </AwaitFontFamily>
);

const LoadOtherScripts = () => {
  const LoadHypelabScriptModule = useLoadHypelabScriptModule();

  return <>{LoadHypelabScriptModule && <LoadHypelabScriptModule.LoadHypelabScript />}</>;
};
