# Knowledge Capturer

Web app instalable (PWA) para capturar desde el móvil **notas**, **artículos** e **ideas** y guardarlos directamente en la bandeja de entrada (`00 📥 Inbox`) de una bóveda de Obsidian versionada en GitHub.

Cada captura se convierte en un fichero Markdown con el frontmatter de la bóveda y se sube como un commit. En el ordenador basta con `git pull` para tenerla en Obsidian.

## Cómo funciona

| Tipo | Carpeta | Contenido |
| --- | --- | --- |
| Nota | `00 📥 Inbox/Quick-Notes` | `type: note`, `status: inbox`, título y texto |
| Artículo | `00 📥 Inbox/Articles` | `type: article`, `url`, `source`, `status: inbox`; el comentario va a «Mi reflexión» |
| Idea | `00 📥 Inbox/Ideas` | `type: idea`, `status: inbox`; el texto va a «La idea» |

- **Compartir:** una vez instalada en Chrome para Android, aparece en el menú «Compartir». Al compartir un enlace se abre con el título y el enlace rellenos y el tipo Artículo seleccionado.
- **Sin conexión:** las capturas se guardan en el móvil como pendientes y se suben al recuperar la conexión o al pulsar «Reintentar». Cada pendiente se puede editar o borrar.
- **Borrador:** lo que estés escribiendo se conserva aunque se cierre la app. Si compartes algo entretanto, el borrador se aparta y vuelve al guardar.
- **Nombres:** el fichero se llama como el título, sin los caracteres que Obsidian no admite. Si ya existe, se añade « 2», « 3»…
- **Commits:** `docs(inbox):📝 capture "<título>"`. La app solo crea ficheros nuevos; nunca modifica ni borra.

## Instalación

1. **Crea un token** en <https://github.com/settings/personal-access-tokens/new>:
   - *Repository access:* **Only select repositories** → solo el repositorio de la bóveda.
   - *Permissions → Repository permissions → Contents:* **Read and write**.
   - *Expiration:* la que prefieras; cuando caduque, crea otro.
2. **Abre la app en Chrome para Android** y, desde el menú ⋮, elige **Instalar aplicación** (o **Añadir a pantalla de inicio**).
3. En **⚙️ Ajustes**, pega el token, revisa propietario, repositorio y rama, y pulsa **Probar conexión**.

## Privacidad

- El token y las capturas pendientes se guardan solo en el navegador del dispositivo (`localStorage`).
- La app solo se comunica con `api.github.com`: su política de seguridad de contenido bloquea cualquier otro destino.
- Si pierdes el móvil, revoca el token en GitHub.

## Desarrollo

Sin dependencias ni compilación: HTML, CSS y JavaScript estándar.

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas de la lógica (`lib.js` y `sync.js`) con el *test runner* de Node |
| `npm run serve` | Sirve la app en <http://localhost:8000> |
| `npm run art` | Regenera el icono y los ornamentos (`tools/make-art.mjs`; los PNG se convierten con `sips`, solo en macOS) |

| Fichero | Contenido |
| --- | --- |
| `lib.js` | Formato de las notas, nombres, rutas y validación (lógica pura) |
| `sync.js` | Subida a GitHub y cola de pendientes, sin interfaz |
| `app.js` | Interfaz, borrador y almacenamiento local |
| `app.css` | Sistema visual de códice iluminado: pergamino en claro y cuero en oscuro |
| `art/`, `icons/` | Ornamentos e iconos generados |
| `fonts/` | UnifrakturCook y Almendra, con su licencia (SIL OFL 1.1) |
| `sw.js` | Service worker: instalación y apertura sin conexión |
| `manifest.webmanifest` | Datos de la app y registro en el menú «Compartir» |
