# Backend de NIVAN — parte 1: cuentas y sesiones

Node.js. Para pruebas locales no hace falta instalar nada. Para producción usa PostgreSQL (dependencia `pg`).

## Dónde se guardan los datos
- **Sin `DATABASE_URL`** → archivo `datos/db.json` (para probar en el celular/compu).
- **Con `DATABASE_URL`** → PostgreSQL. Las tablas se crean solas al arrancar.

## Publicarlo gratis (Render + Neon)
**1. Base de datos en Neon (gratis, sin tarjeta, no vence)**
- Entrá a neon.com, creá cuenta y un proyecto.
- Copiá la *connection string* (empieza con `postgresql://...`).

**2. Servidor en Render (plan gratis)**
- Subí la carpeta `Nivan` completa (con `backend/` adentro) a GitHub.
- En Render: **New → Blueprint** y elegí el repo. Cuando pida `DATABASE_URL`, pegá la de Neon.
  (A mano: Web Service, *Root Directory* `backend`, *Build* `npm install`, *Start* `node server.js`,
  variables `DATABASE_URL` y `DATABASE_SSL=1`.)
- Cuando termine, `https://tu-app.onrender.com/api/salud` tiene que responder `"almacen":"postgres"`.

Render configura solo `HOST`, `HTTPS` y `CONFIAR_PROXY` (detecta la variable `RENDER`).

**Límites del plan gratis**
- Render duerme el servidor tras 15 min sin visitas: el primer ingreso tarda cerca de 1 minuto.
  Un monitor gratis (UptimeRobot) que visite `/api/salud` cada 5 min lo mantiene despierto.
- Neon gratis: 0,5 GB de datos y 100 horas de cómputo por mes. Si se pasan, se pausa hasta el mes siguiente.
- No usen el Postgres gratis de Render: se borra a los 30 días.

Prueba contra el servidor publicado: `BASE=https://tu-app.onrender.com node prueba.js` (crea una cuenta de prueba real).

## Probarlo desde el celular (Android + Termux)
1. Instalá **Termux desde F-Droid** (la de Play Store está vieja y no anda bien).
2. En Termux:
   ```
   pkg update
   pkg install nodejs unzip
   termux-setup-storage
   ```
   (aceptá el permiso de archivos)
3. Descargá `Nivan.zip` desde el chat. Queda en *Descargas*. Después:
   ```
   cd ~
   unzip -o ~/storage/downloads/Nivan.zip
   cd Nivan/backend
   node server.js
   ```
4. Abrí Chrome y entrá a `http://localhost:3000` → es la app, servida por tu backend.
5. Para correr la prueba automática: abrí otra sesión de Termux (deslizá desde el borde izquierdo → *New session*) y:
   ```
   cd ~/Nivan/backend
   node prueba.js
   ```
   Tienen que pasar las 25 pruebas.

Dejá Termux abierto mientras lo usás. Para frenar el servidor: `Ctrl + C` (en el teclado extra de Termux, tecla CTRL y después C).

## Datos
- Todo queda en `Nivan/backend/datos/db.json` (y una copia `db.json.bak` que se renueva cada vez que arrancás).
- Hacé copia de esa carpeta de vez en cuando.
- Nunca se guarda la contraseña: solo su hash.

## API de esta parte
| Ruta | Qué hace |
|---|---|
| `GET /api/salud` | Dice si el servidor está vivo. |
| `POST /api/registro` | `{nombre, email, password, pais}` → crea la cuenta y deja la sesión iniciada. |
| `POST /api/medida` | Solicitud de prenda a medida: se manda por mail a `MAIL_ATELIER` (por defecto nivanatelier@gmail.com, necesita Brevo configurado); responder el mail va a la clienta. Máx. 5 por día y cuenta. |
| `POST /api/reportes` | `{tipo, objetivoId, motivo, detalle}` con tipo `publicacion`, `usuario`, `post` (post de perfil: id `idDueño_fecha`) o `comentario`. Llega al mismo panel de moderación de la administración. |
| `POST /api/login` | `{email, password}` → inicia sesión. Si la contraseña es incorrecta hay bloqueo escalonado por cuenta (se guarda en la base): 3 intentos → espera de 5 min; 2 intentos más → 30 min; 1 intento más → 24 h (y se repite cada 24 h). Durante la espera ni la contraseña correcta entra. Un ingreso correcto o restablecer la contraseña por email lo reinicia. |
| `POST /api/logout` | Cierra la sesión. |
| `GET /api/yo` | Devuelve la cuenta de la sesión actual (o 401). |

## Variables opcionales
- `DATABASE_URL` conexión a PostgreSQL (si no está, usa archivo).
- `DATABASE_SSL=1` si la base está afuera de Render.
- `PORT=3000` puerto.
- `HOST=0.0.0.0` para que otros dispositivos de tu wifi puedan entrar (por defecto solo el propio celular).
- `HTTPS=1` cuando lo publiques con certificado (activa cookies "Secure"). En Render es automático.
- `CONFIAR_PROXY=1` solo si lo ponés detrás de tu propio proxy. En Render es automático.
- `NIVAN_DATOS=/otra/carpeta` dónde guardar los datos.

## Ya conectado a la app
Registro, login, cierre de sesión, cambio de contraseña y confirmación de contraseña usan el servidor (`js/28-servidor.js`).
Rutas nuevas: `POST /api/password {actual, nueva}` y `POST /api/confirmar-password {password}`.
Las cuentas viejas creadas solo en un celular no pueden entrar: hay que registrarse de nuevo.

## Todavía no está hecho
- ~~Recuperar contraseña~~ **Hecho**: el servidor ya tiene `/api/recuperar/pedir`, `/verificar` y `/restablecer` (necesita Brevo configurado para enviar el código).
- Perfil, foto, tienda, publicaciones, seguidores, favoritos, carrito, pedidos, chat y reseñas siguen guardándose en cada celular.
- Premium y pagos.

## Emails (recuperar contraseña) — gratis con Brevo
1. Creá una cuenta en brevo.com (plan gratis: 300 emails por día).
2. En Brevo: Senders → agregá y verificá el email desde el que querés enviar (ej. el de Nivan).
3. En Brevo: SMTP & API → API Keys → creá una clave.
4. En Render → tu servicio → Environment: `BREVO_API_KEY` = la clave, `MAIL_DE` = ese email verificado.
Sin esas dos variables, "Olvidé mi contraseña" avisa que el envío no está configurado.
En tu computadora (sin Render) el código aparece en la consola del servidor.

## Fotos y videos en Cloudinary (para que la base no se llene)
La base gratis de Neon tiene 0,5 GB. Si se llena, Neon pausa **toda** la app (también el login). Por eso las fotos y videos de las
publicaciones van a Cloudinary (plan gratis: 25 créditos al mes entre espacio, ancho de banda y transformaciones; no pide tarjeta).
1. Creá una cuenta gratis en cloudinary.com.
2. En su panel, buscá **API Keys** (Settings → API Keys) y copiá la línea **API environment variable**: `CLOUDINARY_URL=cloudinary://clave:secreto@nombre`.
3. En Render → Environment agregá `CLOUDINARY_URL` con el valor `cloudinary://clave:secreto@nombre` (sin el `CLOUDINARY_URL=`). **No lo pegues en chats ni en GitHub: el secreto da acceso a tu cuenta.**
4. Cuando Render termine de desplegar, publicá algo con foto: en Cloudinary tiene que aparecer en la carpeta `nivan`.
- Si Cloudinary falla o no está configurado, las fotos se guardan en la base como respaldo.
- Si se borra la publicación o la cuenta, sus fotos/videos se borran también de Cloudinary.
- Las fotos del documento de identidad NUNCA van a Cloudinary: quedan en la base hasta que las revisan.
- Las fotos que ya estaban en la base siguen funcionando; solo las nuevas van a Cloudinary.

