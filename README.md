# GlobalNews

Portal web de noticias desarrollado para el curso **Programación en Ambiente Web II (III Cuatrimestre 2026)**. Incluye registro con planes de suscripción, tres roles (cliente, cliente publicitario y administrador), CRUD de noticias y categorías con imagen y mapa, módulo de publicidad con pago simulado y widgets de clima y tipo de cambio.

- Carpeta del proyecto: `ProyectoFinal-Integrantes`
- Manual de usuario (PDF con capturas, perfiles Cliente, Cliente Publicitario y Administrador): [`docs/Manual-de-Usuario.pdf`](docs/Manual-de-Usuario.pdf) (fuente en [`docs/manual-usuario.md`](docs/manual-usuario.md))
- Arquitectura y modelo de datos: [`docs/architecture.md`](docs/architecture.md)
- Identidad visual (logo, paleta, contraste): [`docs/brand.md`](docs/brand.md)

## Contenido

1. [Stack tecnológico](#stack-tecnológico)
2. [Funcionalidades y requerimientos del proyecto](#funcionalidades-y-requerimientos-del-proyecto)
3. [Estructura de carpetas y arquitectura](#estructura-de-carpetas-y-arquitectura)
4. [Requisitos previos](#requisitos-previos)
5. [Instalación](#instalación)
6. [Variables de entorno (`.env`)](#variables-de-entorno-env)
7. [Base de datos con PostgreSQL real](#base-de-datos-con-postgresql-real)
8. [Comandos](#comandos)
9. [Modo demo](#modo-demo)
10. [Docker](#docker)
11. [Pruebas](#pruebas)
12. [APIs externas](#apis-externas)
13. [Limitaciones conocidas](#limitaciones-conocidas)
14. [Cómo defender este proyecto (preguntas y respuestas)](#cómo-defender-este-proyecto-preguntas-y-respuestas)

## Stack tecnológico

| Capa | Tecnología |
| --- | --- |
| Servidor | Node.js (>= 20; probado con 24), Express 5, TypeScript en modo estricto |
| Base de datos | PostgreSQL con el cliente `pg` y SQL con parámetros (sin ORM) |
| Vistas | EJS + Bootstrap 5 (CDN con SRI) + `theme.css` propio |
| Validación | Zod |
| Autenticación | bcrypt (`bcryptjs`, costo 10), JWT (`jsonwebtoken`) en cookie `httpOnly` |
| Archivos | `multer` (portadas de noticias e imágenes de anuncios) |
| Mapas | Leaflet + OpenStreetMap (CDN) |
| Pruebas | Vitest + Supertest + pg-mem (PostgreSQL en memoria) |

## Funcionalidades y requerimientos del proyecto

| Requerimiento del enunciado | Cómo se cumple |
| --- | --- |
| Registro e inicio de sesión con hash de contraseñas; 3 planes de suscripción | `/register`, `/login`. Contraseñas con bcrypt. Planes `free`, `standard` y `premium` (tabla `plans`), elegidos al registrarse y visibles en `/plans`. |
| Rol **cliente**: navegar, buscar y filtrar noticias | Portada `/` con búsqueda por título, contenido o palabra clave y filtro por categoría; detalle en `/news/:id`. |
| Rol **cliente publicitario**: elegir paquete, cargar contenido, pagar; queda "Pendiente de revisión" | `/ads/packages` -> `/ads/new` -> `/ads/:id/pay` -> `/ads/mine`. Tipos de anuncio: perfil de negocio, producto, publirreportaje. Pago simulado. |
| Rol **administrador**: CRUD exclusivo de noticias y categorías | Todo `/admin/*` exige rol `admin`. Además revisa anuncios (aprobar o rechazar con motivo). |
| Noticias con título, contenido, imagen, categoría y palabras clave | Formulario `/admin/news/new` (imagen JPG/PNG/WEBP hasta 2 MB, categoría obligatoria, palabras clave separadas por comas). |
| Noticias con ubicación y mapa (API) | Latitud, longitud y nombre del lugar; mapa Leaflet + OpenStreetMap (clic para fijar el punto en el formulario y mapa en el detalle). |
| Esquema relacional con claves primarias y foráneas | `db/schema.sql`: 9 tablas con PK, FK, `UNIQUE`, `CHECK` e índices. Ver [`docs/architecture.md`](docs/architecture.md). |
| Widgets con API externas (carga y errores sin romper el portal) | Clima (Open-Meteo) y tipo de cambio (open.er-api.com) en la portada, con estado de carga, error con botón "Reintentar", tiempo máximo de 6 s y caché de 10 minutos. |
| Manejo integral de errores (400, 401, 403, 404, 500) | `AppError` + un único `errorHandler` central. Páginas HTML con `error.ejs` y respuestas JSON para `/api`. |
| Logo y paleta de colores aplicados de forma consistente | Logo SVG en navbar, footer y favicon; paleta como variables CSS en `src/public/css/theme.css` (contraste AA documentado en `docs/brand.md`). |
| Documentación | Este README, manual de usuario en PDF, `docs/architecture.md` y comentarios en las funciones complejas. |

Contenido premium: una noticia marcada como premium solo la pueden leer los usuarios con plan `standard` o `premium` y los administradores. Un visitante anónimo es redirigido a `/login`; un usuario con plan `free` recibe la página 403 "Contenido premium". En listados la vista previa del texto se oculta para quien no tiene acceso.

## Estructura de carpetas y arquitectura

```
ProyectoFinal-Integrantes/
├── db/
│   ├── schema.sql          Esquema relacional (idempotente)
│   ├── seed.sql            Roles, planes, categorías, paquetes de anuncios, palabras clave
│   └── seed_news.sql       Noticias de ejemplo (solo si la tabla news está vacía)
├── docs/                   architecture.md, brand.md, manual de usuario y capturas
├── scripts/                screenshots.mjs, build-manual.mjs (documentación)
├── src/
│   ├── server.ts           Arranque: lee .env, crea el Pool y levanta Express
│   ├── app.ts              createApp(pool, opciones): middlewares, rutas, 404 y errores
│   ├── demo.ts             Modo demo con pg-mem (solo desarrollo)
│   ├── config/             env.ts (validación de .env con Zod), authCookie.ts
│   ├── routes/             Definición de URLs y qué middleware protege cada una
│   ├── controllers/        Traducen HTTP a llamadas de servicio y eligen la vista
│   ├── services/           Reglas de negocio (auth, noticias, anuncios, pagos, subidas)
│   ├── models/             Único lugar con SQL (consultas parametrizadas)
│   ├── validators/         Esquemas Zod de formularios y query strings
│   ├── middlewares/        authenticate, requireAuth, requireRole, validate, flash, errorHandler
│   ├── errors/             AppError y subclases (400/401/402/403/404/409)
│   ├── db/                 pool.ts, init.ts, cli.ts (db:init, db:seed), transaction.ts
│   ├── types/              Tipos compartidos
│   ├── views/              Plantillas EJS (públicas, auth, ads/, admin/, partials/)
│   └── public/             css/, js/ (widgets, mapa), img/ (logo), uploads/
└── tests/                  Vitest + Supertest + pg-mem
```

### Capas y flujo de una petición

```
Navegador
   │  HTTP
   ▼
app.ts: json/urlencoded -> cookie-parser -> static -> authenticate -> flash
   │
   ▼
routes/*.ts          ¿qué URL es y quién puede entrar? (requireAuth / requireRole / validate)
   ▼
controllers/*.ts     lee la petición validada, llama al servicio, renderiza EJS o responde JSON
   ▼
services/*.ts        reglas de negocio (premium, estados del anuncio, pago, transacciones)
   ▼
models/*.ts          SQL con parámetros ($1, $2, ...) sobre el Pool de pg
   ▼
PostgreSQL

Cualquier error (lanzado o rechazado) -> notFound / errorHandler central
```

- **Inyección del Pool.** `createApp(pool, opciones)` recibe el `Pool`; así las pruebas inyectan pg-mem sin cambiar código.
- **Manejo de errores.** Los errores esperados son subclases de `AppError` (con su código HTTP). `asyncHandler` envía los rechazos de promesas al `errorHandler`. Un error desconocido se registra en consola y se responde 500 con un mensaje genérico, sin exponer detalles internos. Las rutas `/api` (o peticiones que prefieren JSON) responden `{ "error": { "status", "message", "details?" } }`; el resto renderiza `error.ejs`.
- **Validación.** Esquemas Zod en `src/validators`; el middleware `validate` rechaza la entrada inválida con 400 antes de llegar al controlador. Los formularios vuelven a mostrarse con el mensaje junto a cada campo.
- **Autenticación y roles.** Al iniciar sesión se firma un JWT (HS256, `JWT_EXPIRES_IN`) y se guarda en la cookie `token` (`httpOnly`, `SameSite=Lax`, `Secure` en producción). `authenticate` corre en cada petición, carga el usuario en `res.locals.user` y nunca rechaza (las páginas públicas siguen funcionando); `requireAuth` redirige a `/login` (o 401 en `/api`) y `requireRole('admin' | 'advertiser')` responde 403 si el rol no corresponde. Solo se puede registrar `client` o `advertiser`; `admin` se crea con el seed.
- **Control de acceso premium.** `src/services/accessPolicy.ts` (`canReadPremium`) es el único lugar que decide quién lee noticias premium.
- **Anuncios: máquina de estados.** Estado `pending | approved | rejected` y pago `unpaid | paid`. Un anuncio nuevo queda `pending` y `unpaid`; el dueño puede editarlo mientras esté `pending` o `rejected` (al editar uno rechazado vuelve a `pending`); solo puede pagar una vez y no estando rechazado; el administrador solo aprueba un anuncio `pending` ya pagado y solo rechaza uno `pending` con un motivo. Al aprobar se calcula `ends_at` (aprobación + duración del paquete) y el anuncio se muestra en la portada hasta esa fecha. Cada transición también se protege en el SQL del modelo (`UPDATE ... WHERE status = ...`), para que dos peticiones simultáneas no se salten una regla.
- **Pago simulado.** `PaymentGateway` es la interfaz que implementaría un proveedor real; solo existe `createMockPaymentGateway`. Se valida el número con Luhn (13 a 19 dígitos), el vencimiento (`MM/AA`) y el CVC; el monto se toma del paquete en el servidor, nunca del formulario; solo se guardan los **últimos 4 dígitos**. La tarjeta `4000 0000 0000 0002` simula un rechazo (402); cualquier otro número válido se aprueba. No se realiza ningún cobro real.
- **Subidas.** `multer` en memoria (máximo 2 MB); se comprueba el tipo MIME y además los primeros bytes del archivo (JPG, PNG, WEBP). El archivo se guarda con un nombre aleatorio de 32 caracteres hexadecimales en `src/public/uploads/`.

## Requisitos previos

- Node.js 20 o superior (desarrollado con Node 24) y npm.
- PostgreSQL, local o en Docker (`docker-compose.yml` usa la imagen `postgres:16`; el esquema usa SQL estándar).
- Navegador moderno con acceso a internet para Bootstrap, Leaflet, las fuentes y los widgets (el portal sigue funcionando si alguno falla, pero se verá degradado).

## Instalación

```bash
# 1. Clonar o descomprimir el proyecto y entrar a la carpeta
cd ProyectoFinal-Integrantes

# 2. Instalar dependencias
npm install

# 3. Crear el archivo de configuración y editar JWT_SECRET y DATABASE_URL
cp .env.example .env          # en Windows PowerShell: Copy-Item .env.example .env

# 4. Preparar la base de datos (ver la sección siguiente)
npm run db:init
npm run db:seed

# 5. Iniciar en modo desarrollo
npm run dev
```

Abrir <http://localhost:3000>. Para producción: `npm run build` y luego `npm start`.

## Variables de entorno (`.env`)

`src/config/env.ts` valida estas variables al arrancar (con Zod) y el proceso se detiene con un mensaje claro si falta alguna obligatoria o es inválida. `.env.example` contiene todas.

| Variable | Obligatoria | Valor por defecto | Descripción |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | Puerto HTTP (1 a 65535). |
| `NODE_ENV` | No | `development` | `development`, `test` o `production`. En `production` la cookie de sesión se marca `Secure` (requiere HTTPS, salvo en `localhost` en navegadores modernos). |
| `DATABASE_URL` | Sí | (ninguno) | Cadena de conexión, p. ej. `postgres://globalnews:globalnews@localhost:5432/globalnews`. |
| `JWT_SECRET` | Sí | (ninguno) | Secreto para firmar los JWT, **mínimo 32 caracteres**. Genera uno con `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. |
| `JWT_EXPIRES_IN` | No | `2h` | Duración de la sesión (formato de `jsonwebtoken`: `15m`, `2h`, `7d`). |

`.env` está en `.gitignore`: nunca se sube al repositorio. Con Docker Compose, `JWT_SECRET` se toma de este mismo `.env`; además `docker-compose.yml` acepta (como variables del entorno o en `.env`, la aplicación no las lee) `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` y `APP_PORT`, todas con valor por defecto (`globalnews` y `3000`), de modo que `DATABASE_URL` de `.env.example` funciona sin cambios con el servicio `db`.

## Base de datos con PostgreSQL real

1. Crear la base y el usuario (opción A con `psql`, opción B con Docker):

   ```bash
   # A) PostgreSQL instalado localmente
   psql -U postgres -c "CREATE USER globalnews WITH PASSWORD 'globalnews';"
   psql -U postgres -c "CREATE DATABASE globalnews OWNER globalnews;"

   # B) Solo la base de datos en Docker (ver sección Docker)
   docker compose up -d db
   ```

2. Configurar `DATABASE_URL` en `.env` con esos datos.
3. Crear las tablas: `npm run db:init` (ejecuta `db/schema.sql`; si la tabla `roles` ya existe, no vuelve a aplicar el esquema).
4. Cargar datos iniciales: `npm run db:seed` (también crea el esquema si falta). Es repetible: no duplica datos. Inserta:
   - roles `client`, `advertiser`, `admin` y los 3 planes (`free` 0 USD, `standard` 4.99 USD, `premium` 9.99 USD);
   - 5 categorías (World, Technology, Sports, Economy, Culture), 3 paquetes de anuncios (Basic 19.99 USD por 7 días, Plus 39.99 USD por 15 días, Pro 69.99 USD por 30 días) y palabras clave;
   - el administrador `admin@globalnews.test` / `Admin123!` (contraseña con bcrypt);
   - 4 noticias de ejemplo si la tabla `news` está vacía.

   **Cambia la contraseña del administrador de ejemplo antes de usar el sistema fuera de un entorno de pruebas** (la aplicación no incluye una pantalla para cambiarla; se hace con un `UPDATE` sobre `users.password_hash` con un hash de bcrypt).

### Migración de bases de datos creadas antes de los últimos cambios

`db/schema.sql` usa `CREATE TABLE IF NOT EXISTS`, por lo que **no modifica tablas que ya existen**. Si creaste la base con una versión anterior del esquema, ejecuta (una sola vez) los `ALTER TABLE` correspondientes:

```sql
-- Categorías: descripción opcional
ALTER TABLE categories ADD COLUMN description VARCHAR(255);

-- Módulo de publicidad: columnas adicionales de ad_submissions
ALTER TABLE ad_submissions ADD COLUMN contact_email VARCHAR(255);
ALTER TABLE ad_submissions ADD COLUMN contact_phone VARCHAR(30);
ALTER TABLE ad_submissions ADD COLUMN product_price_usd NUMERIC(10, 2);
ALTER TABLE ad_submissions ADD COLUMN paid_at TIMESTAMP;
ALTER TABLE ad_submissions ADD COLUMN ends_at TIMESTAMP;
```

En una base nueva no hace falta nada: `db:init` ya crea todo. Si prefieres empezar de cero: `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` y vuelve a ejecutar `npm run db:init` y `npm run db:seed`.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Servidor en modo desarrollo con recarga automática (`tsx watch src/server.ts`). |
| `npm run build` | Compila TypeScript a `dist/` (`tsc -p tsconfig.build.json`; excluye `src/demo.ts`). |
| `npm start` | Ejecuta la versión compilada (`node dist/server.js`); requiere `npm run build` previo. Las vistas y los archivos estáticos se leen de `src/`. |
| `npm test` | Ejecuta todas las pruebas (`vitest run`). |
| `npm run db:init` | Crea el esquema en la base indicada por `DATABASE_URL`. |
| `npm run db:seed` | Crea el esquema si falta y carga los datos iniciales. |
| `npm run demo` | Modo demo sin PostgreSQL (ver abajo). |
| `npx tsc --noEmit` | Verifica los tipos (incluye las pruebas). |
| `node scripts/screenshots.mjs` | Regenera las capturas del manual (requiere `npm run demo` activo y Microsoft Edge). |
| `node scripts/build-manual.mjs` | Regenera `docs/Manual-de-Usuario.pdf` a partir de `docs/manual-usuario.md`. |

Rutas útiles: `/` (portada), `/login`, `/register`, `/plans`, `/ads/packages`, `/admin` (administrador), `/api/news` (listado JSON con `q`, `category`, `page`, `pageSize`) y `/health` (comprobación de estado).

## Modo demo

`npm run demo` arranca la aplicación real sobre **pg-mem**, una emulación de PostgreSQL en memoria, en <http://localhost:3000>. No necesita PostgreSQL, Docker ni `.env`. Carga el esquema, los datos de `db/seed*.sql`, noticias de ejemplo en español (algunas premium y con mapa) y dos anuncios (uno pendiente y uno aprobado).

| Perfil | Correo | Contraseña |
| --- | --- | --- |
| Administrador | `admin@globalnews.test` | `Admin123!` |
| Cliente (plan Estándar) | `lector@globalnews.test` | `Lector123!` |
| Cliente publicitario | `anunciante@globalnews.test` | `Anunciante123!` |

**Solo para demostraciones y capturas.** Los datos se pierden al detener el proceso, el secreto JWT está escrito en el código y las credenciales son públicas. Nunca lo uses en producción; por eso `src/demo.ts` queda fuera de `npm run build`. Las imágenes que se suban en este modo sí se guardan en `src/public/uploads/` (no se versionan).

## Docker

El archivo `docker-compose.yml` define:

- `db`: PostgreSQL 16 con volumen persistente y healthcheck (puerto 5432).
- `app`: la aplicación construida con el `Dockerfile` multi-etapa (`npm run build`); al iniciar ejecuta `node dist/db/cli.js seed` (crea el esquema y los datos iniciales, repetible) y luego `node dist/server.js`. Las imágenes subidas se guardan en el volumen `uploads`.

```bash
cp .env.example .env     # Compose exige JWT_SECRET definido, incluso para levantar solo `db`

# Solo la base de datos, para trabajar con npm run dev
docker compose up -d db
npm run db:init && npm run db:seed && npm run dev

# Base de datos + aplicación (http://localhost:3000)
docker compose up --build
```

> Estos archivos se escribieron sin un daemon de Docker disponible: solo se verificó que `docker compose config` interpreta el YAML y las variables, pero **no se construyó la imagen ni se levantaron los contenedores** (`docker compose up` no se ejecutó) en el entorno de desarrollo del proyecto. Si algo falla al levantarlo, el flujo "PostgreSQL local + `npm run dev`" descrito arriba no depende de Docker.

Con `NODE_ENV=production` (valor del servicio `app`) la cookie de sesión es `Secure`: usa `http://localhost:3000` (los navegadores modernos la aceptan en `localhost`) o publica la aplicación detrás de HTTPS.

## Pruebas

```bash
npm test
```

Hay 22 archivos de prueba (Vitest + Supertest) que cubren configuración, esquema, autenticación y roles, noticias y categorías, subidas, anuncios y pago simulado, manejo de errores, layout y widgets. Se escribieron siguiendo TDD (primero la prueba que falla).

Estrategia: las pruebas **no usan una base PostgreSQL real**. Cada archivo crea una base **pg-mem** nueva (`tests/helpers/testDb.ts`), aplica `db/schema.sql` y `db/seed.sql`, e inyecta ese `Pool` en `createApp`. Es rápido y no requiere servicios externos, pero pg-mem no es PostgreSQL: el SQL se mantiene en un subconjunto que ambos entienden y la función `strpos` (usada por la búsqueda y que PostgreSQL ya trae) se registra como suplente en `tests/helpers/testDb.ts` y en el modo demo. El comportamiento contra un PostgreSQL real no se ejecuta en las pruebas; se verifica manualmente siguiendo las instrucciones de este README. Las llamadas a las APIs externas de los widgets se prueban con funciones puras y un `fetch` simulado, sin red.

## APIs externas

| API | Uso | Clave |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) (`api.open-meteo.com`) | Temperatura y condición actual en el widget de clima. Por defecto San José, Costa Rica; el botón "Usar mi ubicación" pide la ubicación del navegador. | No necesita clave. |
| [ExchangeRate-API, endpoint abierto](https://www.exchangerate-api.com/docs/free) (`open.er-api.com`) | Cuánto equivale 1 USD en CRC, EUR y MXN. | No necesita clave. |
| [OpenStreetMap](https://www.openstreetmap.org/) + [Leaflet](https://leafletjs.com/) (CDN `unpkg.com`) | Mapas de las noticias con ubicación. | No necesita clave. |
| Bootstrap 5 (CDN `jsdelivr`) y Google Fonts | Estilos y tipografías. | No aplica. |

Las llamadas a clima y tipo de cambio se hacen desde el navegador (`src/public/js/widgets.js`), no desde el servidor. Si una API falla o tarda más de 6 segundos, solo ese widget muestra un mensaje de error con el botón "Reintentar"; el resto de la página no se ve afectado.

## Limitaciones conocidas

- **El pago es simulado.** No hay pasarela real ni se cobra nada; solo se guardan los últimos 4 dígitos de la tarjeta. Los planes de suscripción tampoco se cobran: el plan se elige al registrarse y no hay pantalla para cambiarlo después.
- **CSRF.** No hay tokens CSRF; la mitigación es la cookie de sesión `SameSite=Lax` (el navegador no la envía en peticiones POST entre sitios). No protege contra todos los escenarios (por ejemplo, subdominios hermanos o navegadores muy antiguos).
- **Las imágenes subidas se guardan en el disco local** (`src/public/uploads/`), no en un almacenamiento externo: no sirven tal cual con varias instancias del servidor ni en plataformas de disco efímero. En Docker se conservan con el volumen `uploads`.
- Sin limitación de intentos de inicio de sesión (rate limiting) ni recuperación de contraseña.
- Las pruebas usan pg-mem, no PostgreSQL real (ver Pruebas).
- La interfaz está en español; las 4 noticias que carga `db:seed` están en inglés (son datos de ejemplo).
- Leaflet y Bootstrap se cargan desde un CDN: sin internet el mapa muestra un aviso y se pueden escribir las coordenadas a mano.

## Cómo defender este proyecto (preguntas y respuestas)

**¿Por qué separar en rutas, controladores, servicios y modelos?** Cada capa tiene una sola responsabilidad: las rutas dicen qué URL existe y quién entra; el controlador traduce HTTP; el servicio contiene las reglas de negocio (premium, estados del anuncio, pago) y no sabe de `req`/`res`; el modelo es el único que escribe SQL. Así se prueba cada regla sin levantar el servidor y se puede cambiar la base de datos o la vista sin tocar la lógica.

**¿Por qué SQL con parámetros y no un ORM?** El enunciado pide diseñar el esquema relacional, y escribir el SQL muestra el control sobre las claves, las transacciones y las consultas. Todas las consultas usan parámetros (`$1`, `$2`), así que la entrada del usuario nunca se concatena en el SQL y se evita la inyección SQL. El costo es más código repetitivo que con un ORM; se reduce con funciones pequeñas por modelo.

**¿Por qué JWT en una cookie `httpOnly`?** Con `httpOnly` el JavaScript de la página no puede leer el token, lo que limita el robo por XSS (un `localStorage` sí sería legible). `SameSite=Lax` frena el envío de la cookie en POST entre sitios y `Secure` se activa en producción. El JWT permite una sesión sin estado en el servidor; a cambio, no se puede revocar antes de que expire (por eso dura 2 horas por defecto). En cada petición se vuelve a cargar al usuario de la base, así que un cambio de rol o de plan se aplica de inmediato.

**¿Por qué Zod?** Valida en tiempo de ejecución y a la vez da el tipo de TypeScript (`z.infer`), de modo que el tipo y la validación no se desincronizan. Se usa para el `.env` (falla rápido al arrancar), los formularios y las query strings. También elimina campos desconocidos: un `role_id` o un `status` enviado por el cliente se descarta (protección contra asignación masiva).

**¿Por qué bcrypt?** Es un hash lento y con sal diseñado para contraseñas; el costo 10 hace caro el ataque por fuerza bruta. Se usa `bcryptjs` (JavaScript puro) para no depender de compilar módulos nativos. El inicio de sesión devuelve el mismo mensaje y hace una comparación bcrypt también cuando el correo no existe, para no revelar qué correos están registrados. Se limita la contraseña a 72 caracteres porque bcrypt ignora el resto.

**¿Por qué esas claves foráneas y reglas `ON DELETE`?** `users` y `news` usan `RESTRICT` hacia roles, planes, categorías y autores: no se puede borrar una categoría con noticias ni un autor con noticias, así que el contenido no se pierde ni queda huérfano en silencio. `news_keywords` usa `CASCADE`: al borrar una noticia desaparecen sus relaciones (la palabra clave se conserva). `ad_submissions.advertiser_id` usa `CASCADE` (si se elimina al anunciante se van sus anuncios) y `reviewed_by` usa `SET NULL` (si se elimina al administrador revisor se conserva el historial del anuncio). Las restricciones `CHECK` validan roles, planes, estados, rangos de latitud y longitud, y precios positivos directamente en la base.

**¿Qué pasa si falla la base de datos o llega una entrada inválida?** Las entradas inválidas se rechazan con 400 y un mensaje claro; un recurso inexistente da 404; sin sesión se redirige a `/login` (o 401 en `/api`); un rol incorrecto da 403. Un error inesperado (por ejemplo, la base caída) llega al `errorHandler`, se registra en consola y se responde 500 con un mensaje genérico; el proceso no se cae. Un correo duplicado, incluso con dos registros simultáneos, termina en 409 gracias a la restricción `UNIQUE`.

**¿Por qué el pago es una interfaz (`PaymentGateway`)?** Para que sustituir el simulador por un proveedor real (Stripe, PayPal) sea implementar una sola interfaz, sin tocar el servicio de anuncios, y para que las pruebas puedan forzar aprobaciones o rechazos. El monto siempre sale del paquete en el servidor.

**¿Cómo se evita saltarse la revisión de un anuncio?** Las reglas de estado están en `adService` y además se repiten en la cláusula `WHERE` de cada `UPDATE`, de modo que ni una petición manual ni dos peticiones simultáneas pueden aprobar un anuncio sin pagar, editar uno ya aprobado o pagar dos veces. Un anunciante que consulta el anuncio de otro recibe 404, para no confirmar que existe.

**¿Por qué las pruebas usan pg-mem y no PostgreSQL?** Para que `npm test` funcione en cualquier equipo sin servicios externos y sea rápido. La limitación está declarada: pg-mem no es PostgreSQL, por lo que el SQL se mantiene en un subconjunto compatible.
