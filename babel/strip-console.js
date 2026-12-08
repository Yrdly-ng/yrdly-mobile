/**
 * Removes console.log, info, debug, trace and warn calls from production bundles.
 * console.error stays: it is rare, and it is what crash reporting reads.
 * Each kept call would otherwise cross into native logging on every run.
 */
const STRIPPED = new Set(['log', 'info', 'debug', 'trace', 'warn']);

module.exports = function stripConsole({ types: t }) {
  return {
    name: 'yrdly-strip-console',
    visitor: {
      CallExpression(path) {
        const callee = path.get('callee');
        if (!callee.isMemberExpression() || callee.node.computed) return;
        if (!t.isIdentifier(callee.node.object, { name: 'console' })) return;
        if (!t.isIdentifier(callee.node.property) || !STRIPPED.has(callee.node.property.name)) return;
        if (path.scope.hasBinding('console')) return;
        if (path.parentPath.isExpressionStatement()) path.parentPath.remove();
        else path.replaceWith(t.unaryExpression('void', t.numericLiteral(0)));
      },
    },
  };
};
