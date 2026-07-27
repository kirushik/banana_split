module.exports = {
  env: {
    jest: true
  },
  rules: {
    /*eslint no-console: */
    "no-console": ["error", { allow: ["warn", "error"] }],
    // The component specs have to describe the shape of a view's instance —
    // the wildcard `*.vue` shim types every SFC import as the bare `Vue`
    // constructor — and that means declaring method signatures. The core
    // `no-unused-vars` rule reads the parameter names in a TypeScript *type*
    // as unused bindings; the project lints with @typescript-eslint's parser
    // but not its plugin, so there is no TS-aware version of this rule to
    // defer to. Unused-variable detection is kept; only the argument half is
    // dropped, matching `noUnusedParameters` being off in tsconfig.json.
    "no-unused-vars": ["error", { args: "none" }]
  }
};
