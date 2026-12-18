module.exports = {
  preset: "jest-expo",
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  testMatch: ["<rootDir>/__tests__/**/*.test.(ts|tsx)"],
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|@arthiq/.*)",
  ],
  moduleNameMapper: {
    "^react$": "<rootDir>/../../node_modules/react",
    "^react/(.*)$": "<rootDir>/../../node_modules/react/$1",
    "^@arthiq/shared-types$": "<rootDir>/../../packages/shared-types/src/index.ts",
    "^@arthiq/api-client$": "<rootDir>/../../packages/api-client/src/index.ts",
    "^@arthiq/design-tokens$": "<rootDir>/../../packages/design-tokens/src/index.ts",
  },
};
