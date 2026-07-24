const { getDefaultConfig } = require("expo/metro-config");
const {
  wrapWithReanimatedMetroConfig,
} = require("react-native-reanimated/metro-config");

const config = getDefaultConfig(__dirname);

// SDK 54's new import transform (experimentalImportSupport, default true) has a
// known import-ordering bug that breaks native module init at startup for some
// modules (e.g. expo-media-library) — crashes Hermes with EXC_BAD_ACCESS.
// See https://github.com/expo/expo/issues/39597
config.transformer.getTransformOptions = async () => ({
  transform: {
    experimentalImportSupport: false,
    inlineRequires: true,
  },
});

// Exclude other workspace artifacts' node_modules from Metro's file watcher.
// Vite creates transient deps_temp_* directories there during dep optimization
// and removes them quickly, which causes Metro to crash with ENOENT when it
// tries to set up a watch on a path that no longer exists.
config.resolver.blockList = [
  /\/artifacts\/photo-log\/node_modules\/.*/,
  /\/artifacts\/mockup-sandbox\/node_modules\/.*/,
  // pnpm extracts packages to _tmp_NNN dirs then renames them; Metro crashes
  // with ENOENT if it starts watching one before pnpm finishes the rename.
  /\/node_modules\/\.pnpm\/.*_tmp_\d+\//,
];

// Reanimated 4 needs its module initialized before anything touches its
// globals; without this wrapper, "property is not writable" TypeErrors occur
// (e.g. in ReanimatedSwipeable) when experimentalImportSupport is off.
module.exports = wrapWithReanimatedMetroConfig(config);
