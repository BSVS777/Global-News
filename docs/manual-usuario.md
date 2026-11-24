# Manual de Usuario de GlobalNews

Programación en Ambiente Web II, III Cuatrimestre 2026

## 1. Introducción

GlobalNews es un portal de noticias con tres tipos de usuario:

| Perfil | Qué puede hacer |
| --- | --- |
| **Cliente** (lector) | Buscar noticias, filtrarlas por categoría, leerlas, ver su ubicación en un mapa y, según su plan, leer noticias premium. |
| **Cliente publicitario** (anunciante) | Elegir un paquete de publicidad, cargar su anuncio, pagar en línea (simulado) y seguir su estado hasta que un administrador lo apruebe. |
| **Administrador** | Gestionar noticias y categorías (crear, editar, eliminar) y revisar los anuncios (aprobar o rechazar). |

Las capturas de este manual se tomaron con el modo demo del sistema, con datos de ejemplo.

## 2. Requisitos

- Un navegador actualizado (Edge, Chrome o Firefox) con conexión a internet. Sin conexión el portal funciona, pero no se verán los mapas, los widgets ni algunas tipografías.
- El sistema instalado y en ejecución (ver `README.md`). En esta guía se usa la dirección `http://localhost:3000`.
- Para probar los perfiles con datos de ejemplo (modo demo, `npm run demo`):

| Perfil | Correo | Contraseña |
| --- | --- | --- |
| Administrador | `admin@globalnews.test` | `Admin123!` |
| Cliente (plan Estándar) | `lector@globalnews.test` | `Lector123!` |
| Cliente publicitario | `anunciante@globalnews.test` | `Anunciante123!` |

> El modo demo es solo para demostraciones: los datos se borran al detener el programa.

## 3. Perfil Cliente

### 3.1 Registrarse y elegir un plan

1. En la barra superior pulse **Registrarse**.
2. Escriba su nombre, correo electrónico y una contraseña (mínimo 8 caracteres, con al menos una letra y un número).
3. En **Tipo de cuenta** elija **Lector**.
4. En **Plan** elija una de las tres opciones y pulse **Registrarme**:

| Plan | Precio | Incluye |
| --- | --- | --- |
| Gratis | USD 0 | Todas las noticias gratuitas. |
| Estándar | USD 4.99 al mes | Noticias gratuitas y cobertura estándar, incluidas las noticias premium. |
| Premium | USD 9.99 al mes | Acceso ilimitado, incluidas las noticias premium. |

Al terminar quedará con la sesión iniciada y será llevado a la portada. El plan se elige al registrarse; en esta versión no se cobra ni se puede cambiar después.

![Formulario de registro con la selección de plan](screenshots/05-registro-plan.png)

También puede consultar los planes en cualquier momento desde **Planes** en el menú.

![Página de planes](screenshots/07-planes.png)

### 3.2 Iniciar sesión

1. Pulse **Ingresar** en la barra superior.
2. Escriba su correo y contraseña y pulse **Ingresar**.
3. Para salir, pulse **Salir** (junto a su nombre).

![Pantalla de inicio de sesión](screenshots/06-login.png)

### 3.3 Buscar noticias

En la portada, escriba una palabra en el cuadro de búsqueda y pulse **Buscar**. El sistema busca en el título, en el contenido y en las palabras clave de cada noticia, sin distinguir mayúsculas de minúsculas. También puede usar el cuadro de la barra superior, disponible en todas las páginas.

![Resultados de una búsqueda](screenshots/02-busqueda.png)

Si no hay coincidencias verá el mensaje "Sin resultados" y el botón **Ver todas**.

### 3.4 Filtrar por categoría

Debajo del buscador hay un botón por cada categoría. Pulse uno (por ejemplo **Technology**) para ver solo esa categoría; **Todas** quita el filtro. El filtro y la búsqueda se pueden combinar. Cuando hay más de 9 noticias aparece la paginación al pie de la lista.

![Noticias filtradas por la categoría Technology](screenshots/03-filtro-categoria.png)

### 3.5 Leer una noticia y ver el mapa

