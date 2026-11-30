# feature-client-home

The signed-in landing page of `client-web` (backlog item HP-6 in `docs/backlog/home-pages.md`). Import path: `@fitness-connect/feature-client-home`. Tags: `scope:client`, `type:feature`. The template contains only `fc-*` components from `@fitness-connect/ui`.

## Public API

| Export | Description |
| --- | --- |
| `ClientHome` | Selector `fc-client-home`. Inside `fc-app-shell`: greets the client by display name, shows their email, confirms the session with `GET /v1/me` (loading and failed states), shows the empty state "No sessions yet. Trainer search is coming soon." and offers "Sign out" (clears the session and goes to `/login`). |

`client-web` routes its guarded root path to it:

```ts
{
  path: '',
  canActivate: [authGuard, roleGuard('client')],
  loadComponent: () =>
    import('@fitness-connect/feature-client-home').then((m) => m.ClientHome),
}
```

A 401 from the session check is handled by the auth interceptor; any other failure shows "We could not confirm your session. Please try again later."

## Running unit tests

Run `pnpm nx test feature-client-home` (add `--coverage` for the 80% gate).
