# Identidad visual de GlobalNews

## Logo

Archivos en `src/public/img/`:

| Archivo | Uso |
| --- | --- |
| `logo.svg` | Logo completo (marca + texto) sobre fondos claros. Disponible para vistas sobre fondo claro; el masthead ya es negro. |
| `logo-light.svg` | Misma composición para fondos oscuros. Se usa en el masthead negro y en el pie de página (negros en ambos temas). |
| `logo-mark.svg` | Solo la marca, cuadrada. Se usa como favicon (`<link rel="icon">`). |

Los tres se incluyen con el parcial `src/views/partials/brand.ejs`, con `alt="GlobalNews"`; el enlace del masthead y del Footer lleva además `aria-label="GlobalNews, ir al inicio"`.

**Concepto.** Es un logo original, dibujado a mano en SVG: un globo terráqueo (círculo azul tinta con meridiano y paralelos) con una "página de periódico" naranja superpuesta en la esquina inferior derecha (titular y dos líneas de texto). Globo + página = noticias del mundo. El nombre se escribe en texto (`<text>`), en dos tonos: "Global" en azul tinta y "News" en naranja señal. Al ser vectorial escala sin pérdida; la marca sola se lee bien desde 16 px (favicon).

Nota: el texto del SVG usa la pila `Source Serif 4, Georgia, serif`. Un SVG cargado con `<img>` no descarga fuentes web, así que en pantalla se verá con Georgia (o la serif del sistema); el diseño soporta cualquiera de las dos.

## Paleta (Bold Editorial)

Definida **una sola vez** en el bloque `TOKENS START/END` de `src/public/css/theme.css` (tema claro + `[data-theme="dark"]`). El resto del archivo y las vistas solo usan `var(--gn-*)`; ningún hexadecimal se repite fuera de ese bloque (lo comprueba `tests/designSystem.test.ts`). Las variables de Bootstrap 5 (`--bs-body-bg`, `--bs-primary`, `--bs-border-radius`, ...) se enlazan a los tokens, así botones, formularios, tablas, paginación, alertas e insignias heredan esquinas rectas, color plano y cero sombras.

| Token | Hex (claro) | Dónde se usa |
| --- | --- | --- |
| `--gn-ink` | `#111111` | Masthead, pie, cabeceras de panel/tabla, texto en modo claro |
| `--gn-paper` | `#F7F5EF` | Fondo editorial claro (`--gn-surface`) |
| `--gn-white` | `#FFFFFF` | Paneles, tarjetas y campos en modo claro (`--gn-panel`) |
| `--gn-yellow` | `#F6DB29` | Botón principal, filete del masthead y del pie, etiqueta, página activa |
| `--gn-blue` | `#3B49EB` | Acento, etiqueta azul (texto blanco), casilla marcada |
| `--gn-orange` | `#FF623B` | Etiqueta naranja (texto negro) |
| `--gn-green` | `#14754C` | Etiqueta verde, éxito (texto blanco) |
| `--gn-pink` | `#F47ABA` | Etiqueta rosa (texto negro) |
| `--gn-red` | `#B42318` | Error y acciones destructivas (texto blanco) |
| `--gn-muted` / `--gn-line` / `--gn-line-strong` | `#595959` / `#C9C6BC` / `#767676` | Texto secundario / separadores / borde de campos |
| `--gn-link` / `--gn-focus` | `#303DC4` / `#303DC4` | Enlaces y anillo de foco en claro |

Tema oscuro: superficie `#141414`, panel `#202020`, texto `#F7F5EF`, enlaces `#A9B3FF`, foco `#F6DB29`, muted `#B8B8B8`, borde de campos `#8C8C8C`. El masthead y el pie son negros en ambos temas. Las etiquetas (`.gn-tag--blue|green|orange|pink|yellow|red`) llevan su color de texto AA (`--gn-on-*`); nunca texto oscuro sobre el azul intenso.

### Contraste (WCAG 2.x AA, mínimo 4.5:1 para texto, 3:1 para bordes y foco)