### Freno de seguridad del espacio
Como red de seguridad, al pasar `LIMITE_ALMACEN_MB` (por defecto 350) la base deja de aceptar fotos/videos nuevos. Todo lo demás
sigue andando. El panel de administración muestra cuántos MB se usan. Neon puede contar el espacio un poco distinto: revisá también su panel.

## Reportes y moderación desde la app
- Las personas reportan publicaciones y perfiles con el botón de siempre; ahora el reporte **llega al servidor** (una persona puede reportar cada cosa una sola vez).
- En la cuenta cuyo email está en `ADMIN_EMAILS` (por ejemplo `nivanatelier@gmail.com`), esos botones dicen **Moderar** y abren la ventana de moderación:
  pide la clave del panel (`ADMIN_CLAVE`) si hace falta, muestra la cuenta responsable y los reportes, y deja elegir:
  suspender para **comprar**, para **vender** o para **ambos** (por una cantidad de días), **banear para siempre**, **descartar** los reportes o **cancelar**.
  Siempre hay que escribir el motivo: la persona lo ve.
- Suspendida para vender: el servidor no la deja publicar y sus publicaciones dejan de verse (no se borran). Se recuperan al quitar la medida o al vencer los días.
- Suspendida para comprar: la app le frena la compra y le muestra el motivo. Los pedidos todavía no pasan por el servidor, así que este bloqueo solo se hace cumplir desde la app.
- Banear para siempre: no puede entrar (igual que antes). Las medidas también se pueden ver y quitar desde el panel de administración (buscando la cuenta).
- Los posts del feed y los comentarios todavía no están en el servidor: su botón de reportar sigue funcionando como antes (solo en el celular).
- Prueba automática: `ADMIN_EMAILS=admin@gmail.com ADMIN_CLAVE=... node server.js` y en otra terminal `ADMIN_CLAVE=... node prueba-reportes.js`.

## Publicaciones por país
- Las publicaciones de venta de Uruguay solo las ve gente de Uruguay, y las de Argentina solo gente de Argentina. `GET /api/publicaciones?pais=UY|AR` devuelve solo ese país (sin el parámetro usa el país de la cuenta, o Argentina).
- Los perfiles y sus posts del portafolio sí son de todos y viajan aparte (`GET /api/perfiles`).
- Se sacó del menú "Ver publicaciones del otro país" y "Se busca en mi país". Las rutas `/api/busquedas*` y la prueba `prueba-busquedas.js` quedaron en el servidor por si se quiere volver a usar, pero la app ya no las muestra.

## Si los mails de "Olvidé mi contraseña" no llegan
La app siempre responde "te mandamos un código" aunque el envío falle (así nadie puede averiguar qué emails tienen cuenta).
El panel ya no tiene botón de prueba de mails: el error real se ve en los logs de Render (busca "Brevo respondió"). Causas más comunes:
1. **Brevo bloquea la IP de Render** (error 401 "unrecognised IP"): Brevo → Security → Authorized IPs → *Deactivate blocking*.
2. `BREVO_API_KEY` tiene que ser una **API key** (`xkeysib-...`), no una clave SMTP (`xsmtpsib-...`).
3. `MAIL_DE` tiene que estar agregado y verificado en Brevo → Senders.
4. Después de cambiar variables en Render hay que esperar a que termine de desplegar.
5. Con un remitente @gmail.com Brevo cambia la dirección por una propia y el mail suele caer en **spam/promociones**. Para que llegue bien, usar un remitente de dominio propio.

## Revisar identidades (verificación manual)
La app no analiza las fotos: las recibe y quedan "pendientes". Mientras tanto la persona ya puede vender.
Para entrar al panel hacen falta **tres cosas**: cuenta con sesión iniciada, que su email esté en `ADMIN_EMAILS`, y la clave del panel (`ADMIN_CLAVE`).
1. En Render → Environment agregá:
   - `ADMIN_EMAILS` = los emails de las cuentas de Nivan que van a revisar, separados por coma (los dos).
   - `ADMIN_CLAVE` = una clave larga (mínimo 10 caracteres) que sepan solo ustedes dos. Sin esta variable el panel queda apagado.
2. Iniciá sesión en la app con tu cuenta → **Mi cuenta → Revisar identidades** (el botón solo aparece si sos admin).
3. Ingresá la clave del panel. Queda abierto 20 minutos desde el último uso; "Cerrar panel" lo bloquea ya.
4. "Ver fotos" → Aprobar o Rechazar (con motivo). Al **rechazar** las fotos se borran del servidor; al **aprobar** se guardan para poder revisarlas después y se borran cuando vos lo decidas (botón "Eliminar fotos"), al cancelar la identidad, con un baneo permanente o al eliminarse la cuenta.
   - Botón **Baneados / suspendidos**: lista por categoría (permanente, temporal, vender, comprar, comprar y vender), de la medida más antigua a la más reciente, con "Quitar medida".
   - Botón **Identidades aceptadas**: de la más antigua a la más reciente; "Ver fotos", "Eliminar fotos" y "Cancelar identidad". Arriba hay un botón **Eliminar TODAS las fotos guardadas** (borra las de todas las personas ya revisadas; las pendientes no se tocan y las identidades siguen aceptadas). Cancelar la identidad la deja como rechazada con el motivo: no puede vender y sus publicaciones no se ven (no se borran) hasta que se acepte de nuevo.
   - **Baneo permanente**: borra para siempre sus publicaciones, sus fotos/videos y las fotos de su identidad.
5. Cada ingreso, clave incorrecta y decisión queda en los logs de Render. 5 claves incorrectas = bloqueo de 15 minutos.

## Banear cuentas (desde el panel de administración)
Mi cuenta → **Revisar identidades** → clave del panel → sección **Cuentas**.
1. Escribí el email o el ID de la persona (ej: `maria12`) y tocá **Buscar**.
2. **Banear por días**: te pide la cantidad de días y el motivo. Cuando pasa la fecha, la cuenta vuelve sola.
3. **Banear para siempre**: te pide el motivo.
4. **Quitar baneo**: la cuenta vuelve a funcionar al instante.
- El motivo es obligatorio y la persona lo ve (al intentar entrar o al abrir la app).
- Con baneo: no puede entrar, no puede publicar y sus publicaciones dejan de verse en la app.
- Una cuenta baneada **no puede eliminar su cuenta** (si no, se saltearía el baneo y podría registrarse de nuevo).
- Las cuentas de administración (las de `ADMIN_EMAILS`) no se pueden banear.
- Cada baneo queda anotado en los registros de Render (quién, a quién, motivo).
- Rutas: `POST /api/admin/cuenta/buscar`, `/banear {usuarioId, tipo: permanente|temporal, dias, motivo}`, `/desbanear {usuarioId}`.

## Chat con las cuentas de Nivan (sin restricciones)
Las cuentas que están en `ADMIN_EMAILS` (por ejemplo `nivanatelier@gmail.com`) pueden mandar y recibir **números de teléfono y redes
sociales** en el chat, y quien les escribe también. Una cuenta suspendida del chat por compartir redes puede escribirles igual, para apelar.
La app sabe cuáles son esas cuentas por `GET /api/admins` (solo ids, nunca emails). Para que funcione, el email tiene que estar en
`ADMIN_EMAILS` en Render y la cuenta tiene que existir (haber iniciado sesión al menos una vez).

