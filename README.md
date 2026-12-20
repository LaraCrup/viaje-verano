# Viaje Taglit · Israel · Madrid · Niza · Roma

App del viaje (21/12/2026 → 14/01/2027) para las 6. Tiene itinerario, traslados, alojamientos, gastos compartidos, planes con votaciones, listas, info por país, cámara descartable, sobres del día, ruleta, juegos, qué comer, wishlist privada y un Wrapped que se abre el último día.

Es un PWA (se instala desde el navegador) y funciona sin conexión.

- **Stack:** Nuxt 4 (SPA) + Tailwind v4 + Supabase (Postgres, Realtime, Storage, Anonymous Sign-In) + Dexie (IndexedDB) + @vite-pwa/nuxt.
- **Deploy:** Vercel. Sirve el SPA estático sin configuración, tiene previews por rama y ya se usa en otros proyectos.

---

## 1. Crear el proyecto de Supabase

1. Entrá a [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
   - **Nombre:** `viaje-2026`.
   - **Región:** Central EU (Frankfurt).
   - **Contraseña de la base:** generala y guardala.
2. Activá el ingreso sin cuenta: **Authentication → Sign In / Providers → Allow anonymous sign-ins → ON**.
3. Copiá la **Project URL** y la **Publishable key** desde **Connect** o **Project Settings → API Keys**. Nunca uses la secret key.
4. Cargá las tablas y los datos con una de estas dos opciones:
   - **Opción A:** pedile a Claude que aplique las migraciones con el conector de Supabase.
   - **Opción B:** en **SQL Editor**, pegá y corré en orden todos los archivos de `supabase/migrations/` (del `…01_schema` al último) y al final `supabase/seed.sql`.
5. Poné el PIN del grupo en el **SQL Editor**. Tiene que tener 6 dígitos o más, y nunca va al repo:
   ```sql
   select set_trip_pin('viaje-2026', 'TU_PIN');
   ```
   Esta función solo se puede correr desde el SQL Editor. La app no puede llamarla.

## 2. Correr la app

```bash
cp .env.example .env               # completar con la URL y la publishable key
npm install --legacy-peer-deps     # npm 10.9 tiene un bug con Nuxt 4 sin esta opción
npm run dev
```

> Node: Nuxt 4.6 pide Node ≥ 22.21. Con 22.14 funciona, pero avisa. Conviene actualizar.

## 3. Deploy en Vercel

1. Subí el repo a GitHub e importalo en Vercel. Detecta Nuxt solo.
2. En **Settings → Environment Variables**, cargá `NUXT_PUBLIC_SUPABASE_URL`, `NUXT_PUBLIC_SUPABASE_KEY` y `NUXT_PUBLIC_TRIP_SLUG=viaje-2026`.
3. El plan free de Supabase pausa el proyecto después de 7 días sin uso. Si pasa, entrá al dashboard y tocá **Restore**. Durante el viaje se usa todos los días, así que no debería pausarse.

## 4. El aviso de las 20hs

Cada 10 minutos la base (`pg_cron`) llama a la función `avisos`, que le manda una notificación a quien le falte la foto o el sobre del día cuando son las 20 donde está. Es un aviso por persona por día. Hasta completar estos pasos no hace nada, y el resto de la app anda igual.

1. Generá las claves con `npx web-push generate-vapid-keys`. La pública también va en `nuxt.config.ts` (`runtimeConfig.public.vapidKey`): si la cambiás, cada una tiene que volver a activar el aviso.
2. Guardalas en `supabase/functions/.env` (no va al repo) como `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (una URL o un `mailto:`) y `AVISOS_SECRET` (cualquier texto largo al azar).
3. Publicá la función:
   ```bash
   supabase secrets set --env-file supabase/functions/.env --project-ref TU_PROYECTO
   supabase functions deploy avisos --project-ref TU_PROYECTO
   ```
4. En el **SQL Editor**, decile a la base a dónde llamar:
   ```sql
   select vault.create_secret('https://TU_PROYECTO.supabase.co/functions/v1/avisos', 'avisos_url');
   select vault.create_secret('EL_MISMO_AVISOS_SECRET', 'avisos_secret');
   ```
5. Cada una lo activa en **Más → Aviso de las 20hs**. En iPhone primero hay que agregar la app a la pantalla de inicio y abrirla desde ahí.

## 5. Invitar a las chicas

1. Pasales el link de la app y el PIN del grupo por privado.
2. Cada una abre la app, toca su nombre y pone el PIN (distingue mayúsculas de minúsculas).
3. Queda guardado en el celular: la próxima vez entra directo, aunque no tenga señal.
4. Cada una la agrega a la pantalla de inicio del iPhone: **Compartir → Agregar a inicio**. Así abre como una app y el celular no borra los datos guardados.

---

## Cómo está hecho

### Datos
- Todo cuelga de `trips`, así la base sirve para más de un viaje.
- Los montos son enteros en unidades menores (`bigint`): no se usan floats en ningún paso.
- Los horarios se guardan en UTC (`timestamptz`) junto con la zona IANA del lugar.
- Cada gasto es una sola fila. Quién pagó (`payers`) y cómo se dividió (`shares`) van en `jsonb`, así se guarda y sincroniza todo junto. Un trigger valida que lo pagado y lo dividido sumen el total.
- Cada etapa (capítulo) tiene quiénes van (`chapters.member_ids`; vacío = todas). A cada una se le ocultan las etapas donde no está (días, traslados, alojamientos, planes, votaciones, comidas, info por país y gastos donde no participa) y los gastos nuevos se dividen entre las que van a esa etapa. Los balances usan todos los gastos. Es lo que se muestra, no un permiso de la base. Se edita tocando los avatares de cada etapa en Itinerario.
- Los borrados son lógicos (`deleted_at`). `activity_log` guarda quién hizo cada cambio y cómo estaba antes, y se puede volver a una versión anterior desde la app.

### Seguridad
- Cada celular inicia una sesión anónima de Supabase. Para vincularla con una integrante usa la RPC `join_with_pin` (nombre + PIN, con bcrypt y límite de 5 intentos cada 10 minutos) (en la base también existe `redeem_invite`, para links personales, pero la app ya no lo usa).
- Las policies RLS hacen que solo las integrantes del viaje lean y escriban. No hay `DELETE`.
- Los votos solo los puede editar su dueña.
- Los sobres de las demás no se pueden leer hasta el último día, y la wishlist nunca: lo controla la base, no la pantalla. Por eso ninguno de los dos queda en `activity_log`, que leen todas.
- Storage es privado, con rutas `{trip_id}/…`.

### Offline y sync (`app/sync`)
- **Lectura:** la UI siempre lee de IndexedDB.
- **Escritura:** cada cambio se guarda al instante en el celular y entra a una cola (`outbox`), que se manda en orden cuando hay señal. Los ids se generan en el celular, así que reintentar no duplica nada.
- **Conflictos:** gana la edición más reciente según cuándo se hizo (`client_updated_at`), no según cuándo llegó. Si alguien más había editado lo mismo, aparece un aviso. Nada se pierde, porque queda en el historial.
- **Bajada de cambios:** se trae solo lo que cambió (por `updated_at`, con 2 minutos de margen). Con conexión, Realtime avisa al instante **qué tabla** cambió y se baja con la consulta normal. Las filas que trae el aviso no se usan: las columnas `char(3)` llegan cortadas (`"E"` por `"EUR"`). Además, la credencial se carga antes de conectarse: sin ella el servidor acepta la conexión pero no manda nada.
- **Cuándo sincroniza:** al abrir la app, al volver la señal, al volver a la app, después de cada cambio y cada 30 segundos. iPhone no tiene sincronización en segundo plano, por eso se manda al abrir.
- **Archivos:** quedan guardados en el celular. Las fotos se achican antes de subirse. Si uno todavía no se subió, la lista lo dice; se sube solo al abrir la app con señal. **Más → Bajar todo** descarga lo que falte para usar sin conexión.

### Cámara descartable (`/camara`)
- **A ciegas de verdad.** La cámara se abre con `getUserMedia` y el `<video>` va tapado: hace falta para poder sacar la foto, pero nunca se muestra. Al disparar hay flash blanco y vibración, y nada más.
- **El rollo** da una foto por cada día que cada una esté en el viaje (según sus etapas). Las que no se usan se acumulan: tres días sin disparar son cuatro fotos el cuarto día. Al volver, el rollo se cierra. La cuenta vive en `shared/camera/roll.ts`.
- **Dónde fue cada una.** El GPS se guarda en el momento del disparo (anda sin señal); el nombre del punto se averigua después con wifi contra Nominatim (OpenStreetMap), y si ahí no hay nada con nombre se cae a la calle, al barrio y por último a la ciudad de la etapa (`shared/camera/place.ts`).
- **El revelado** se destraba el último día del viaje del grupo —no el de cada una, para no espoilearle el final a la que sigue viajando— y es una sola ceremonia: las fotos se abren de a una, en el orden en que se sacaron, mezcladas las de las seis. La puede ir pasando cualquiera: `revealed_at` se sincroniza y les aparece a todas.
- **El álbum** queda ordenado por ciudad, con el mapa de cada una y las fotos pinchadas donde se sacaron. El mapa no usa ninguna librería: son mosaicos de OpenStreetMap puestos en una grilla, con las cuentas en `shared/camera/map.ts`.
- **Hasta dónde llega el secreto.** Las fotos de las demás sí quedan escondidas: `app/sync/files.ts` las baja recién cuando hay que mostrarlas, y **Bajar todo** se saltea las que no están reveladas. La propia, en cambio, está en el IndexedDB de ese mismo celular, así que no espiarla es un acuerdo del grupo y no una garantía técnica (y `/?fecha=` adelanta la fecha).

### Sobres del día (`/sobres`)
- Cada día cada una recibe un sobre distinto al de las otras. Si no lo contesta antes de la medianoche, se pierde. Reemplazan al diario.
- El mazo está en `shared/envelopes/deck.ts` (ahí se editan los textos). El reparto (`assign.ts`) sale de una cuenta fija y no de la base, así que los seis celulares llegan al mismo resultado sin señal. No cambies los `id` de las cartas ni agregues o saques una vez empezado el viaje: cambiaría el reparto.
- El último día se abren todos juntos en `/sobres/final`, día por día.

### Ruleta y juegos (`/ruleta`, `/juegos`)
- En la ruleta se elige entre quiénes y si sale una o las divide en parejas o en tríos. Siempre es al azar: lo que salió antes no cuenta. El resultado les aparece a todas a la vez.
- **Impostor**, **Heads Up** y **Mímica** se juegan en un solo celular y sin señal. Las palabras están en `shared/games/words.ts`. En Heads Up, si el celular no detecta la inclinación, otra toca la pantalla.
- **Make it Meme** necesita señal: las plantillas vienen de `api.imgflip.com`. Mientras hay partida se consulta cada 4 segundos por si falla el tiempo real.
- La tabla general y los mejores memes aparecen la última noche.

### Qué comer (pestaña de Planes) y wishlist (`/wishlist`)
- Las comidas de cada ciudad se cargan con la migración `…14_que_comer.sql` y después se editan desde la app. La wishlist es privada de cada una.

### Carpetas
```
app/            pantallas, componentes, composables, sync (Dexie + cola + bajada de cambios)
shared/money    lógica de gastos (funciones puras, testeadas)
shared/time     zonas horarias y calendario del viaje
shared/plans    votaciones
shared/camera   rollo, nombre del lugar y mapa de la cámara descartable
shared/envelopes  mazo y reparto de los sobres
shared/roulette sorteos con memoria
shared/games    palabras, inclinación, reglas de Make it Meme y puntajes
app/service-worker  app guardada para usar sin señal + notificaciones
supabase/       migraciones + seed + función avisos
tests/db        integración contra Supabase local (RLS, PIN, links, validaciones)
tests/e2e       Playwright en iPhone 14 y Pixel 7
```

## Tests

```bash
npm test                     # unitarios: gastos, redondeo, deudas, monedas, zonas horarias, sync, votos, cámara
supabase start               # Supabase local (Docker)
TEST_PIN=123456 npm run test:db     # seguridad de la base (el PIN local se setea con set_trip_pin)

# La app queda apuntando a la base con la que se construye: para los e2e, siempre la local
NUXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:55421 NUXT_PUBLIC_SUPABASE_KEY=<publishable local> npm run build
PORT=3200 node .output/server/index.mjs
E2E_BASE_URL=http://localhost:3200 TEST_PIN=123456 npm run test:e2e
```

Los e2e crean datos, así que nunca van contra producción: el navegador de Playwright tiene bloqueado `*.supabase.co`.

### Ver la app en otra fecha

Agregá `/?fecha=2027-01-06` al link para verla como ese día, y `/?fecha=hoy` para volver. Los sobres, sorteos, partidas y fotos que cargues así quedan solo en ese celular y se borran al volver a la fecha real (`app/utils/lab.ts`). Todo lo demás, incluido Make it Meme, se guarda de verdad.

## Datos pendientes (se completan desde la app)
- Alojamiento de Israel (30/12 → 02/01).
- Alojamiento de Madrid (02/01 → 05/01).
- Vuelo de vuelta desde Roma.
- Horas de llegada de IB1874, IB1217 y del micro a Roma.
- Direcciones, horarios de check-in, wifi y códigos de los alojamientos.
- Itinerario de Taglit (lo carga el programa).
- Info por país marcada "Falta verificar": emergencias, consulados, transporte y propinas.