Calculado con la fórmula de luminancia relativa de WCAG a partir de los tokens; `tests/designSystem.test.ts` repite estas comprobaciones para ambos temas.

| Par (texto sobre fondo) | Ratio |
| --- | --- |
| Texto `#111111` sobre `#F7F5EF` / `#FFFFFF` | 17.32 / 18.88 |
| Secundario `#595959` sobre `#FFFFFF` / `#F7F5EF` | 7.00 / 6.43 |
| Enlace `#303DC4` sobre `#FFFFFF` / `#F7F5EF` | 8.11 / 7.44 |
| Oscuro: texto `#F7F5EF` sobre `#141414` / `#202020` | 16.90 / 14.94 |
| Oscuro: secundario `#B8B8B8` sobre `#141414` / `#202020` | 9.29 / 8.21 |
| Oscuro: enlace `#A9B3FF` sobre `#141414` / `#202020` | 9.28 / 8.21 |
| Etiqueta amarilla (`#111111` sobre `#F6DB29`) | 13.56 |
| Etiqueta azul (blanco sobre `#3B49EB`) | 6.29 |
| Etiqueta verde (blanco sobre `#14754C`) | 5.71 |
| Etiqueta naranja (`#111111` sobre `#FF623B`) | 6.35 |
| Etiqueta rosa (`#111111` sobre `#F47ABA`) | 7.50 |
| Etiqueta/alerta de error (blanco sobre `#B42318`) | 6.57 |
| Masthead/pie: blanco / gris `#DDDDDD` / amarillo sobre `#111111` | 18.88 / 13.90 / 13.56 |
| "News" del logo `#FF9A5C` sobre `#111111` | 9.02 |
| Foco claro `#303DC4` sobre `#F7F5EF`; foco oscuro `#F6DB29` sobre `#141414` (>= 3:1) | 7.44 / 13.23 |
| Borde de campo `#767676` sobre `#FFFFFF` / `#F7F5EF` (>= 3:1) | 4.54 / 4.17 |
| Oscuro: borde de campo `#8C8C8C` sobre `#202020` / `#141414` | 4.85 / 5.48 |
| Estado: éxito `#14754C` sobre `#FFFFFF`; oscuro `#5FD29B` sobre `#202020` | 5.71 / 8.67 |
| Estado: error `#B42318` sobre `#FFFFFF`; oscuro `#FF8F85` sobre `#202020` | 6.57 / 7.39 |

Los estados nunca dependen solo del color: las alertas llevan una etiqueta de texto ("Éxito", "Error") además del borde izquierdo, y las insignias llevan texto ("Aprobado", "Pendiente de revisión", "Pagado"...).

## Tipografía

* Solo fuentes del sistema, sin CDN: interfaz y cuerpo en **Arial/Helvetica**; titulares con **Arial Black** (peso 900, interlineado 1.02, tracking -0.045em); **Georgia** únicamente para texto largo de artículo (`.gn-article-body`).
* Etiquetas, navegación y botones: 12 px (etiquetas 11 px), mayúsculas, peso 800, espaciado 0.06-0.08em.
* Escala de espaciado 4/8/12/16/24/32/48/64 px; contenedor máximo 1320 px con márgenes laterales de 32 px (18 px hasta 900 px, 14 px hasta 410 px).

## Criterios de interfaz

