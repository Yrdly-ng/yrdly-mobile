type Toolkit = typeof import('react-native-media-toolkit').MediaToolkit;

let cached: Promise<Toolkit | null> | null = null;

/**
 * Loads the native media toolkit only when this device actually has it.
 *
 * Importing `react-native-media-toolkit` evaluates `createHybridObject('MediaToolkit')`. When the
 * native side is missing (seen on a Redmi 9A), that throws while the module loads, and Metro
 * reports a module-load failure as fatal even inside try/catch, so the app went white. Checking
 * first means an unsupported phone simply gets no generated thumbnail.
 */
export function loadMediaToolkitIfAvailable(): Promise<Toolkit | null> {
  cached ??= (async () => {
    try {
      const { NitroModules } = await import('react-native-nitro-modules');
      if (!NitroModules.hasHybridObject('MediaToolkit')) return null;
      return (await import('react-native-media-toolkit')).MediaToolkit;
    } catch {
      return null;
    }
  })();
  return cached;
}