## Chats entre personas (en el servidor)
- Los mensajes de los chats ahora los guarda el servidor: dos personas en celulares distintos (y de países distintos) pueden escribirse.
- Archivo de la app: `js/33-chats-servidor.js`. Cada mensaje que mandás se sube solo; si no hay internet queda guardado en el celular y se sube cuando vuelva.
  La app busca mensajes nuevos cada 4 segundos con un chat abierto y cada 15 segundos si no.
- Solo van al servidor los mensajes de texto, las propuestas, el aviso de compra y el contexto. Lo personal (silenciar un chat, borrarlo solo para uno,
  ocultar un mensaje solo para uno) se queda en cada celular.
- El servidor controla: nadie puede mandar un mensaje "de" otra persona, solo se borran los mensajes propios (y dentro del primer día),
  y cada uno marca como leído solo su lado. Los textos se limpian de `<` y `>`.
- Al eliminar una cuenta se borran sus chats.
- Los mensajes de antes del servidor (los viejos que estaban solo en el celular) se quedan en ese celular.
- La base crea las tablas nuevas sola al arrancar (migración 9). Rutas: `GET /api/chats?desde=`, `POST /api/chats/enviar`, `/eliminar`, `/leido`.
- Prueba: `node prueba-chats.js` (con el servidor corriendo con una carpeta de datos nueva).

## Desactivar cuenta (en el servidor)
- Mi cuenta → Privacidad y seguridad → Eliminar / desactivar cuenta → **Desactivar temporalmente**: pide la contraseña y llama a `POST /api/desactivar`.
- Mientras está desactivada: su perfil no sale en `GET /api/perfiles`, sus publicaciones no se ven ni se pueden comprar, nadie puede escribirle y se cierran todas sus sesiones.
- Para reactivarla: iniciar sesión y aceptar la pregunta de la app (`POST /api/reactivar`). Si no acepta, se cierra la sesión y sigue desactivada.
- La base crea la columna sola al arrancar (migración 10). Se puede eliminar la cuenta estando desactivada.

## Reseñas (en el servidor)
- Las reseñas de las publicaciones de venta las guarda el servidor y las ve cualquier persona. Archivo de la app: `js/34-resenias-servidor.js`.
- El servidor controla las reglas: solo reseña quien compró esa publicación y ya la recibió (pedido "entregado"), dentro de los 30 días desde la entrega.
  Una sola puntuación con estrellas por persona y publicación, y hasta 2 comentarios. Borrar un comentario no devuelve el cupo.
- Nadie puede reseñar a nombre de otra persona ni sus propias publicaciones. Los textos se limpian de `<` y `>`.
- Si se borra la publicación o la cuenta, sus reseñas se borran también.
- Rutas: `GET /api/resenias?pais=AR`, `POST /api/resenias/crear {publicacionId, texto, estrellas}`, `POST /api/resenias/eliminar {id}`.
- La base crea la tabla sola al arrancar (migración 11).
- Los productos del catálogo base (sin vendedor) y las reseñas hechas antes de esto siguen solo en el celular donde se escribieron.
- La notificación "Nueva reseña" al vendedor todavía es local (las notificaciones no están en el servidor).

## Seguidores y likes en el servidor (migración 12)
- Tabla `conjuntos` (coleccion, clave, valor). Dos colecciones: `seguidores` (clave = cuenta seguida, valor = cuenta seguidora; las claves de tienda empiezan con `T:`) y `likes` (clave = id del post, valor = id de quien dio like).
- `POST /api/conjuntos/cambiar` y `GET /api/conjuntos?coleccion=...`. Cada persona solo agrega o saca lo suyo; quien es seguido también puede sacar a un seguidor.
- Si una cuenta es privada, quién la sigue no se ve para terceros (sí para ella y para quien la sigue).
- Al borrar una cuenta se borran sus seguimientos, los de otras personas hacia ella y los likes de sus posts.
- Cliente: `js/35-conjuntos-servidor.js`.

## Comentarios de posts y preguntas al vendedor (en el servidor)
- Archivo de la app: `js/36-comentarios-preguntas-servidor.js`. Las claves de siempre (`nivanComentariosPosts` y `nivanPreguntas`) pasan a ser una copia de lo que dice el servidor.
- **Comentarios de posts** (con respuestas y likes en cada comentario): se bajan al abrir un post y se refrescan cada 6 segundos mientras está abierto.
  Quien comenta, da like o borra lo ve al instante; si no hay internet, el comentario queda pendiente y se manda cuando vuelve la conexión.
  Pueden borrar un comentario quien lo escribió y la dueña o el dueño del post (se van también sus respuestas).
  Si la cuenta del post pasa a privada, los demás dejan de ver y de escribir comentarios.
- **Preguntas al vendedor**: las ve cualquiera; solo responde quien vende, y una sola vez por pregunta. Máximo 100 preguntas por publicación.
  A quien vende le llega el aviso "Nueva pregunta" y a quien preguntó "Te respondieron" (la primera vez que se bajan no se avisa de lo viejo).
- Los textos se limpian de `<` y `>`. Límites: comentario 300 caracteres, pregunta 300, respuesta 500.
- Las publicaciones del catálogo base (sin vendedor) siguen guardando sus preguntas solo en el celular.
- Al eliminar una cuenta se borran sus comentarios, sus preguntas y los comentarios de sus posts.
- La base crea las tablas nuevas sola al arrancar (migración 13). Rutas: `GET /api/comentarios?post=`, `POST /api/comentarios/crear|eliminar|like`,
  `GET /api/preguntas?pais=`, `POST /api/preguntas/crear|responder`.
- Prueba: `node prueba-comentarios.js` (con el servidor corriendo con una carpeta de datos nueva).

## Avisos (notificaciones) entre personas, en el servidor
- Un aviso para OTRA persona ("te dieron like", "empezó a seguirte", "nuevo pedido", "te respondieron un comentario", cupones, reclamos...) antes solo se guardaba en el celular de quien lo generaba.
  Ahora la app lo manda al servidor (`POST /api/notificaciones/enviar`) y la app de quien lo recibe lo baja desde cualquier celular (`GET /api/notificaciones?desde=`). Archivo de la app: `js/37-avisos-servidor.js`.
- Los avisos para uno mismo (recomendaciones, bajó el precio...) siguen locales. Los de mensajes de chat y de preguntas al vendedor no pasan por acá: ya se generan solos al bajar chats y preguntas.
- Reglas del servidor: solo tipos conocidos; los textos se limpian de `<` y `>`; un aviso de un pedido solo lo pueden mandar las dos personas de ese pedido; el de reseña solo le llega a quien vende esa publicación;
  tope de 1500 avisos por hora por persona y 120 por hora hacia una misma persona; no se manda a cuentas baneadas.
- Avisos que se reemplazan en vez de repetirse: nuevo seguidor, solicitud de perfil, like a publicación, like a comentario (uno por persona y cosa).
- Cada persona conserva los últimos 150 avisos y nada de más de 45 días. Marcar como leído o borrar sigue siendo solo en cada celular.
- La base crea la tabla sola al arrancar (migración 14). Se borran con la cuenta de quien los manda o los recibe.
- Prueba: `node prueba-avisos.js` (con el servidor corriendo con una carpeta de datos nueva y `ADMIN_EMAILS`/`ADMIN_CLAVE`).

## Bloqueos de usuarios y solicitudes para ver un perfil privado (en el servidor)
- **Bloqueos** (`js/35-conjuntos-servidor.js`, colección "bloqueos"): cada persona cambia solo sus propios bloqueos.
  El servidor le entrega a cada una sus bloqueos y los de quienes la bloquearon (así la app esconde a la otra persona en los dos sentidos).
  Los bloqueos de otras personas nunca se envían.
