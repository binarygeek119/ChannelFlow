// The bundled TanStack devtools are incompatible with the current React/router
// versions and throw during hydration in development. They are not part of the
// application UI, so keep them disabled until the dependency versions are
// aligned.
export const TanStackRouterDevtools = () => null;
