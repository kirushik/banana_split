module.exports = {
  moduleFileExtensions: ["js", "jsx", "ts", "tsx", "json", "vue"],
  transform: {
    "^.+\\.vue$": "vue-jest",
    ".+\\.(css|styl|less|sass|scss|svg|png|jpg|ttf|woff|woff2)$":
      "jest-transform-stub",
    "^.+\\.(js|jsx|ts|tsx)$": "ts-jest"
  },
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1"
  },
  snapshotSerializers: ["jest-serializer-vue"],
  testMatch: [
    "**/tests/unit/**/*.spec.(js|jsx|ts|tsx)|**/__tests__/*.(js|jsx|ts|tsx)"
  ],
  testURL: "http://localhost/",
  reporters: ["default", "jest-junit"],
  // Coverage is scoped to the security-critical core in src/util. crypto.ts is
  // the frozen decode path — it carries a hard 100% floor so the safety net can
  // never silently erode. passPhrase.ts is intentionally not gated yet (it has
  // no tests until PR-3 "feat/passphrase-full-wordlist" adds them).
  collectCoverage: true,
  collectCoverageFrom: ["src/util/**/*.ts"],
  coverageReporters: ["text", "lcov"],
  coverageThreshold: {
    "src/util/crypto.ts": {
      statements: 100,
      branches: 100,
      functions: 100,
      lines: 100
    }
  }
};
