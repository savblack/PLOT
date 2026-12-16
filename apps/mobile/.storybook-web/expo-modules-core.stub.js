// The browser mirror cannot bundle expo-modules-core (its TypeScript
// declarations are not importable by Vite). The callers are
// modules/plot-storefront (the App Store storefront) and
// modules/plot-language-model (the phone's own language model). A browser has
// neither native module, so each reads as missing: the storefront comes back
// null and the model 'unsupported' (the same fail-closed answers a non-iOS
// device gives).
export function requireOptionalNativeModule() {
  return null;
}
