/**
 * Dependency rule: domain <- application <- infrastructure <- apps; connectors know only domain;
 * persistence knows only application and domain.
 */
module.exports = {
  forbidden: [
    {
      name: 'domain-is-pure',
      severity: 'error',
      from: { path: '^packages/domain/src' },
      to: { pathNot: '^packages/domain/src', dependencyTypesNot: ['type-only'] },
    },
    {
      name: 'application-depends-on-domain-only',
      severity: 'error',
      from: { path: '^packages/application/src' },
      to: {
        path: '^(packages/(infrastructure|persistence)|apps)/|^node:',
        pathNot: '^packages/application/src',
      },
    },
    {
      name: 'connectors-depend-on-domain-only',
      severity: 'error',
      from: { path: '^packages/connectors/src' },
      to: { path: '^(packages/(application|infrastructure|persistence)|apps)/' },
    },
    {
      name: 'infrastructure-does-not-know-apps',
      severity: 'error',
      from: { path: '^packages/infrastructure/src' },
      to: { path: '^(packages/persistence|apps)/' },
    },
    {
      name: 'persistence-depends-on-application-and-domain-only',
      severity: 'error',
      from: { path: '^packages/persistence/src' },
      to: { path: '^(packages/(infrastructure|connectors)|apps)/' },
    },
    {
      name: 'interface-has-no-node-access',
      severity: 'error',
      from: { path: '^(packages/ui/src|apps/desktop/src/renderer)' },
      to: {
        path: '^(packages/(infrastructure|connectors|persistence)|apps/[^/]+/src/main)/|^node:|^electron$',
      },
    },
    {
      name: 'web-knows-only-the-interface',
      severity: 'error',
      from: { path: '^apps/web/src' },
      to: { path: '^(packages/(?!ui/)|apps/(?!web/))' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    // Built files are not sources: the rules are about what people write.
    exclude: { path: '(^|/)(dist|release)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
    enhancedResolveOptions: { extensions: ['.ts', '.tsx', '.js'] },
  },
}