Pulse el título o la imagen de una tarjeta para abrir la noticia. Verá la categoría, el autor, la fecha, la imagen de portada, el texto completo y, si la noticia tiene ubicación, un mapa de OpenStreetMap con el lugar marcado. Use los botones **+** y **-** del mapa o la rueda del ratón para acercar o alejar.

![Detalle de una noticia con mapa](screenshots/04-detalle-mapa.png)

### 3.6 Noticias premium

Las noticias con la insignia **Premium** solo se pueden leer con el plan Estándar o Premium. Si su plan es Gratis, la tarjeta muestra "Contenido exclusivo para suscriptores" y un enlace **Ver planes**.

![Portada con noticias premium bloqueadas](screenshots/08-inicio-premium-bloqueado.png)

Si intenta abrir una noticia premium sin el plan adecuado verá esta página; pulse **Ver planes** para conocer las opciones. Una persona sin sesión iniciada es enviada a la pantalla de ingreso.

![Aviso de contenido premium](screenshots/09-premium-requerido.png)

Con un plan Estándar o Premium la noticia se abre completa.

![Noticia premium abierta por un suscriptor](screenshots/11-premium-acceso.png)

### 3.7 Uso en el teléfono

El sitio se adapta a pantallas pequeñas: el menú se recoge detrás del botón de tres rayas y las categorías se desplazan hacia los lados.

| Portada | Menú abierto | Noticia |
| --- | --- | --- |
| ![Portada en el teléfono](screenshots/m01-inicio-movil.png) | ![Menú desplegado](screenshots/m02-menu-movil.png) | ![Noticia en el teléfono](screenshots/m03-detalle-movil.png) |

## 4. Perfil Cliente Publicitario

### 4.1 Crear la cuenta

Regístrese como en la sección 3.1, pero en **Tipo de cuenta** elija **Anunciante**. En el menú aparecerán **Mis anuncios** y **Paquetes**.

### 4.2 Elegir un paquete

Entre a **Paquetes** (o **Anúnciate** si aún no tiene sesión). Hay tres paquetes; elija uno con **Elegir este paquete**:

| Paquete | Precio | Duración |
| --- | --- | --- |
| Basic | USD 19.99 | 7 días |
| Plus | USD 39.99 | 15 días |
| Pro | USD 69.99 | 30 días |

![Paquetes de publicidad](screenshots/20-paquetes.png)

### 4.3 Cargar el contenido del anuncio

Complete el formulario **Nuevo anuncio**:

1. **Tipo de anuncio**: Perfil de negocio, Anuncio de producto o Publirreportaje (este último pide al menos 50 caracteres de texto).
2. **Título** y **Descripción o texto**.
3. **Correo** y **Teléfono de contacto** (obligatorios para perfiles de negocio).
4. Opcionalmente, **Sitio web** (debe empezar con `http://` o `https://`), el **precio** (solo en anuncios de producto) y una **imagen** JPG, PNG o WEBP de hasta 2 MB.
5. Pulse **Continuar al pago**.

![Formulario de nuevo anuncio](screenshots/21-anuncio-formulario.png)

### 4.4 Pagar (pago simulado)

La pantalla de pago muestra el resumen del paquete. **El pago es una simulación: no se realiza ningún cobro real.**

1. Escriba el titular, el número de tarjeta, el vencimiento (formato `MM/AA`) y el CVC.
2. Use cualquier número de tarjeta válido, por ejemplo `4242 4242 4242 4242`, con un vencimiento futuro.
3. Pulse **Pagar**.

![Formulario de pago](screenshots/22-pago.png)

Si usa la tarjeta de prueba `4000 0000 0000 0002`, el sistema simula un rechazo y muestra el mensaje "La tarjeta fue rechazada. No se realizó ningún cobro". Puede intentarlo de nuevo con otra tarjeta. Solo se guardan los cuatro últimos dígitos de la tarjeta.

![Tarjeta rechazada](screenshots/23-pago-rechazado.png)

Si elige **Pagar más tarde**, el anuncio queda guardado sin pagar; no podrá ser aprobado hasta que se pague.

### 4.5 Estados del anuncio

Tras pagar, el anuncio queda **Pendiente de revisión** hasta que un administrador lo revise.

![Anuncio pagado y pendiente de revisión](screenshots/24-anuncio-pagado.png)

