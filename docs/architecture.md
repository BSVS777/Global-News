# Arquitectura de GlobalNews

Resumen técnico de las capas, el flujo de una petición, el modelo de datos y las reglas de negocio más delicadas. Los diagramas usan [Mermaid](https://mermaid.js.org/) (GitHub y la mayoría de los editores de Markdown los dibujan).

## 1. Capas

```mermaid
flowchart TD
    B[Navegador] -->|HTTP| APP[app.ts<br/>json, urlencoded, cookies, static,<br/>authenticate, flash]
    APP --> R[routes<br/>URL, requireAuth / requireRole / validate]
    R --> C[controllers<br/>HTTP a servicio, elige vista EJS o JSON]
    C --> S[services<br/>reglas de negocio]
    S --> M[models<br/>SQL parametrizado]
    M --> DB[(PostgreSQL)]
    C --> V[views EJS + Bootstrap]
    R -.error.-> E[notFound / errorHandler]
    C -.error.-> E
    S -.error.-> E
```

| Capa | Carpeta | Responsabilidad | No debe |
| --- | --- | --- | --- |
| Configuración | `src/config` | Validar `.env` con Zod; opciones de la cookie de sesión | Leer `process.env` fuera de aquí |
| Rutas | `src/routes` | Asociar URL con controlador y declarar protecciones | Contener lógica |
| Middlewares | `src/middlewares` | `authenticate`, `requireAuth`, `requireRole`, `validate`, `flash`, `asyncHandler`, `notFound`, `errorHandler` | Acceder a la base de datos (salvo `authenticate`, que usa el servicio de autenticación) |
| Controladores | `src/controllers` | Leer la petición ya validada, llamar al servicio, renderizar | Escribir SQL o reglas de negocio |
| Servicios | `src/services` | Reglas de negocio, transacciones, pago simulado, subidas | Conocer `req` / `res` |
| Modelos | `src/models` | Única capa con SQL; consultas con parámetros `$n` | Decidir permisos o reglas |
| Validadores | `src/validators` | Esquemas Zod (formularios, query strings) | |
| Errores | `src/errors` | `AppError` y subclases con su código HTTP | |

`createApp(pool, opciones)` en `src/app.ts` recibe el `Pool` de `pg` por inyección: `src/server.ts` pasa el real y las pruebas y el modo demo pasan uno de pg-mem. Las vistas (`src/views`) y los archivos estáticos (`src/public`) se resuelven desde `src/` tanto al ejecutar con `tsx` como desde `dist/`.

## 2. Flujo de una petición

```mermaid
sequenceDiagram
    participant N as Navegador
    participant A as app.ts
    participant R as Ruta + middlewares
    participant C as Controlador
    participant S as Servicio
    participant M as Modelo
    participant D as PostgreSQL
    N->>A: GET /news/12 (cookie token)
    A->>A: authenticate: verifica JWT y carga el usuario
    A->>R: validate(idParamsSchema, params)
    R->>C: detail
    C->>S: newsService.get(12)
    S->>M: findNewsById(pool, 12)
    M->>D: SELECT ... WHERE n.id = $1
    D-->>M: filas
    M-->>S: NewsDetail
    S-->>C: NewsDetail (o NotFoundError)
    C->>C: canReadPremium(usuario)
    C-->>N: 200 news-detail / 302 /login / 403 premium-required
```

Si cualquier paso lanza un `AppError` (o una promesa rechazada dentro de `asyncHandler`), Express salta al `errorHandler`, que responde HTML (`error.ejs`) o JSON según la ruta. Un error que no es `AppError` se registra y se responde 500 genérico.

| Código | Cuándo |
| --- | --- |
| 400 | Entrada inválida (Zod), categoría o paquete inexistente, archivo no permitido |
| 401 | Sin sesión en una ruta `/api` (en páginas se redirige a `/login`) |
| 402 | Tarjeta rechazada en el pago simulado |
| 403 | Rol insuficiente o noticia premium con plan `free` |
| 404 | Recurso inexistente (también el anuncio de otro anunciante) |
| 409 | Correo duplicado, anuncio ya pagado o aprobado, transición de estado no permitida |
| 500 | Error inesperado (mensaje genérico, detalle solo en el log) |

## 3. Modelo de datos

```mermaid
erDiagram
    roles ||--o{ users : "role_id (RESTRICT)"
    plans ||--o{ users : "plan_id (RESTRICT)"
    users ||--o{ news : "author_id (RESTRICT)"
    categories ||--o{ news : "category_id (RESTRICT)"
    news ||--o{ news_keywords : "news_id (CASCADE)"
    keywords ||--o{ news_keywords : "keyword_id (CASCADE)"
    users ||--o{ ad_submissions : "advertiser_id (CASCADE)"
    ad_packages ||--o{ ad_submissions : "package_id (RESTRICT)"
    users |o--o{ ad_submissions : "reviewed_by (SET NULL)"

    roles {
        int id PK
        string name UK
    }
    plans {
        int id PK
        string name UK
        numeric price_usd
        text description
    }
    users {
        int id PK
        string name
        string email UK
        string password_hash
        int role_id FK
        int plan_id FK
        timestamp created_at
    }
    categories {
        int id PK
        string name UK
        string slug UK
        string description
    }
    news {
        int id PK
        string title
        text body
        string image_url
        numeric latitude
        numeric longitude
        string location_name
        boolean is_premium
        int category_id FK
        int author_id FK
        timestamp created_at
        timestamp updated_at
    }
    keywords {
        int id PK
        string name UK
    }
    news_keywords {
        int news_id "PK, FK"
        int keyword_id "PK, FK"
    }
    ad_packages {
        int id PK
        string name UK
        text description
        numeric price_usd
        int duration_days
    }
    ad_submissions {
        int id PK
        int advertiser_id FK
        int package_id FK
        string type
        string title
        text description
        string image_url
        string link_url
        string contact_email
        string contact_phone
        numeric product_price_usd
        string status
        string payment_status
        char card_last4
        numeric amount_usd
        timestamp paid_at
        timestamp ends_at
        int reviewed_by FK
        timestamp reviewed_at
        text review_note
        timestamp created_at
    }
```

Decisiones de integridad (ver comentarios en `db/schema.sql`):

- **`RESTRICT`** en roles, planes, categorías, autores y paquetes: son datos de catálogo o de contenido; borrarlos sin querer dejaría usuarios o noticias huérfanos, así que la base lo impide.
- **`CASCADE`** en `news_keywords` (la relación no tiene sentido sin la noticia o la palabra) y en `ad_submissions.advertiser_id` (los anuncios pertenecen al anunciante).
- **`SET NULL`** en `ad_submissions.reviewed_by`: si se elimina al administrador revisor, el anuncio y su historial se conservan.
- **`CHECK`**: nombres de rol y plan, estado y tipo de anuncio, `payment_status`, precios y duraciones positivos, latitud entre -90 y 90, longitud entre -180 y 180.
- Noticias y palabras clave son una relación muchos a muchos (`news_keywords`, clave primaria compuesta). Las palabras clave son únicas por nombre y se reutilizan.
- Índices en las claves foráneas, en `news.created_at` y `news.title`, y en `ad_submissions.status`.

## 4. Reglas de negocio que conviene conocer

### Acceso premium

`canReadPremium(user)` (`src/services/accessPolicy.ts`): un usuario puede leer noticias premium si es `admin` o si su plan no es `free`.

| Quién | Detalle de una noticia premium | Listados |
| --- | --- | --- |
| Anónimo | 302 a `/login` | Se muestra la tarjeta sin vista previa |
| Cliente con plan `free` | 403, página "Contenido premium" | Sin vista previa |
| Plan `standard`, `premium` o admin | 200 | Con vista previa |

### Estados de un anuncio

```mermaid
stateDiagram-v2
    [*] --> Pendiente_sin_pago: el anunciante envía el contenido
    Pendiente_sin_pago --> Pendiente_sin_pago: editar
    Pendiente_sin_pago --> Pendiente_pagado: pagar (tarjeta aprobada)
    Pendiente_pagado --> Aprobado: admin aprueba (ends_at = ahora + duración)
    Pendiente_pagado --> Rechazado: admin rechaza (motivo obligatorio)
    Pendiente_sin_pago --> Rechazado: admin rechaza (motivo obligatorio)
    Rechazado --> Pendiente_sin_pago: anunciante edita y reenvía (si no había pagado)
    Rechazado --> Pendiente_pagado: anunciante edita y reenvía (si ya había pagado)
    Aprobado --> [*]: visible en la portada hasta ends_at
```

- Estados guardados: `status` (`pending`, `approved`, `rejected`) y `payment_status` (`unpaid`, `paid`).
- Pagar: una sola vez y no estando rechazado. Aprobar: solo `pending` y `paid`. Rechazar: solo `pending`, con motivo.
- Un anuncio aprobado ya no se puede editar.
- Cada transición está protegida dos veces: en `adService` (mensajes claros) y en el `WHERE` del `UPDATE` de `adModel` (atomicidad ante peticiones simultáneas).

### Pago simulado

`adService.pay` toma el precio del paquete en la base de datos, llama a `PaymentGateway.charge` y, si se aprueba, guarda solo `card_last4` y `amount_usd`. El formulario valida el número con el algoritmo de Luhn, la fecha (`MM/AA`, no vencida) y el CVC. La tarjeta `4000000000000002` siempre se rechaza (402); el resto de los números válidos se aprueban. El número completo y el CVC nunca se guardan ni se vuelven a mostrar en el formulario.

### Noticias, palabras clave y transacciones

Crear o editar una noticia escribe la fila de `news` y reemplaza sus palabras clave **dentro de una transacción** (`withTransaction`: `BEGIN` / `COMMIT`, `ROLLBACK` ante cualquier error). Cada palabra clave se inserta con `INSERT ... ON CONFLICT (name) DO UPDATE ... RETURNING id`, de modo que existe una sola fila por nombre aunque dos administradores la creen a la vez.

### Búsqueda y filtros

`/` acepta `q` (texto), `category` (id), `page` y `pageSize`. La búsqueda ignora mayúsculas y coincide con el título, el contenido o una palabra clave, usando `strpos(lower(...))` para que `%`, `_` y `\` se traten como caracteres normales. Los parámetros inválidos no producen error: se usan los valores por defecto.

### Subida de imágenes

`multer` guarda en memoria (máximo 2 MB), se acepta JPG, PNG o WEBP y se comprueba que los primeros bytes del archivo coincidan con el tipo declarado (la extensión y el MIME del cliente no son de fiar). El nombre final es aleatorio (32 caracteres hexadecimales); al reemplazar o borrar, el archivo anterior se elimina solo si su nombre cumple ese patrón.

## 5. Seguridad: resumen

| Tema | Medida |
| --- | --- |
| Contraseñas | bcrypt costo 10; mínimo 8 caracteres con letra y número; máximo 72 |
| Sesión | JWT HS256 en cookie `httpOnly`, `SameSite=Lax`, `Secure` en producción |
| Roles | `requireRole` por router; el rol `admin` no es asignable por registro |
| Asignación masiva | Zod elimina campos desconocidos (`role_id`, `status`, `advertiser_id`) |
| Inyección SQL | Solo consultas parametrizadas |
| XSS | EJS escapa por defecto (`<%= %>`); las URLs de anuncios solo admiten `http` y `https` |
| Enumeración de usuarios | Mismo mensaje y mismo costo de bcrypt para correo inexistente y contraseña errónea |
| CSRF | Sin tokens; mitigado únicamente con `SameSite=Lax` (limitación conocida) |
| Datos de tarjeta | Pago simulado; solo se guardan los últimos 4 dígitos |