- **El servidor hace cumplir el bloqueo** (aunque alguien modifique la app): quienes se bloquearon no pueden escribirse en el chat,
  comentar ni dar like en los posts del otro, hacerse preguntas en una publicación, seguirse ni pedirse ver el perfil.
- **Solicitudes para ver un perfil privado** (`js/39-solicitudes-servidor.js`): pedir, cancelar, aceptar y rechazar pasan por el servidor.
  Sin internet quedan pendientes y se mandan cuando vuelve. Aceptar una solicitud hace que esa cuenta siga a quien aceptó,
  y recién ahí el servidor le entrega los posts de esa cuenta privada (también puede comentarlos). Rechazar no avisa a nadie.
- Las cuentas privadas ya no "esconden" sus posts de quienes las siguen ni de ellas mismas (antes ni ellas los recuperaban en otro celular).
- Al eliminar una cuenta se borran sus solicitudes y sus bloqueos.
- Rutas: `POST /api/conjuntos/cambiar` (colección `bloqueos`), `GET /api/conjuntos?coleccion=bloqueos`,
  `GET /api/solicitudes`, `POST /api/solicitudes/enviar|cancelar|responder`.
- Prueba: `node prueba-bloqueos.js` (con el servidor corriendo con una carpeta de datos nueva).
- **También se hace cumplir en las compras**: si cualquiera de las dos personas bloqueó a la otra, el servidor rechaza el pedido con un 403 ("No podés comprarle a este vendedor"), aunque alguien modifique la app. Está cubierto en `prueba-pedidos.js`.

## Cupones de descuento (en el servidor)
- Archivo de la app: `js/40-cupones-servidor.js`. Las claves de siempre (`nivanCupones` y `nivanCuponesGuardados_<id>`) pasan a ser una copia de lo que el servidor le muestra a cada persona.
- **Lo crea y maneja la tienda** (crear, pausar/reactivar, cambiar la audiencia, eliminar, enviarle un cupón a alguien): hace falta identidad aprobada.
  Reglas: código de 3 a 20 letras o números, no repetido entre cupones vigentes de cualquier tienda; porcentaje hasta 90%; hasta 100 cupones por tienda; si es de una publicación, tiene que ser suya.
- **Quién ve qué**: cualquiera ve los cupones públicos en el perfil de la tienda; quien cumple (sigue a la tienda o ya le compró) ve los de "seguidores"/"clientes"; los de "solo con el código" no se le muestran a nadie.
  Quien escribe un código lo busca en el servidor (tope de 60 códigos por hora). Cada persona solo ve a quiénes la tienda le habilitó ella misma, nunca la lista completa.
- **El descuento lo calcula el servidor al comprar** (`POST /api/pedidos/crear`): ignora el monto que mande la app. Aplica solo a los productos de esa tienda
  (o de esa publicación), nunca pasa del subtotal, revisa vencimiento, pausa y audiencia, y cuenta el uso de forma segura (si dos personas piden el último uso a la vez, solo una se lo lleva).
  Antes el servidor creía el descuento que mandaba la app (había que poner cualquier monto para comprar gratis).
- Los usos no se devuelven si después se cancela el pedido (igual que antes).
- Los cupones y códigos guardados que una cuenta ya tenía en su celular se suben solos, una sola vez, la primera vez que entra con esta versión.
- Al eliminar una cuenta se borran sus cupones y sus códigos guardados. La base crea las tablas sola al arrancar (migración 17).
- Rutas: `GET /api/cupones`, `POST /api/cupones/crear|actualizar|eliminar|habilitar|buscar|reclamar|quitar`.
- Prueba: `node prueba-cupones.js` (con el servidor corriendo con una carpeta de datos nueva y `ADMIN_EMAILS`/`ADMIN_CLAVE`).
- Todavía local: el aviso y el mensaje de chat de "te envío un cupón" se generan en el celular de la tienda y le llegan a la otra persona por los buzones de avisos y de chats.


## Avisos en el celular (notificaciones push)
Llegan aunque la app esté cerrada: mensajes de chat, preguntas y respuestas, comentarios y respuestas en posts, y todos los avisos entre personas
(pedidos, reseñas, seguidores, cupones, solicitudes...). Cada persona los activa con el botón de **Notificaciones → "Activar avisos en este celular"** y los puede apagar ahí mismo.
No usa librerías externas: el servidor firma con VAPID y cifra cada aviso (`backend/push.js`).

**Para encenderlos (una sola vez):**
1. En tu compu: `cd backend && node generar-vapid.js` → te da `VAPID_PUBLIC` y `VAPID_PRIVATE`.
2. En Render → Environment pegá las dos (la privada es secreta). Opcional: `VAPID_ASUNTO` (por defecto `mailto:nivanatelier@gmail.com`).
3. Redeploy. Sin esas dos variables el botón no aparece y todo lo demás funciona igual. Si cambiás las claves, cada persona tiene que volver a activar los avisos.

**Cómo se cuida:**
- Una cuenta puede tener hasta 5 celulares. Si otra cuenta entra en ese celular, el celular pasa a ser de ella; al cerrar sesión el celular deja de recibir los avisos de esa cuenta.
- Tope de 40 avisos push cada 10 minutos por persona. Los celulares que desinstalaron la app se borran solos.
- Si la app está abierta y a la vista no sale el cartel (ya se ve adentro). El aviso de chat no incluye el texto del mensaje, solo quién escribió.
- iPhone: solo funciona si la app está agregada a la pantalla de inicio (iOS 16.4 o más).
- Rutas: `GET /api/push/clave`, `POST /api/push/suscribir`, `POST /api/push/baja`. Prueba: `node prueba-push.js` (arranca su propio servidor).

## Solicitud a medida: foto de referencia adjunta en el mail
- La foto que sube la clienta en "Subí una imagen de referencia" viaja con la solicitud y llega **adjunta** al mail de nivanatelier (`referencia-<número>.jpg`).
- Una sola foto, máximo 3 MB (la app ya la achica antes de mandarla). Solo JPG, PNG o WebP: SVG, HTML o enlaces se rechazan.
- Si la clienta no sube foto, el mail sale como siempre. El mail dice "Foto de referencia: adjunta" cuando hay una.
- Prueba: `node prueba-medida-foto.js` (levanta su propio servidor y un "Brevo" falso).

## Stock (se descuenta al comprar)

Antes el stock era solo un número que se mostraba: comprar no lo tocaba y se podía vender más de lo publicado. Ahora lo controla el servidor:

- **Al comprar** (`POST /api/pedidos/crear`) se descuenta de cada publicación la cantidad pedida. Es atómico en la base (en PostgreSQL es una sola sentencia `UPDATE`): si dos personas piden la última unidad a la vez, solo una se la lleva y la otra recibe un 409.
- **Si no alcanza**, no se crea ningún pedido y no se descuenta nada (si el carrito tenía varias prendas, lo ya descontado se devuelve). El mensaje dice cuántas unidades quedan o que se agotó.
- **La misma prenda en dos líneas del carrito** (por ejemplo dos talles) se suma antes de comparar con el stock.
- **Si el pedido se cancela, el stock vuelve**: cuando lo cancela el vendedor y cuando vence sin pago (el barrido de `pagos-temporal`). Un pedido cancelado no se puede cancelar de nuevo, así que no se devuelve dos veces.
- **No cambia**: las publicaciones sin stock numérico (muy viejas) y los productos del catálogo base (sin vendedor) no se controlan, como antes. Una publicación en 0 sigue visible con "Sin stock por ahora".
- Al guardar una publicación, el servidor deja el stock como entero entre 0 y 10000.
- Una devolución o reembolso aprobado por reclamo **no** devuelve stock solo (la prenda puede volver dañada): la vendedora ajusta el stock a mano desde su publicación.
- En la app, después de comprar (o si el servidor rechaza por stock) se vuelve a bajar el stock actualizado.

