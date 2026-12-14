// TypeScript 7 (compilador nativo en Go) ya no expone la API JavaScript
// (`ts.createSourceFile`, `ts.ModuleKind`, ...) que usa el tooling de lint.
// El proyecto compila con TS 7 (`tsc`), pero typescript-eslint y su parser
// reciben su propia copia de TS 5.9 para seguir funcionando.
const LEGACY_TS = '5.9.3'
const NEEDS_JS_API = /^(typescript-eslint|@typescript-eslint\/.+|@electron-toolkit\/eslint-config-ts)$/

module.exports = {
  hooks: {
    readPackage(pkg) {
      if (NEEDS_JS_API.test(pkg.name)) {
        if (pkg.peerDependencies) delete pkg.peerDependencies.typescript
        if (pkg.peerDependenciesMeta) delete pkg.peerDependenciesMeta.typescript
        pkg.dependencies = { ...pkg.dependencies, typescript: LEGACY_TS }
      }
      return pkg
    }
  }
}
