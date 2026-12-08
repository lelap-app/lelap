// Babel for the app: Expo's preset with NativeWind. Release builds bundle with it.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: [['babel-preset-expo', { jsxImportSource: 'nativewind' }], 'nativewind/babel'],
    // Drizzle's migrations import their .sql files as strings.
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
