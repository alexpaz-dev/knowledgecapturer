<img src="icons/icon.svg" alt="" width="96" align="right">

# Knowledge Capturer

Captura notas, artículos e ideas desde el móvil y guárdalos en tu bóveda de [Obsidian](https://obsidian.md) alojada en GitHub.

Es una web app instalable (PWA), sin servidor, sin dependencias y sin compilación. Cada captura se convierte en un fichero Markdown y se sube como un commit; en el ordenador basta con `git pull` para tenerla en Obsidian.

| Capturar | Últimas capturas | Tema oscuro |
| --- | --- | --- |
| <img src="docs/capturar.webp" alt="Formulario de captura con un artículo relleno, en tema claro" width="260"> | <img src="docs/ultimas.webp" alt="Lista de las últimas capturas, en tema claro" width="260"> | <img src="docs/capturar-oscuro.webp" alt="Formulario de captura en tema oscuro" width="260"> |

## Qué hace

- **Tres tipos de captura**, cada uno con su carpeta y su plantilla:

  | Tipo | Carpeta | Contenido |
  | --- | --- | --- |
  | Nota | `00 📥 Inbox/Quick-Notes` | Título, texto y enlace opcional |
  | Artículo | `00 📥 Inbox/Articles` | Título, enlace y un comentario, que va a «Mi reflexión» |
  | Idea | `00 📥 Inbox/Ideas` | Título, la idea y un enlace opcional |

- **Compartir desde Android:** una vez instalada, aparece en el menú «Compartir». Al compartir un enlace se abre con los datos rellenos y el tipo Artículo seleccionado.
- **Sin conexión:** las capturas esperan en el móvil y se suben al recuperar la conexión. Mientras tanto se pueden editar o borrar.
- **Borrador:** lo que estés escribiendo se conserva aunque se cierre la app.
- **Sin sorpresas:** solo crea ficheros nuevos, con un commit por captura (`docs(inbox):📝 capture "<título>"`). Nunca modifica ni borra. Si el nombre ya existe, añade « 2», « 3»…

## Úsala con tu bóveda

La app publicada apunta a la bóveda de su autor. Para usarla con la tuya:

1. Haz un *fork* y cambia `VAULT` en [`app.js`](app.js) por tu usuario, repositorio y rama. Si tu bóveda tiene otras carpetas o plantillas, ajústalas en [`lib.js`](lib.js).
2. Publícala con GitHub Pages: *Settings → Pages → Deploy from a branch → `main`*.
3. [Crea un token](https://github.com/settings/personal-access-tokens/new) de permisos finos:
   - *Repository access:* **Only select repositories** → solo el repositorio de la bóveda.
   - *Permissions → Repository permissions → Contents:* **Read and write**.
4. Abre la app en Chrome para Android y, en el menú ⋮, elige **Instalar aplicación**.
5. En **Ajustes** (el engranaje), pega el token y pulsa **Probar conexión**.

## Privacidad

- El token, el borrador y las capturas pendientes se guardan solo en el navegador del dispositivo (`localStorage`).
- La app solo se comunica con `api.github.com`: su política de seguridad de contenido bloquea cualquier otro destino.
- Si pierdes el móvil, revoca el token en GitHub.

## Desarrollo

HTML, CSS y JavaScript estándar. Solo hace falta Node para las pruebas.

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas de la lógica (`lib.js` y `sync.js`) con el *test runner* de Node |
| `npm run serve` | Sirve la app en <http://localhost:8000> |
| `npm run art` | Regenera el icono y los ornamentos (los PNG se convierten con `sips`, solo en macOS) |

| Fichero | Contenido |
| --- | --- |
| `lib.js` | Formato de las notas, nombres, rutas y validación (lógica pura) |
| `sync.js` | Subida a GitHub y cola de pendientes, sin interfaz |
| `app.js` | Interfaz, borrador y almacenamiento local |
| `app.css` | Sistema visual de códice iluminado: pergamino en claro y cuero en oscuro |
| `sw.js` | Service worker: instalación y apertura sin conexión |
| `manifest.webmanifest` | Datos de la app y registro en el menú «Compartir» |
| `tools/make-art.mjs` | Dibuja `icons/` y `art/` |

Para probarla en un móvil Android por USB, ejecuta `adb reverse tcp:8000 tcp:8000` y `npm run serve`, y abre <http://localhost:8000> en el móvil.

## Licencia

[MIT](LICENSE). Las tipografías de `fonts/`, UnifrakturCook y Almendra, tienen su propia licencia (SIL Open Font License 1.1), incluida en la misma carpeta.