* Radio de esquinas 0, sin sombras ni degradados decorativos (única excepción: la franja decorativa `.gn-stripe`, bandas de color plano).
* Tema claro por defecto y tema oscuro con `data-theme="dark"`; `public/js/theme.js` guarda la elección en `localStorage` (`gn-theme`) y, sin elección, sigue `prefers-color-scheme`. Un script en línea en `<head>` aplica el tema antes del primer pintado. El botón del masthead (44 px) usa `aria-pressed` y una etiqueta que cambia ("Activar modo oscuro" / "Activar modo claro").
* Foco visible en todos los controles: anillo de 3 px (azul en claro, amarillo en oscuro y sobre barras negras), más un enlace amarillo "Saltar al contenido" como primer elemento enfocable.
* Masthead negro con filete amarillo de 7 px; la cuenta (tema, Ingresar/Registrarse o Salir) queda fuera del menú colapsable, así el acceso a iniciar sesión nunca se pierde en móvil. Menú en una sola fila desde 1200 px; por debajo, menú con botón hamburguesa sin desbordamiento horizontal (verificado a 320 px).
* Barra de edición bajo el masthead: "INFORMACIÓN SIN RUIDO." y la fecha real del día (servidor, zona America/Costa_Rica).
* Pie negro con filete amarillo de 9 px y el crédito académico.
* Botones de 44 px de alto (40 px en `.btn-sm`); se respeta `prefers-reduced-motion`.
* Componentes compartidos para las siguientes vistas: `.gn-tag`, `.gn-eyebrow`, `.gn-stripe`, `.gn-section-title`, `.gn-panel` / `.gn-panel-title`, `.gn-btn` (+ `--outline`, `--ink`).

## Portada (Bold Editorial, R2)

* **Introducción**: etiqueta `01 / El mundo en perspectiva`, H1 fluido "Últimas noticias." (`clamp(48px, 7vw, 100px)`, punto en `--gn-link`) y buscador rectangular (`method=get`, `action=/`, campo `q`, categoría oculta).
* **Barra de categorías**: filtros rectangulares entre filetes de 2px; la categoría activa es amarilla, subrayada y lleva `aria-current`; al final, el total real (`role="status"`).
* **Bloque destacado** (solo portada sin búsqueda ni categoría, página 1): 1 noticia grande (fondo negro) + 2 secundarias; el resto de la página va a la cuadrícula "En el radar.", así nada se duplica ni se pierde al paginar. Con búsqueda, categoría o página > 1 se muestra solo "Resultados.".
* **Etiquetas de categoría**: `partials/category-tag.ejs` es el único lugar que asigna color (por nombre, con color estable derivado del id si no hay coincidencia): economía verde, deportes naranja, cultura rosa, tecnología azul, mundo amarillo. Sin imagen, la misma partial dibuja una portada tipográfica `.gn-cover--<color>` (patrones planos, sin icono de imagen rota).
* **Premium**: etiqueta "Premium" explícita (`.gn-tag--premium`) y panel GlobalNews+ en la barra lateral con enlace a `/plans`; el panel se muestra a visitantes anónimos y a usuarios del plan gratuito que no son administradores (inverso de `canReadPremium`).
* **Orden móvil**: el DOM es noticias -> barra lateral, así que en móvil los paneles (clima, tipo de cambio, GlobalNews+) quedan después del listado, como indica el diseño.
* **Publicidad**: bloque con borde, filete superior negro y etiqueta visible "Publicidad".
* **Paginación**: botones cuadrados de 44px; la página actual es amarilla, con borde negro, subrayada y `aria-current="page"`; Anterior/Siguiente deshabilitados con `aria-disabled`.
* Los degradados solo se permiten en `.gn-stripe` y en las portadas `.gn-cover` (franjas y tramas de color plano).

## Vistas de contenido y cuenta (Bold Editorial, R3)

