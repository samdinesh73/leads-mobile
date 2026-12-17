import { Alert } from 'react-native';
import { registerRootComponent } from 'expo';
import App from './App';

const errorUtils = globalThis && globalThis.ErrorUtils;

if (errorUtils && typeof errorUtils.setGlobalHandler === 'function') {
  const prevHandler =
    typeof errorUtils.getGlobalHandler === 'function'
      ? errorUtils.getGlobalHandler()
      : null;

  errorUtils.setGlobalHandler((error, isFatal) => {
    const message =
      error instanceof Error ? error.message : String(error || 'Unknown error');
    try {
      Alert.alert(
        isFatal ? 'App Startup Error' : 'Application Error',
        message
      );
    } catch {
      // ignore alert failures
    }
    if (prevHandler && !isFatal) {
      prevHandler(error, isFatal);
    }
  });
}

registerRootComponent(App);