Archivos: `stock.js` (lógica), `db-archivo.js` y `db-postgres.js` (`publicacionDescontarStock` / `publicacionDevolverStock`), `server.js` y `pagos-temporal.js`. Prueba: `prueba-stock.js` (con el servidor sin las variables de pago, como `prueba-pedidos.js`) y el apartado de stock en `prueba-vencimiento.js`.

## Envíos (Argentina)

El método de envío dejó de ser solo una etiqueta: ahora tiene costo y se le reconoce al vendedor. Por ahora solo Argentina (Uruguay queda como estaba, sin costo de envío).

- **El comprador elige** envío a una **sucursal** de la empresa de envíos o a su **domicilio**.
- Al vendedor se le deja elegir la empresa de envíos, pero en el pedido y en el aviso de pago confirmado se le **recomienda Andreani** (sus precios suelen ser mejores).
- **Envío gratis desde $100.000** en productos, ya con el cupón descontado. Se mira **por pedido** (cada vendedor despacha su propio paquete). Si no llega, el comprador paga el envío (**$16.000 a sucursal, $18.000 a domicilio**) y se suma al total que transfiere a NIVAN.
- **El vendedor ve qué envío eligió el comprador** y lo paga él a la empresa que prefiera. Si el comprador pagó el envío (pedido de menos de $100.000), **NIVAN se lo devuelve junto con el pago de la venta** cuando se lo libera (a los 30 días, después de que todo salió bien): el monto aproximado del tipo de envío elegido; si al vendedor le sale más barato, se queda con la diferencia. **Si el envío fue gratis (pedido de $100.000 o más), lo cubre el vendedor y NIVAN NO se lo devuelve.**
- **Cuenta que se le transfiere** = productos − comisión del 15% + envío que se le devuelve (0 si el envío fue gratis). **La comisión se calcula solo sobre los productos**, no sobre el envío. El panel de pagos (`/admin-pagos.html`) y los avisos al vendedor muestran ese desglose.
- **Cláusula del envío gratis a cargo del vendedor (Argentina).** Antes de crear su tienda o de publicar, el vendedor tiene que aceptar que el envío gratis desde $100.000 lo cubre él (cuadro en `js/44-clausula-envio.js`; también está en los Términos, sección 11, y se avisa en el formulario de Mi tienda). El servidor guarda quién la aceptó, cuándo y qué versión (colección `clausulaEnvio`, `GET/POST /api/vendedor/clausula-envio`) y **`/api/publicaciones/guardar` rechaza con 403 (`clausulaEnvio: true`) las publicaciones de Argentina de quien no la aceptó**. Uruguay no la pide. Si se cambia el texto, subir `VERSION_CLAUSULA_ENVIO` en `server.js` y `VERSION` en `js/44-clausula-envio.js`: todos tendrán que aceptarla de nuevo. Los vendedores que ya tenían publicaciones antes de este cambio la aceptan la próxima vez que publiquen o editen una publicación.
- **Cambiar los montos sin tocar código** (en Render → Environment): `ENVIO_AR_GRATIS_DESDE` (100000), `ENVIO_AR_SUCURSAL` (16000) y `ENVIO_AR_DOMICILIO` (18000). La app los lee de `GET /api/envios`.
- En el pedido se guardan `envioTipo` (`sucursal`/`domicilio`), `envioCosto` (lo que se le devuelve al vendedor; 0 si el envío fue gratis), `envioAprox` (cuánto cuesta aproximadamente el envío elegido), `envioComprador` (lo que pagó el comprador, 0 si fue gratis), `envioGratis` y `productosTotal`. `total` es lo que paga el comprador (productos + envío). Los pedidos viejos no tienen esos campos y se calculan como siempre.
- En Argentina el servidor exige elegir sucursal o domicilio (400 si no). El valor viejo `Retiro` de versiones anteriores de la app se toma como sucursal.

Archivos: `envios.js` (reglas), `server.js` (`/api/pedidos/crear` y `/api/envios`), `pagos-temporal.js` (`desglose`), `js/43-envios.js` (checkout y bloque del vendedor), `admin-pagos.js`. Pruebas: `prueba-envios.js` (con el pago por transferencia activado, como se explica arriba de ese archivo) y `prueba-envios-app.js` (código de la app, sin servidor).

## Pagos temporal (transferencia manual)

### Plazo para devoluciones y reembolsos = el mes de retención
El comprador puede pedir devolución o reembolso **mientras NIVAN retiene el dinero**: hasta `pagoTemporal.liberarEl` (30 días desde que se confirma el pago). Pasada esa fecha ya no puede reclamar. Si el pedido no tiene pago retenido, el plazo es de 30 días desde la entrega.
- Lo controla el servidor (`DIAS_RECLAMO` en `server.js`, al guardar el pedido) y también la app (`finReclamoPedidoNivan` en `js/02-pedidos.js`).
- Se avisa: en el checkout (`js/42-pagos-temporal.js`), en el pedido del comprador y del vendedor, en la notificación de "Pago confirmado" (comprador) y "Venta confirmada" (vendedor), en el cuadro de reclamo y en los términos (cláusulas 10 y 12, Argentina y Uruguay).
- Si se cambia `PAGO_TEMP_DIAS`, el plazo cambia solo, pero el texto de los términos dice "30 días" y hay que cambiarlo a mano.


### Compra protegida y prendas a medida
- **Cada publicación** muestra "🛡️ Compra protegida: si no llega como esperabas podés solicitar una devolución o reembolso" (`js/11-interfaz-resenas.js`). Cubre prendas con fallas o distintas de lo publicado; no cubre el arrepentimiento.
- **Motivos de reclamo permitidos** (`MOTIVOS_RECLAMO` en `server.js` y `MOTIVOS_RECLAMO_NIVAN` en `js/02-pedidos.js`): "No es lo que pedí", "Llegó dañada o con fallas", "Me llegó otro talle del que pedí". Los motivos de preferencia ("No me gustó", "Otro motivo") ya no existen.
- **Prendas a medida: sin devolución.** Un pedido donde todas las prendas son talle "A medida" no admite reclamo (lo rechaza el servidor y la app esconde los botones). Se avisa en la publicación, con una confirmación al agregarla al carrito y en los términos (cláusulas 9 y 12).
- **Cada caso se cierra una sola vez**: un pedido admite un solo reclamo. Cuando queda rechazado o reembolsado, el comprador no puede volver a reclamar ese pedido, ni borrar el reclamo para hacer otro.
- Si un pedido mezcla prendas a medida con otras, se puede reclamar, pero las a medida no entran (el servidor no distingue cuál prenda reclama el comprador).
- Prueba: `prueba-pedidos.js` (apartado "Compra protegida").

Módulo **temporal** (`pagos-temporal.js`) para cobrar por transferencia a un alias/CVU único de NIVAN hasta tener Mercado Pago. Todo lo suyo está marcado `PAGOS-TEMPORAL` para sacarlo fácil (ver el encabezado del archivo).

**Cada país tiene su propia cuenta de NIVAN** (se muestra la del país del pedido):