En **Mis anuncios** verá todos sus anuncios con su estado:

| Estado | Significado |
| --- | --- |
| Pendiente de revisión | Espera la decisión del administrador (puede editarlo mientras tanto). |
| Aprobado | Se publica en la portada, en la sección "Publicidad", durante los días del paquete. Ya no se puede editar. |
| Rechazado | El administrador indicó un motivo; debe corregirlo y reenviarlo. |
| Pagado / sin pagar | Indica si el pago ya se realizó. |

![Listado Mis anuncios](screenshots/25-mis-anuncios.png)

### 4.6 Corregir un anuncio rechazado

1. Abra el anuncio rechazado: verá el **Motivo del rechazo**.
2. Pulse **Corregir y reenviar**.
3. Modifique el contenido y pulse **Guardar cambios**. El anuncio vuelve a **Pendiente de revisión**. Si ya estaba pagado no se paga de nuevo.

![Anuncio rechazado con su motivo](screenshots/26-anuncio-rechazado.png)

![Edición del anuncio rechazado](screenshots/27-anuncio-editar.png)

![Anuncio reenviado a revisión](screenshots/28-anuncio-reenviado.png)

## 5. Perfil Administrador

### 5.1 Ingresar y conocer el panel

Inicie sesión con una cuenta de administrador (la cuenta de ejemplo es `admin@globalnews.test`). Será llevado al **Panel de administración**, que muestra el total de noticias, categorías y usuarios, y cuántos anuncios esperan revisión. Las pestañas **Panel**, **Noticias**, **Categorías** y **Anuncios** permiten moverse entre las secciones. Estas pantallas solo están disponibles para administradores.

![Panel de administración](screenshots/30-admin-panel.png)

### 5.2 Gestionar noticias

En **Noticias** se listan todas las noticias, con su categoría, si son premium o gratuitas, la fecha y los botones **Editar** y **Eliminar**. El cuadro de búsqueda filtra la lista.

![Listado de noticias del administrador](screenshots/31-admin-noticias.png)

**Crear una noticia**

1. Pulse **Nueva noticia**.
2. Complete **Título**, **Contenido** y **Categoría**.
3. En **Palabras clave** escriba términos separados por comas (máximo 10, de hasta 30 caracteres cada uno).
4. Active **Noticia premium** si solo debe leerse con planes Estándar o Premium.
5. En **Imagen de portada** suba una imagen JPG, PNG o WEBP de hasta 2 MB.
6. En **Ubicación** haga clic en el mapa para marcar el punto (se llenan la latitud y la longitud) o escriba las coordenadas, y complete el **Nombre del lugar**. El botón **Quitar ubicación** borra estos datos.
7. Pulse **Guardar**.

![Formulario de nueva noticia con imagen, palabras clave y mapa](screenshots/32-admin-noticia-formulario.png)

Al guardar volverá al listado con el mensaje "Noticia creada correctamente".

![Listado tras crear la noticia](screenshots/33-admin-noticia-creada.png)

**Editar y eliminar.** **Editar** abre el mismo formulario con los datos actuales; si sube otra imagen, reemplaza a la anterior. **Eliminar** borra la noticia y sus relaciones con las palabras clave.

### 5.3 Gestionar categorías

En **Categorías** verá cada categoría con su descripción y cuántas noticias tiene. Pulse **Nueva categoría** para crear una (nombre y descripción opcional) o **Editar** / **Eliminar** en cada fila. **Una categoría con noticias asociadas no se puede eliminar**: primero hay que mover o eliminar esas noticias.

![Listado de categorías](screenshots/34-admin-categorias.png)

![Formulario de nueva categoría](screenshots/35-admin-categoria-formulario.png)

### 5.4 Revisar y aprobar o rechazar anuncios

1. Entre a **Anuncios**. Use los filtros **Todos**, **Pendiente de revisión**, **Aprobado** y **Rechazado** para acotar la lista.
2. Pulse **Revisar** en un anuncio.

![Listado de anuncios](screenshots/36-admin-anuncios.png)

En la pantalla de revisión verá el contenido, el anunciante, el paquete y los datos del pago simulado (monto y últimos 4 dígitos).

