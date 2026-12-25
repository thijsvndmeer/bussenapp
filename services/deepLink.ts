import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';

interface DeepLinkPluginInterface {
  consumePendingUrl(): Promise<{ url: string | null }>;
  addListener(
    eventName: 'appUrlOpen',
    listenerFunc: (data: { url: string }) => void
  ): Promise<PluginListenerHandle>;
}

const DeepLink = registerPlugin<DeepLinkPluginInterface>('DeepLink');

export const subscribeNativeDeepLinks = (onUrl: (url: string) => void): (() => void) => {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  let cancelled = false;
  let handle: PluginListenerHandle | null = null;

  void DeepLink.addListener('appUrlOpen', ({ url }) => {
    if (!cancelled && url) {
      onUrl(url);
    }
  })
    .then((listenerHandle) => {
      if (cancelled) {
        void listenerHandle.remove();
      } else {
        handle = listenerHandle;
      }
    })
    .catch(() => {
      // Ignore missing plugin errors on unsupported environments
    });

  void DeepLink.consumePendingUrl()
    .then(({ url }) => {
      if (!cancelled && url) {
        onUrl(url);
      }
    })
    .catch(() => {
      // Ignore missing plugin errors on unsupported environments
    });

  return () => {
    cancelled = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
};