| | Argentina | Uruguay |
|---|---|---|
| Alias (activa el país) | `PAGO_TEMP_ALIAS` | `PAGO_TEMP_ALIAS_UY` |
| CVU / cuenta | `PAGO_TEMP_CVU` | `PAGO_TEMP_CUENTA_UY` |
| Titular | `PAGO_TEMP_TITULAR` | `PAGO_TEMP_TITULAR_UY` |
| Banco | `PAGO_TEMP_BANCO` | `PAGO_TEMP_BANCO_UY` |

`PAGO_TEMP_DIAS` = días hasta liberar (igual para los dos países, por defecto 30). Un país sin alias sigue comprando como siempre.

`PAGO_TEMP_HORAS` = horas que tiene el comprador para subir el comprobante (por defecto 24, mínimo 1, máximo 720). Pasado ese plazo el pedido se cancela solo, queda como "cancelado por falta de pago" y el comprador recibe un aviso. El vendedor nunca lo ve. Si NIVAN rechaza un comprobante, el plazo vuelve a empezar desde el rechazo. El servidor revisa cada 10 minutos y también al intentar subir un comprobante tarde. Los pedidos que ya estaban esperando antes de activar esto también vencen, contando desde que se crearon.

Comisión: el panel de pagos calcula el 15% de NIVAN sobre el total de cada pedido, igual para Argentina y Uruguay. En cada pago por liberar muestra cuánto transferirle al vendedor (total menos comisión), y al marcarlo como liberado guarda ese monto y le avisa al vendedor. Si cambiás el porcentaje, hay que cambiar `COMISION_PORCENTAJE` en `pagos-temporal.js` y el texto de los términos. Los pedidos cancelados, que se devuelven al comprador, muestran el total completo sin comisión.

Aviso de pagos listos: cuando llega la fecha de liberación de un pago, las cuentas de `ADMIN_EMAILS` reciben una notificación con el resumen (cuántos pagos y a cuántos les falta la cuenta del vendedor), con push si lo tienen activado. Al tocarla se abre el panel de pagos. Si siguen pendientes se recuerda una vez por día. Los pedidos cancelados, que hay que devolver, no entran en este aviso.
La cuenta que carga el vendedor: en Argentina CVU/CBU de 22 números o alias; en Uruguay alias o número de cuenta (se puede agregar el banco).

Panel para el equipo: **`/admin-pagos.html`** (misma sesión de administradora y clave que el panel de identidades). Ahí se confirman o rechazan los comprobantes (se ve el alias del país donde tenía que llegar la plata) y se marcan los pagos como liberados al vendedor o devueltos al comprador.

Flujo: compra → "esperando" → el comprador sube el comprobante → "verificando" → NIVAN confirma o rechaza → si confirma, el vendedor ve el pedido, recibe un aviso para cargar su CVU/alias y queda la fecha de liberación → pasada esa fecha se le transfiere y se marca "liberado".

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /api/pagos-temporal/datos` | cualquiera con sesión | Alias/CVU de NIVAN de cada país (`paises.AR` / `paises.UY`). |
| `POST /api/pagos-temporal/comprobante` | comprador | `{numeroPedido, foto}` → pasa a "verificando". |
| `POST /api/pagos-temporal/cobro` | vendedor | `{pedidoId, cuenta}` CVU (22 números) o alias. |
| `POST /api/admin/pagos-temporal/lista` | admin | Pendientes de verificar y pagos por liberar. |
| `POST /api/admin/pagos-temporal/resolver` | admin | `{numeroPedido, decision: confirmar/rechazar, motivo}`. |
| `POST /api/admin/pagos-temporal/cerrar` | admin | `{pedidoId, accion: liberado/devuelto}`. |

Prueba: `PAGO_TEMP_ALIAS=nivan.pagos PAGO_TEMP_ALIAS_UY=nivan.uy ... node server.js` y `node prueba-pagos-temporal.js` (ver el encabezado de la prueba).

## Historial de devoluciones por persona (HISTORIAL-DEVOLUCIONES)

Cada compra con reclamo (devolución o reembolso) queda guardada en el pedido, con el motivo, el comentario que escribió el comprador y la respuesta del vendedor. El panel arma el historial de cada persona a partir de sus pedidos (no se guarda nada aparte y los pedidos no se borran).

- En `admin-pagos.html`: sección **Historial de devoluciones por persona** (buscar por nombre, ID, email o número de pedido) y, dentro de cada pedido con reclamo, el comentario de ese reclamo + todos los reclamos anteriores del comprador.
- Ruta: `POST /api/admin/historial-devoluciones` (solo admin con el panel desbloqueado): `{texto}` o `{usuarioId}`.
- Marca una señal de atención ("⚠️") si tiene 3 o más reclamos, o si la mitad o más de sus compras tiene reclamo (`historialDevolucionesDe` en `server.js`).
- Prueba: está dentro de `prueba-pagos-temporal.js`.
- El DNI no se puede buscar: Nivan guarda solo las fotos del documento, no el número.

## Devoluciones: 48 horas para que el vendedor resuelva y paso a NIVAN (DEVOLUCIONES)
Código: `backend/devoluciones.js`, panel `admin-reclamos.html` y `js/02-pedidos.js` (tarjeta del reclamo). Pruebas: `prueba-devoluciones.js` (con servidor y base limpia, sin pagos por transferencia activados) y `prueba-devoluciones-tiempo.js` (sin servidor, mueve el reloj).
- El comprador pide la devolución o el reembolso y la app lo manda directo al chat con el vendedor. El servidor anota el plazo: `DEVOLUCION_HORAS`, 48 por defecto (1 a 168). La app no puede cambiar ese plazo.
- Si el vendedor la **acepta**, queda `aprobado` y NIVAN se suma: los dos reciben un aviso y un botón "Hablar con NIVAN" que abre un chat con la cuenta de NIVAN (la primera de `ADMIN_EMAILS` que exista, guardada en `reclamo.soporteId`).
- Si la **rechaza** o pasan las 48 horas sin respuesta, queda `escalado` y lo resuelve NIVAN. Cada 10 minutos el servidor pasa a NIVAN lo vencido, y también lo hace en el momento si el vendedor intenta responder tarde. Un rechazo ya no cierra el caso: pasa a NIVAN.
- NIVAN lo resuelve en `/admin-reclamos.html`: **Aprobar devolución** o **Cancelar devolución** si es injusta para el vendedor (en ese caso tiene que escribir el motivo, que ven el comprador y el vendedor). También puede cancelar una que todavía está con el vendedor. El panel tiene un botón para ver el historial de devoluciones del comprador.
- El comprador puede cancelar su devolución mientras siga abierta (`solicitado`, `aprobado` o `escalado`). Una devolución cancelada o resuelta no se reabre.
- Estados de `pedido.reclamo.estado`: `solicitado`, `aprobado`, `escalado`, `rechazado` (ya no se usa, queda por los reclamos viejos), `cancelado`, `completado`. Los campos `creadoEn`, `venceEl`, `escaladoEn`, `motivoEscalado`, `soporteId`, `resueltoPor`, `resolucion` y `canceladoPor` los escribe solo el servidor.
- Un reclamo abierto (cualquiera menos `rechazado` o `cancelado`) frena la liberación del dinero al vendedor en el panel de pagos y no entra en el aviso de pagos listos para liberar.
- Cuando se aprueba una devolución, el reembolso al comprador y la liberación del dinero siguen siendo manuales desde `admin-pagos.html`.

## Envío en Uruguay (Correo Uruguayo: a sucursal o a domicilio)

- En Uruguay el envío es siempre por **Correo Uruguayo**, y el comprador elige si lo recibe **en una sucursal de Correo Uruguayo** o **en su domicilio** (igual que en Argentina, pero con una sola empresa).
- Hoy las dos opciones cuestan **$U 210**. Se pueden separar sin tocar código con las variables `ENVIO_UY_SUCURSAL` y `ENVIO_UY_DOMICILIO` en Render. Si no están definidas, valen las dos lo que diga `ENVIO_UY_CORREO` (nombre anterior de la variable, por defecto 210).
- **Envío gratis desde $U 1.500** en productos por pedido (ya con el cupón descontado; se cambia con `ENVIO_UY_GRATIS_DESDE`). Igual que en Argentina, lo cubre el vendedor: NIVAN no se lo devuelve. Por eso en Uruguay el vendedor también tiene que aceptar la cláusula de envío gratis antes de crear su tienda o publicar (el servidor responde 403 con `clausulaEnvio: true` si falta).
- Si el pedido no llega a $U 1.500, lo paga el comprador (se suma al total que transfiere a NIVAN) y NIVAN se lo devuelve al vendedor junto con el pago de la venta, según el tipo elegido. La comisión se calcula solo sobre los productos.
- Al vendedor se le avisa (en el pedido y en el aviso de pago confirmado) qué tipo de envío eligió el comprador y que despache por Correo Uruguayo: con otra empresa puede salirle más caro y NIVAN solo reconoce el monto del envío elegido.
- Si el comprador no elige sucursal o domicilio (o manda un valor inválido), el servidor responde 400 y no se crea el pedido. La app vieja que mandaba `Retiro` se toma como sucursal.
- Los pedidos de Uruguay hechos cuando el envío era único (`envioTipo: "correo"`) se siguen mostrando como "Envío por Correo Uruguayo". Los nuevos quedan como `sucursal` o `domicilio`.
- Código: `backend/envios.js` (cálculo) y `js/43-envios.js` (lo que ve el comprador y el vendedor).

## Verificación de identidad: documento repetido, motivos y borrado automático

- **Número de documento al aprobar:** quien revisa escribe el número que figura en la foto (6 a 10 números; puntos y espacios no cuentan). El número **no se guarda**: solo una huella (HMAC con `DNI_SECRETO`). Si el mismo documento ya está verificado en otra cuenta, el servidor responde 409 y dice cuál; no se puede aprobar dos veces.
- **Se libera** al cancelar la identidad o cuando la persona elimina su cuenta. Con un **baneo permanente** la huella se conserva: esa persona no puede volver a verificarse con el mismo documento.
- **Motivos de rechazo** listados en el panel (`admin-verificaciones.js`, `MOTIVOS_RECHAZO`): se elige por número o se escribe uno propio. La persona ve el motivo y puede volver a subir las fotos.
- **Borrado automático:** las fotos de una identidad ya revisada se borran solas a los `VERIF_FOTOS_DIAS` días (7 por defecto; `0` = no borrar solas). Las pendientes nunca se borran. Las de un rechazo se borran al instante, como antes. La identidad sigue aprobada: solo se borran las fotos.
- Variables en Render: `DNI_SECRETO` (el blueprint la genera sola; si la cambiás, los documentos ya verificados dejan de detectarse como repetidos) y `VERIF_FOTOS_DIAS`.
- Prueba: `prueba-identidad.js` (para ver el borrado automático levantá el servidor con `VERIF_FOTOS_DIAS=0.00001`).

## Selfie con código
- Al sacarse la selfie, la app abre la cámara frontal y muestra un número de 4 cifras que **emite el servidor** (`POST /api/verificacion/codigo`): la persona lo escribe en un papel y lo sostiene junto a su cara. Si el navegador no deja abrir la cámara, usa el selector de fotos con cámara frontal (el código igual se pide).
- El código vale 60 minutos, va firmado y se usa **una sola vez**: una foto vieja o de otra persona no puede tenerlo. `POST /api/verificacion` responde 400 si falta, venció, fue modificado o ya se usó.
- Quien revisa ve el código en cada solicitud del panel y confirma que sale en la foto; si no, rechaza con el motivo "En la selfie no se ve el código…".
- Funciona en el registro y en "Estado de verificación". Si el registro tarda más de 60 minutos, las fotos no se envían y se piden de nuevo desde Privacidad y seguridad.

## Panel de vendedor: pasos para empezar a vender
Orden de los botones: **Mi tienda** (se llama **Crear tienda** hasta que se crea) → **Mi tipo de trabajo** → **Crear publicación nueva** → el resto.
- Sin tienda, todos los botones menos el primero se ven grises. Con tienda, se desbloquea "Mi tipo de trabajo". Con el tipo de trabajo elegido, se desbloquea todo.
- Al crear la tienda la app abre sola "Mi tipo de trabajo"; al elegirlo por primera vez abre sola "Crear publicación nueva".
- Un botón gris no abre nada: solo avisa qué falta. Crear una publicación por otro camino (ej: el + del perfil) también manda al paso que falte.
- Con tienda, el tipo de trabajo no se puede dejar vacío (si no, el panel quedaría bloqueado).
- Está en `js/10-publicaciones.js` (`pasoPendienteVenderNivan`, `actualizarPanelVenderNivan`), `js/20-mi-tienda.js` y `index.html` (`#listaVenderNivan`, atributo `data-paso`).
- Ya no existe el cartel "Todavía no cargaste tu tipo de trabajo" en el formulario de publicación.