- **Aprobar y publicar**: solo está disponible si el anunciante ya pagó. El anuncio se muestra en la portada durante los días del paquete.
- **Rechazar**: escriba el **Motivo del rechazo** (obligatorio) y pulse **Rechazar**; el anunciante verá ese motivo y podrá corregir el anuncio.

![Revisión de un anuncio con motivo de rechazo](screenshots/37-admin-anuncio-revision.png)

![Anuncio rechazado](screenshots/38-admin-anuncio-rechazado.png)

![Anuncio aprobado](screenshots/39-admin-anuncio-aprobado.png)

## 6. Widgets de la portada

En la columna derecha de la portada hay dos widgets que se cargan por separado:

- **Clima**: temperatura y condición actual de San José, Costa Rica. El enlace **Usar mi ubicación** pide permiso al navegador para mostrar el clima de donde usted está.
- **Tipo de cambio**: cuánto equivale 1 USD en colones (CRC), euros (EUR) y pesos mexicanos (MXN), con la hora de la última actualización.

Mientras cargan se muestran barras grises. Si un servicio no responde, solo ese widget muestra un aviso con el botón **Reintentar**, y el resto del portal sigue funcionando.

![Portada con los widgets de clima y tipo de cambio](screenshots/01-inicio-widgets.png)

## 7. Mensajes de error comunes

| Mensaje o situación | Causa y qué hacer |
| --- | --- |
| "Credenciales inválidas" | El correo o la contraseña no coinciden. Revíselos e inténtelo de nuevo. |
| "El correo ya está registrado" | Ya existe una cuenta con ese correo; use **Ingresar**. |
| "La contraseña debe tener al menos 8 caracteres" (u otros avisos junto a un campo) | Corrija el campo marcado en rojo y envíe de nuevo. |
| Página "403": no tiene permiso | Su rol no permite esa acción (por ejemplo, un lector que abre el panel de administración). |
| "Contenido premium" | La noticia requiere un plan Estándar o Premium. |
| "404": página o recurso no encontrado | La dirección es incorrecta o el elemento fue eliminado. Vuelva al inicio. |
| "La tarjeta fue rechazada" | Es la tarjeta de prueba `4000 0000 0000 0002`; use otra. |
| "El número de tarjeta no es válido" / "La tarjeta está vencida" | Revise el número, o use un vencimiento futuro en formato `MM/AA`. |
| "Solo se admiten imágenes JPG, PNG o WEBP" / "La imagen no puede superar 2 MB" | Elija otra imagen que cumpla el formato y el tamaño. |
| "No se puede aprobar: el anunciante aún no ha completado el pago" | Espere a que el anunciante pague. |
| "Un anuncio aprobado ya no se puede editar" | Un anuncio aprobado queda bloqueado. |
| "No se pudo cargar la información" en un widget | El servicio externo no respondió; pulse **Reintentar**. |
| "No se pudo cargar el mapa" | No hay conexión con el servicio de mapas; en el formulario puede escribir las coordenadas a mano. |

![Página de error 404](screenshots/10-error-404.png)

## 8. Preguntas frecuentes

**¿Se cobra de verdad el pago de los anuncios?** No. El pago es una simulación: no se contacta a ningún banco y solo se guardan los cuatro últimos dígitos de la tarjeta.

**¿Puedo cambiar mi plan después de registrarme?** En esta versión el plan se elige al registrarse y no existe una pantalla para cambiarlo.

**¿Cómo me hago administrador?** No se puede desde el registro; la cuenta de administrador la crea quien instala el sistema.

**¿Cuánto dura mi sesión?** Por defecto 2 horas; pasado ese tiempo debe volver a ingresar.

**¿Cuánto tiempo se muestra mi anuncio?** Desde que el administrador lo aprueba y durante los días del paquete (7, 15 o 30).

**¿Puedo editar un anuncio ya pagado?** Sí, mientras esté pendiente de revisión o rechazado. Al guardar vuelve a revisión sin pagar de nuevo. Un anuncio aprobado no se puede editar.

**¿Qué hago si el mapa o los widgets no aparecen?** Revise su conexión a internet. El resto del portal funciona sin ellos.
