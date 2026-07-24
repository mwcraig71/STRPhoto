const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);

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

module.exports = config;