## Fecha exacta de cada verificación (identidad)

- Antes, si a una verificación le faltaba la fecha de revisión (o era 0), la pantalla "Estado de verificación" mostraba "31 dic 1969". Ahora una fecha vacía o 0 nunca se muestra como fecha.
- Cada vez que se revisa una verificación (aprobada, rechazada o cancelada) se guarda una línea en `verificacion.historial` con las fechas exactas de envío y de revisión (`server.js`: `historialVerif`, `verificacionPublica`). Al volver a enviar se conserva el historial anterior.
- La pantalla (`js/09-verificacion-cuenta.js`) muestra "Enviada el … · Revisada el …" con día y hora, y debajo el **Historial de verificaciones**.
- Las verificaciones aprobadas antes de este cambio no tienen la fecha guardada: dicen "Fecha de revisión no registrada" hasta que se vuelvan a verificar. Las cuentas de administración muestran la fecha en que se creó la cuenta.
- Prueba: `prueba-identidad.js`.

## Moderación: borrar contenido y suspender para publicar / comentar

En la ventana **Moderar** (los botones "Reportar" de las cuentas de administración):

- **Borrar contenido:** el botón "🗑️ Borrar este post / comentario / publicación" elimina lo que se está moderando (pide el motivo, que la persona recibe por aviso al celular si tiene los avisos activados). Borrar un post borra también sus comentarios; borrar un comentario borra sus respuestas. Los reportes de eso quedan "resueltos". Ruta: `POST /api/admin/contenido/borrar`. Los perfiles no se borran desde acá (se suspenden o banean).
- **No reaparece:** lo borrado queda anotado (`moderacionBorrados`) para que el celular de la persona no lo vuelva a subir: un post borrado se filtra al guardar el perfil y una publicación borrada no se puede guardar de nuevo con el mismo id (puede crear una nueva).
- **Suspensiones combinables:** se pueden marcar varias a la vez, por X días: 🛒 comprar, 🏷️ vender y publicar productos, 📝 publicar posts, 💬 comentar y hacer preguntas. "Banear para siempre" sigue aparte. El servidor las guarda como `alcance` (`posts`, `comentarios`, `vender+posts`, etc.; `comprar_vender` sigue igual que siempre) y `POST /api/admin/cuenta/banear` acepta `acciones: [...]`.
- Con "publicar posts" suspendido no puede agregar posts nuevos (sí editar el resto de su perfil); con "comentar" suspendido no puede comentar, responder comentarios ni hacer/responder preguntas de productos. Los productos de quien solo tiene esas dos suspensiones **no se ocultan** (solo se ocultan con "vender" o baneo total).
- Prueba: `prueba-moderacion.js`.