* **Encabezado de página**: `partials/page-header.ejs` (etiqueta, H1 fluido con punto de acento, frase de apoyo opcional y franja `.gn-stripe`). Lo usan planes, ingreso y registro; la portada conserva su introducción propia.
* **Detalle de noticia**: etiqueta de categoría (`partials/category-tag.ejs`) + etiqueta "Premium" cuando corresponde, titular en Arial Black fluido (31-57 px), línea de autor y fecha entre filetes de 2px, imagen 16:9 con `alt` igual al título (o la portada tipográfica de la categoría si no hay foto, ya no el SVG genérico), cuerpo en Georgia 18px/1.7 con medida de 70 caracteres (`.gn-article-body`), palabras clave como etiquetas rectangulares de 44px que buscan, y el mapa Leaflet dentro de un panel con barra negra "Ubicación". Los ganchos de `news-map.js` (`#news-map`, `data-lat`, `data-lng`, `#news-map-fallback`) no cambian; la altura del mapa pasó de estilo en línea a `.gn-map`.
* **Muro premium (403)**: bloque negro con filete amarillo inferior (como el panel GlobalNews+), etiqueta "Premium", título de la noticia, explicación, CTA a `/plans` y enlace al inicio. El servidor sigue sin enviar el cuerpo restringido; los visitantes anónimos se redirigen a `/login` como antes.
* **Planes**: tres bloques rectangulares con los datos reales del modelo (nombre, precio, resumen) y una lista "Noticias gratuitas / Noticias premium: Incluidas | No incluidas" derivada de la misma regla que `canReadPremium` (todo plan de pago incluye premium). El plan Premium lleva el acento amarillo y la etiqueta "Recomendado"; el plan del usuario conectado lleva la etiqueta de texto "Tu plan actual" (`aria-current`), un borde grueso y no ofrece CTA. Los demás conservan el enlace `Elegir <plan>` a `/register`. No hay descuentos, periodos de prueba ni precios inventados.
* **Ingreso y registro**: formulario de una columna con etiquetas visibles, controles de 44px y panel negro de apoyo a la derecha en escritorio (debajo del formulario en móvil). El error general va dentro del formulario (`role="alert"`, etiqueta "Error") y los campos asociados llevan `aria-invalid` y `aria-describedby`; en el registro cada error de campo aparece junto a su campo (`#name-error`, `#email-error`, `#password-error`, `#role-error`, `#plan-error`) y la contraseña también apunta a su pista (`#password-hint`). Tipo de cuenta y plan son bloques seleccionables; el elegido muestra borde y barra amarilla además del botón de radio. Nombres, ids, `action`, `method`, `autocomplete` y `required` no cambian.
* **Página de error**: bloque plano amarillo con el estado en Arial Black enorme (decorativo, `aria-hidden`; el estado accesible está en la etiqueta "Error 404" y el título), mensaje y enlace al inicio.
* **CSS**: sección "Content views (R3)" de `theme.css`; se eliminaron `.gn-auth-card`, `.gn-plan-featured`, `.gn-ribbon` y `.gn-article h1`. Puntos de ruptura 1050/900/410; sin desbordamiento a 320px.

## Anunciantes (Bold Editorial, R4)

* **Encabezado**: todas las vistas de anunciante usan `partials/page-header.ejs`; la variante `compact: true` (H1 de 28-48 px, franja delgada de 6 px sin trama) se usa donde el título lo escribe el usuario (detalle del anuncio) y en administración.
* **Paquetes**: bloques `.gn-plan` con los datos reales (nombre, precio con `.gn-price` en tipografía de titular, duración y descripción); la acción depende del rol como antes (anunciante: `/ads/new?package=`, cuenta distinta: aviso, anónimo: `/login`).
* **Estados**: `partials/ad-badges.ejs` ya no usa las clases `text-bg-*` que envía el controlador; dibuja etiquetas rectangulares `.gn-status--pending|approved|rejected|paid|unpaid` con el texto del estado (Pendiente de revisión, Aprobado, Rechazado, Pagado, Pago pendiente) y conserva `data-ad-status` / `data-ad-payment`. El color solo refuerza el texto.
* **Formulario**: `.gn-form` con etiquetas visibles, controles de 44 px y paquete resumido en un panel lateral (arriba en móvil). Cada campo con error recibe `aria-invalid` y `aria-describedby` (pista `#<campo>-hint` y error `#<campo>-error`) mediante las partials `field-aria.ejs` y `field-error.ejs`; el error general es `.gn-form-error` con `role="alert"`. Nombres, ids, `enctype`, validadores, `data-ad-for` y el script de tipo no cambian. El selector de imagen (`.gn-upload`) muestra la imagen actual y un botón de archivo de 44 px.
* **Pago**: aviso de pago simulado intacto (`role="note"`), resumen del monto en tipografía de titular y formulario de tarjeta sencillo (`autocomplete` cc-*, CVC como contraseña). Errores de campo asociados y rechazo de tarjeta dentro del formulario.
* **Mis anuncios**: tabla en `.table-responsive`; por debajo de 700 px cada fila se apila con etiqueta/valor (`.gn-table--stack`, `data-label`). Sin icono emoji en el estado vacío (`partials/empty-state.ejs`, también usada por la portada).
* **Detalle**: panel "Estado" con las etiquetas de texto y las notas (motivo del rechazo, pendiente de revisión, aprobado hasta), panel "Paquete" con acciones.
* **CSS**: sección "Advertiser (R4)" de `theme.css`; se movió `.gn-price` a esa sección con tipografía de titular.

