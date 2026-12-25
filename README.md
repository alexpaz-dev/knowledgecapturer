<img src="icons/icon.svg" alt="" width="96" align="right">

# Knowledge Capturer

Captura notas, artículos e ideas desde el móvil, guárdalos en tu bóveda de [Obsidian](https://obsidian.md) alojada en GitHub y léela sin conexión.

Es una web app instalable (PWA), sin servidor, sin dependencias y sin compilación. Cada captura se convierte en un fichero Markdown y se sube como un commit; en el ordenador basta con `git pull` para tenerla en Obsidian.

| Capturar | Últimas capturas | Bóveda | Una nota, en tema oscuro |
| --- | --- | --- | --- |
| <img src="docs/capturar.webp" alt="Formulario de captura con un artículo relleno" width="200"> | <img src="docs/ultimas.webp" alt="Lista de las últimas capturas" width="200"> | <img src="docs/boveda.webp" alt="Carpetas de la bóveda, con el buscador y el aviso de un artículo sin procesar" width="200"> | <img src="docs/nota-oscuro.webp" alt="Una nota de concepto con su ficha y enlaces a otras notas, en tema oscuro" width="200"> |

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
- **Sin sorpresas:** cada captura es un fichero nuevo y un commit (`docs(inbox):📝 capture "<título>"`). Nunca borra, y en las notas que ya existen solo cambia la marca de revisada. Si el nombre ya existe, añade « 2», « 3»…

## Leer la bóveda

La sección **Bóveda** muestra las notas y permite marcarlas como revisadas.

- **Copia en el móvil:** la primera vez descarga todas las notas y después solo las que cambian, así que se leen y se buscan sin conexión. Las imágenes se descargan al verlas y también quedan guardadas.
- **Navegación** por carpetas, mapas de contenido y enlaces `[[…]]`. Los enlaces a la web se abren fuera de la app.
- **Búsqueda** por título, alias y texto, sin distinguir acentos.
- **Qué carpetas:** Sources, Knowledge, Projects, Reviews y Maps-of-Content. Del Inbox solo se abren las notas desde «Últimas capturas», que las encuentra aunque ya se hayan movido a otra carpeta. No se descargan plantillas ni configuración.
- **Revisión:** las notas con `reviewed: false` aparecen en «Pendientes de revisar» y llevan al final el botón **Marcar como revisada**, que cambia solo esa propiedad, en un commit (`docs(sources):📝 mark "<título>" as reviewed`). Hace falta conexión. Si la nota ha cambiado en GitHub, primero se actualiza para que la leas otra vez.
- **Artículos sin procesar:** avisa de los que siguen en `00 📥 Inbox/Articles` y de cuáles hay que procesar en el ordenador, con el motivo.

Las vistas de Obsidian Bases (`.base`) no se pueden abrir. La excepción es la vista por temática que incrustan los mapas de contenido: en su lugar aparece la lista de notas de esa temática.

## Úsala con tu bóveda

La app publicada apunta a la bóveda de su autor. Para usarla con la tuya:

1. Haz un *fork* y cambia `VAULT` en [`app.js`](app.js) por tu usuario, repositorio y rama. Si tu bóveda tiene otras carpetas o plantillas, ajústalas en [`lib.js`](lib.js) y [`vault.js`](vault.js).
2. Publícala con GitHub Pages: *Settings → Pages → Deploy from a branch → `main`*.
3. [Crea un token](https://github.com/settings/personal-access-tokens/new) de permisos finos:
   - *Repository access:* **Only select repositories** → solo el repositorio de la bóveda.
   - *Permissions → Repository permissions → Contents:* **Read and write**.
4. Abre la app en Chrome para Android y, en el menú ⋮, elige **Instalar aplicación**.
5. En **Ajustes** (el engranaje), pega el token y pulsa **Probar conexión**.

## Privacidad

- El token, el borrador, las capturas pendientes y la copia de la bóveda se guardan solo en el navegador del dispositivo (`localStorage` e IndexedDB).
- El HTML que haya en una nota se muestra como texto: nunca se ejecuta.
- La app solo se comunica con `api.github.com`: su política de seguridad de contenido bloquea cualquier otro destino.
- Si pierdes el móvil, revoca el token en GitHub. Eso no borra la copia de la bóveda, que queda protegida por el bloqueo del móvil. Para borrarla, elimina los datos del sitio en Chrome.

## Desarrollo

HTML, CSS y JavaScript estándar. Solo hace falta Node para las pruebas.

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas de la lógica (`lib.js`, `sync.js`, `markdown.js` y `vault.js`) con el *test runner* de Node |
| `npm run serve` | Sirve la app en <http://localhost:8000> |
| `npm run art` | Regenera el icono y los ornamentos (los PNG se convierten con `sips`, solo en macOS) |

| Fichero | Contenido |
| --- | --- |
| `lib.js` | Formato de las notas, nombres, rutas y validación (lógica pura) |
| `sync.js` | Subida a GitHub y cola de pendientes, sin interfaz |
| `app.js` | Interfaz de captura, borrador, ajustes y navegación entre secciones |
| `vault.js` | Descarga de la bóveda, carpetas, enlaces, búsqueda, revisión y artículos sin procesar, sin interfaz |
| `markdown.js` | Conversor de Markdown de Obsidian a un árbol de nodos |
| `reader.js` | Interfaz de la sección Bóveda |
| `db.js` | Copia de la bóveda en IndexedDB |
| `dom.js` | Atajos para crear elementos |
| `app.css` | Sistema visual de códice iluminado: pergamino en claro y cuero en oscuro |
| `sw.js` | Service worker: instalación y apertura sin conexión |
| `manifest.webmanifest` | Datos de la app y registro en el menú «Compartir» |
| `tools/make-art.mjs` | Dibuja `icons/` y `art/` |

Para probarla en un móvil Android por USB, ejecuta `adb reverse tcp:8000 tcp:8000` y `npm run serve`, y abre <http://localhost:8000> en el móvil.

## Licencia

[MIT](LICENSE). Las tipografías de `fonts/`, UnifrakturCook y Almendra, tienen su propia licencia (SIL Open Font License 1.1), incluida en la misma carpeta.
