# Auditoría (2026-12-20)

Estado general: sano. Typecheck limpio, 141 tests unitarios en verde, lógica de plata y fechas en `shared/` como funciones puras con tests, RLS bien armada (`security definer` con `search_path = ''`, sin DELETE, PIN con bcrypt y rate limit). La convención del repo (TS, `<script setup>` arriba) es consistente y se respetó.

## Arreglado en este cambio

| Qué | Dónde |
|---|---|
| `startSync` volvía a enganchar listeners e intervalos cada vez que cambiaba el viaje (duplicaba sincronizaciones) | `app/composables/useSync.ts` |
| Sesión única atada al slug del `.env`: ahora login con cuenta, varios viajes por cuenta y uno activo | `app/composables/useSession.ts`, migración `…16_cuentas.sql` |
| Fechas del viaje y "avisale a Lara" escritas a mano | `app/pages/entrar.vue`, `app/pages/wrapped.vue` |
| Aviso de las 20hs: uno por celular, se mudaba de viaje al abrir Más | migración `…15_varios_viajes.sql` |
| `wipeLocal` y la opción `wipe` de `signOut`, sin uso | `app/sync/db.ts` |
| `tripData.loaded` no volvía a `false` al cambiar de viaje | `app/composables/useTripData.ts` |

## Pendiente

| Prioridad | Qué | Dónde | Propuesta |
|---|---|---|---|
| Alta | Aplicar las migraciones 15 y 16 en Supabase, crear las cuentas y sumarlas con `add_to_trip` | `supabase/migrations/` | Sin la 16 nadie puede entrar con mail |
| Media | Contenido de este viaje en el código: nombre de la PWA "Viaje Taglit", título del aviso, "Documentación de Taglit" en sugerencias, stickers por nombre de ciudad | `nuxt.config.ts`, `app/service-worker/sw.js`, `app/pages/listas.vue`, `app/pages/index.vue` | Nombre genérico de la app y lo propio de cada viaje desde la tabla `trips` |
| Media | RPCs que la app ya no usa pero siguen con `grant` a `authenticated`: `redeem_invite`, `create_invite`, `invite_status`. También la tabla `pots` y sus validaciones | `…02_security.sql`, `…01_schema.sql` | Migración que haga `revoke`/`drop`. Menos superficie |
| Baja | Comparador "más nuevo primero por `created_at`" copiado 6 veces, y los sorts nunca devuelven 0 (orden inestable con empates) | `app/composables/useTripData.ts` (`SORTS`) | Un helper `newestFirst` y `localeCompare` |
| Baja | `as any` en el acceso al PWA y a la lista de rechazados | `app/pages/mas/index.vue` | Tipar `$pwa` y `FailedItem` |
| Baja | Componentes largos: `ExpenseForm.vue` (425 líneas), `planes/index.vue` (333), `wrapped.vue` (332) | `app/components`, `app/pages` | Partir por sección cuando se vuelvan a tocar |
| Baja | `npm install --legacy-peer-deps` por un bug de npm 10.9 | `README.md` | Pasar a pnpm o subir npm |

## Cómo quedó lo de varios viajes

- Se entra con mail y contraseña. Las cuentas se crean en Supabase Auth y se suman a cada viaje con `add_to_trip` (migración 16). Qué viajes ve cada una sale de `my_trips()`.
- `members.user_id` vincula la cuenta con la integrante de cada viaje. Un trigger impide cambiarlo desde la app.
- Los celulares que ya entraron con PIN siguen andando: `is_trip_member` y `current_member_id` aceptan las dos cosas.
- IndexedDB ya separaba todo por `trip_id`. La cola de cambios es una sola; Realtime y la bajada cada 30 s van solo para el viaje activo.
- Con un viaje la app se ve igual que antes. Con dos o más aparece `TripSwitcher` arriba de Hoy y en Más → Mis viajes.
