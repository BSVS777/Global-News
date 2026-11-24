# Identidad visual de GlobalNews

## Logo

Archivos en `src/public/img/`:

| Archivo | Uso |
| --- | --- |
| `logo.svg` | Logo completo (marca + texto) sobre fondos claros. Se usa en la barra de navegación. |
| `logo-light.svg` | Misma composición para fondos oscuros. Se usa en el pie de página. |
| `logo-mark.svg` | Solo la marca, cuadrada. Se usa como favicon (`<link rel="icon">`). |

Los tres se incluyen con el parcial `src/views/partials/brand.ejs`, con `alt="GlobalNews"`; el enlace del Navbar y del Footer lleva además `aria-label="GlobalNews, ir al inicio"`.

**Concepto.** Es un logo original, dibujado a mano en SVG: un globo terráqueo (círculo azul tinta con meridiano y paralelos) con una "página de periódico" naranja superpuesta en la esquina inferior derecha (titular y dos líneas de texto). Globo + página = noticias del mundo. El nombre se escribe en texto (`<text>`), en dos tonos: "Global" en azul tinta y "News" en naranja señal. Al ser vectorial escala sin pérdida; la marca sola se lee bien desde 16 px (favicon).

Nota: el texto del SVG usa la pila `Source Serif 4, Georgia, serif`. Un SVG cargado con `<img>` no descarga fuentes web, así que en pantalla se verá con Georgia (o la serif del sistema); el diseño soporta cualquiera de las dos.

## Paleta

Definida una sola vez como variables CSS en `src/public/css/theme.css` y enlazada a las variables de Bootstrap 5 (`--bs-primary`, `--bs-body-bg`, `--bs-link-color`, etc.), de modo que botones, formularios, tablas, paginación, alertas e insignias la siguen sin estilos por página.

| Token | Hex | Dónde se usa |
| --- | --- | --- |
| `--gn-primary` | `#0B3A5C` | Botón primario, enlaces, títulos, encabezado de tablas, paginación activa, "Global" del logo |
| `--gn-primary-dark` | `#082D48` | Hover y active de botones primarios |
| `--gn-primary-soft` | `#E3EDF5` | Fondos suaves: insignias de categoría, cabeceras de tabla y de widgets |
| `--gn-accent` | `#B93C0A` | Acento: enlace activo del Navbar, botón "Registrarse", foco, "News" del logo |
| `--gn-secondary` | `#4A5868` | Acciones secundarias (`btn-outline-secondary`, "Salir") |
| `--gn-bg` | `#F4F6F9` | Fondo de la página |
| `--gn-surface` | `#FFFFFF` | Tarjetas, navbar, tablas, formularios |
| `--gn-text` | `#1B2430` | Texto principal |
| `--gn-muted` | `#546070` | Texto secundario, fechas, ayudas de formulario |
| `--gn-border` | `#D5DCE5` | Bordes de tarjetas y tablas |
| `--gn-border-strong` | `#8592A5` | Bordes de campos de formulario (3:1 contra la superficie) |
| `--gn-footer-bg` | `#0A2540` | Fondo del pie de página (con `logo-light.svg`) |
| `--gn-success` / `-bg` / `-text` | `#14733F` / `#DDF3E6` / `#14633B` | Aprobado, pagado con éxito, alertas de éxito |
| `--gn-warning` / `-bg` / `-text` | `#F5B400` / `#FFF1C9` / `#6B4600` | Pendiente de revisión, avisos, insignia Premium |
| `--gn-danger` / `-bg` / `-text` | `#B42318` / `#FDE3E0` / `#9F1D12` | Rechazado, errores, `is-invalid` |
| `--gn-info` / `-bg` / `-text` | `#0A6584` / `#DCF1F8` / `#0A5A78` | Pagado (anuncios), mensajes informativos |

### Contraste (WCAG 2.1 AA, mínimo 4.5:1 para texto)

Calculado con la fórmula de luminancia relativa de WCAG:

| Par (texto sobre fondo) | Ratio |
| --- | --- |
| Texto `#1B2430` sobre fondo `#F4F6F9` / superficie `#FFFFFF` | 14.46 / 15.65 |
| Texto secundario `#546070` sobre `#FFFFFF` / `#F4F6F9` | 6.39 / 5.91 |
| Blanco sobre primario `#0B3A5C` (botones) | 11.84 |
| Enlace `#0B3A5C` sobre `#FFFFFF` | 11.84 |
| Blanco sobre acento `#B93C0A` (botón Registrarse) | 5.65 |
| Acento `#B93C0A` sobre `#F4F6F9` | 5.22 |
| Texto del pie `#C9D6E3` / secundario `#9FB3C8` sobre `#0A2540` | 10.51 / 7.22 |
| "News" claro `#FF9A5C` sobre `#0A2540` (logo del pie) | 7.42 |
| Insignia éxito `#14633B` sobre `#DDF3E6` | 6.27 |
| Insignia advertencia `#6B4600` sobre `#FFF1C9` | 7.47 |
| Insignia error `#9F1D12` sobre `#FDE3E0` | 6.48 |
| Insignia info `#0A5A78` sobre `#DCF1F8` | 6.55 |
| Insignia Premium `#3D2900` sobre `#F5B400` | 7.53 |
| Insignia categoría `#0B3A5C` sobre `#E3EDF5` | 9.98 |
| Texto del hero `#DBE7F1` sobre `#0B3A5C` | 9.42 |
| Blanco sobre éxito `#14733F` / peligro `#B42318` | 5.91 / 6.57 |

Los estados nunca dependen solo del color: cada insignia lleva texto ("Aprobado", "Pendiente de revisión", "Pagado"...).

## Tipografía

* Titulares y precios: **Source Serif 4** (700), tono editorial de periódico.
* Cuerpo e interfaz: **Inter** (400 a 700).
* Ambas se cargan desde Google Fonts con `display=swap`; si no cargan, se usa `Georgia` / `system-ui`, por lo que la página es legible sin conexión a las fuentes.

## Criterios de interfaz

* Radio de esquinas 14 px en tarjetas y 8 px en controles; sombras suaves tintadas con el azul de marca.
* Foco visible en todos los controles: anillo naranja de 3 px (`:focus-visible`), más un enlace "Saltar al contenido".
* Insignias de estado con un único estilo "suave" (fondo tintado + texto oscuro) en todas las pantallas.
* Navbar responsive: en pantallas menores a 992 px se colapsa en un menú con botón hamburguesa; los filtros de categoría se desplazan horizontalmente.
* Se respeta `prefers-reduced-motion` (sin animaciones de hover ni de carga).