## Administración (Bold Editorial, R4)

* **Criterio**: componentes funcionales y neutros; sin tramas ni franjas sobre datos. Solo el encabezado de página lleva la franja delgada de 6 px (`gn-page-header--compact`).
* **Encabezado y navegación**: `partials/admin-header.ejs` (encabezado compacto + acción primaria opcional + `admin/_nav.ejs`). La navegación es `<nav class="gn-admin-nav" aria-label="Administración">`; la sección activa lleva `aria-current="page"`, fondo invertido y subrayado de 3 px (no solo color). Se muestra también en formularios y en el detalle de anuncio.
* **Panel**: cuatro bloques `partials/admin-stat.ejs` (barra negra con el título, número grande en tipografía de titular y acciones) con las cuentas reales de noticias, categorías, usuarios y anuncios pendientes; se conservan los ganchos `data-count-*`.
* **Tablas**: `.table.gn-table` dentro de `.table-responsive` (desplazamiento horizontal solo dentro del contenedor; la página no se desborda), fila de encabezado negra, separadores y hover. Acciones con botones de texto (Editar, Eliminar, Revisar); los formularios de borrado conservan método, ruta y `confirm()`.
* **Filtros y búsqueda**: `.gn-toolbar` con buscador rotulado, botón de texto y total (`role="status"`); en anuncios, la misma franja de filtros de la portada (`.gn-categories`) con `aria-current` y subrayado en el filtro activo.
* **Estados y vacíos**: etiquetas de texto `.gn-status--premium` / `--free` para el plan de la noticia y las de anuncio de R4; estados vacíos con `partials/empty-state.ejs`, sin emojis.
* **Formularios**: `.gn-form` con etiquetas visibles, errores junto al campo (`aria-invalid` + `aria-describedby` con `field-aria` / `field-error`) y error general con `role="alert"`. El formulario de noticia es de dos columnas (contenido + panel "Ubicación" con el mapa editable); `#news-map`, `#latitude`, `#longitude`, `#clear-location`, `name`, `enctype` y la subida de portada no cambian. El interruptor premium es ahora un bloque seleccionable `.gn-choice`.
* **Detalle de anuncio**: panel "Detalles" con las etiquetas de estado y datos del pago simulado y panel "Revisión" con aprobar / rechazar (mismas rutas, motivo obligatorio con etiqueta visible).
* **CSS**: sección "Admin (R4)" de `theme.css`; puntos de ruptura 1050/900/700/410.

### Limpieza del CSS heredado (R4)

Se eliminaron de `theme.css` las reglas del sistema anterior sin consumidores en vistas, partials, scripts del navegador ni controladores: `.gn-chips`, `.gn-empty-icon`, `.gn-page-head`, `.gn-card-hover`, `.gn-section-aside`, `.gn-article-text`, `.badge` y `text-bg-*`, `.badge-category`, `.badge-premium`, `.card`, `.nav-pills`, `.list-group`, `.dropdown-menu`, `.input-group`, `.img-thumbnail`, `.btn-accent`/`.btn-secondary`/`.btn-danger`/`.btn-lg` y los tamaños `form-control-sm/lg`. Siguen vigentes porque se usan: `.breadcrumb` (detalle de noticia), `.gn-locked`, `.alert-*` (mensajes flash), `.btn-outline-*`, `.btn-success`, `.table*` y las variantes `gn-tag--*`, `gn-cover--*`, `gn-status--*` que las vistas componen con plantillas. `tests/legacyCss.test.ts` impide que reaparezcan reglas `gn-*` sin consumidor.