## Colección NIVAN (outfits completos)

- Es una sección aparte para colgar **outfits completos que inspiren a la gente**. Se pueden **comprar** como cualquier prenda (carrito, stock, envío, pago por transferencia y comisión funcionan igual), pero **solo las cuentas oficiales de NIVAN (la de Argentina y la de Uruguay) pueden publicar ahí**.
- "Cuenta oficial" = la que tiene la insignia de NIVAN: `nivanatelier@gmail.com` más las que se sumen con la variable `INSIGNIA_EMAILS` en Render (separadas por coma). Para la cuenta de Uruguay, agregá su email a `INSIGNIA_EMAILS`.
- **Panel de Vendedor**: solo las cuentas oficiales ven el botón **✨ Colección NIVAN** (de otro color). Ahí pueden crear un outfit nuevo (el formulario es el de siempre, pero queda en la colección), ver la colección como la ve la gente y editar/pausar/eliminar desde *Mis publicaciones*.
- **Seguridad**: la marca `coleccionNivan` de cada publicación la decide el servidor (`/api/publicaciones/guardar`): si la cuenta no tiene la insignia, se borra. Nadie más puede publicar ni pisar un outfit.
- Los outfits **no aparecen** en el Home, el buscador, los recomendados ni en el perfil de la tienda: viven solo en la Colección NIVAN.
- El aviso **"✨ Nueva colección disponible ya"** del Home aparece cuando una cuenta oficial publica un outfit nuevo (dura 48 horas o hasta que se cierra) y **lleva a la Colección NIVAN**.
- Cada país ve los outfits de su propia cuenta oficial (como el resto de las publicaciones).
- Código: `js/45-coleccion-nivan.js` (pantallas y botón), `js/01-base.js` (aviso y filtro del Home), `backend/server.js` (control de quién puede publicar). Pruebas: `prueba-coleccion.js` (servidor, con `INSIGNIA_EMAILS=oficial.coleccion@gmail.com`) y `prueba-coleccion-app.js` (app).

## Cuerpo 3D (pestaña Medidas): ojos, grasa corporal y deslizar

- **Archivos**: `modelos/cuerpo3d-mujer.glb` y `modelos/cuerpo3d-hombre.glb` (el cuerpo, ojos, cejas, pestañas, dientes y lengua de cada género), `js/46-cuerpo3d-medidas.js` (la matemática que deforma el cuerpo) y `js/12-limites-archivos.js` (el visor con Three.js: `iniciarCuerpo3D()`).
- **Ojos**: las coordenadas de textura (UV) de los ojos de los dos `.glb` hacían que todo el frente del ojo cayera en el puntito negro de la esquina de la imagen, por eso se veían negros. Ahora cada ojo se proyecta de frente sobre su iris y pupila. Si volvés a exportar los modelos desde MakeHuman/Blender, revisá que el UV de `m_ojos` ponga la pupila al frente (la prueba lo avisa).
- **Grasa corporal** (deslizador de 0 a 100, el 50 es el modelo tal como viene): antes solo engrosaba brazos y piernas y el torso quedaba igual. Ahora también cambia **busto, cintura, cadera y la panza** (la panza se adelanta, la espalda no). Los porcentajes salen de la tabla `GRASA` al principio de `46-cuerpo3d-medidas.js` (`cintura: 0.15` = 15 % más ancha con el deslizador al máximo); si querés más o menos efecto, cambiá esos números. Hacia el lado "delgado" el cambio es un 15 % más suave que hacia el lado "con grasa"; la panza es más redondeada y los brazos acompañan al hombro. El deslizador de grasa se aplica sobre el modelo base (las medidas escritas ya no lo deforman, ver abajo).
- **Deslizar entre pestañas**: girar el modelo con el dedo, mover los deslizadores o tocar el panel de medidas **ya no cambia de pestaña** (antes saltaba a Notificaciones o a Buscar). Está en `empiezaEnScrollHorizontalPropioNivan()` de `js/12-limites-archivos.js`.
- **Importante al cambiar los `.glb`**: el service worker guarda los modelos y solo los renueva al subir `VERSION` en `sw.js` (ahora `nivan-v112`).
- **Esculpir tocando y arrastrando** (la forma del cuerpo ya NO sale de las medidas): las medidas de busto, cintura, cadera y altura son **solo de referencia** y no deforman el modelo. Se toca una parte del cuerpo y se arrastra: hacia afuera la agranda, hacia adentro la achica (pecho, cintura, cadera, muslos, brazos, etc.). Tocar **fuera del cuerpo** gira el modelo; con un segundo dedo se hace zoom (el trazo se cancela). Los Deslizadores de Musculatura y Grasa siguen funcionando y la forma esculpida va encima.
  - Botones arriba del visor: **✏️ Esculpir / 🔄 Girar** (modo girar: todo el arrastre gira el modelo), **◉ Pincel** (Chico / Mediano / Grande), **⇄ Simetría** (por defecto sí: lo que se hace de un lado se copia al otro), **↩ Deshacer** (hasta 20 pasos) y **⟲ Reiniciar** (vuelve a la forma original; se puede deshacer).
  - El pincel solo mueve puntos cercanos que miran para el mismo lado (tocar el pecho no mueve la espalda ni el otro brazo) y hay un tope de corrimiento (12 % del alto del modelo, ≈ 19 cm).
  - Se guarda solo, en el dispositivo (`localStorage`, clave `nivanFormaCuerpo3D`), una forma por género: solo los puntos movidos, en milésimas de unidad. No se sube al servidor.
  - Código: la matemática del pincel está en `js/46-cuerpo3d-medidas.js` (`calcularPincel`, `esculpir`, `serializarForma`, `leerForma`) y los toques/botones en `js/12-limites-archivos.js` (`iniciarCuerpo3D()`); estilos de los botones al final de `css/styles.css` (`.visorHerramientas`).
- Prueba: `node prueba-cuerpo3d.js` (sin servidor ni navegador; revisa los UV de los ojos, que la grasa engrose el torso, que el gesto de deslizar no salte de pestaña, el pincel de esculpir —agrandar, achicar, simetría, tope, guardar y leer—, que las medidas no deformen el modelo y que `VERSION` esté subida).


- **Girar / hacer zoom al modelo 3D ya no cambia de pestaña**: el gesto de deslizar entre pestañas (`12-limites-archivos.js`) ahora ignora todo gesto en el que hubo dos dedos y espera a que se levante el último dedo; además toda la tarjeta de Medidas (visor, herramientas, barra y deslizadores) quedó protegida.
- **Ojos negros (arreglado)**: la textura de los ojos tenía la pupila y un iris oscuro ocupando todo lo que se ve entre los párpados. Ahora el visor (`12-limites-archivos.js`: `uvOjos` y `aclararTexturaOjos`) agranda la parte blanca (`ESCALA_UV_OJOS = 1.25`) y aclara el iris; la pupila queda negra. Los `.glb` no se tocaron.
- **Respiración**: el pecho y la panza se expanden y los hombros y la cabeza suben apenas, en ciclos de `SEGUNDOS_RESPIRACION = 4.2`. Se hace en la placa de video (`CODIGO_RESPIRACION`), así que no cambia las posiciones del cuerpo y no choca con esculpir; se frena mientras se esculpe y se apaga si el celular tiene "reducir movimiento". Para más o menos movimiento, cambiá los números 0.04 / 0.03 / 0.06 / 0.04 / 0.08 de ese código.
