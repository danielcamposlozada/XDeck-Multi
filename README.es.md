<div align="center">
  <img src=".github/assets/icon.png" width="128" alt="Ícono de XDeck Multi">
  <h1>XDeck Multi</h1>
  <p><b>Un cliente de 𝕏 estilo TweetDeck para macOS, Windows y Linux, con varias cuentas en la misma ventana.</b></p>
  <p><a href="README.md">English</a> · <b>Español</b></p>
  <a href="https://github.com/danielcamposlozada/XDeck-Multi/releases/latest"><img src="https://img.shields.io/github/v/release/danielcamposlozada/XDeck-Multi?style=flat-square" alt="Última versión"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-blue?style=flat-square" alt="Plataformas">
  <a href="https://github.com/danielcamposlozada/XDeck-Multi/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/danielcamposlozada/XDeck-Multi/ci.yml?style=flat-square&label=CI" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/danielcamposlozada/XDeck-Multi?style=flat-square" alt="Licencia"></a>
  <br><br>
  <img src=".github/assets/hero-dark.png" width="900" alt="XDeck Multi en modo oscuro con cuatro columnas lado a lado: posts de NASA, la Estación Espacial Internacional, GitHub y Figma">
</div>

> [!NOTE]
> XDeck Multi es un fork de [XDeck](https://github.com/morishin/XDeck), de [Shintaro Morikawa](https://github.com/morishin). Le suma varias cuentas, un editor de columnas, una columna de búsqueda y una edición para Windows y Linux.

## ¿Por qué XDeck Multi?

- **TweetDeck ya no está para la mayoría.** X Pro necesita un plan pago. XDeck Multi muestra tu timeline, notificaciones, listas y búsquedas lado a lado con una cuenta gratis.
- **Una ventana para todas tus cuentas.** La personal y la del trabajo tienen cada una sus columnas, su sesión y su botón para postear. Sin cerrar sesión y volver a entrar.
- **Sin claves de API ni servidores.** Cada columna es x.com, así que todo lo que ofrece X sigue funcionando, y tus datos solo van a X.

## Funciones

### Columnas
- Para ti, Siguiendo, Notificaciones, Perfil, Búsqueda y cualquier página de 𝕏 (una lista, una búsqueda, una comunidad).
- Columnas de búsqueda: escribí algo como `from:NASA` al agregar una columna y muestra los posts más recientes.
- Botón **Columns**: agregá, quitá y reordená columnas. Los cambios se ven al instante.
- Arrastrá una columna por su barra de título para moverla directo en la ventana: la columna entera sigue al cursor y las demás se corren. Con clic derecho en la barra de título la movés un lugar. Ninguna página se recarga mientras acomodás.
- Cuando una columna sale de su página (una búsqueda, un post, un perfil), un botón ‹ en su barra de título la lleva una página atrás. Con clic derecho en la barra de título volvés a la página propia de la columna.
- Una barra de título en cada columna con su tipo y su cuenta. Con dos cuentas o más, un punto de color las distingue. Con clic derecho → **Rename…** le ponés tu propio nombre a la columna.
- Arrastrá el borde entre dos columnas para hacer una más ancha o más angosta (240–900). Doble clic en el borde la vuelve al ancho normal.
- ⌘K: escribí parte del nombre de una columna para saltar a ella, o una búsqueda para agregar una columna al lado de la que estás usando.
- XDeck Multi vuelve a abrir donde la dejaste: mismo tamaño, posición y pantalla, y la misma columna activa.
- Si la página de una columna se cierra (a menudo para liberar memoria), se recarga sola.
- Contador de novedades: una pastilla del color de acento en la columna de notificaciones de cada cuenta (o en su primera columna) y el total en el ícono del Dock o de la barra de tareas. Se apaga con **Show Unread Counts**.
- **Auto Refresh** por columna (clic derecho en su barra de título): cada 1, 5 o 15 minutos, solo mientras no estés leyendo ni escribiendo ahí.
- Claro, oscuro o **Match System**: clic derecho en el interruptor de modo oscuro.
- **Temas** (en **Skins → Customize**): Nord, Dracula, Solarized oscuro y claro, Sepia, Alto contraste, Catppuccin Mocha y Latte, Tokyo Night, Gruvbox oscuro y claro, Rosé Pine, One Dark y Everforest, más un color de acento a elección (lima por defecto, o el azul de 𝕏 y cinco más). Cambian los colores de las páginas de 𝕏 y de las barras de la app, y mantienen legibles los links en las páginas claras.
- **Tipografía** para los títulos, las ventanas y los números de la app (System, Technical, Plex, Character, Editorial, Soft Serif) y una **fuente para los posts** de 𝕏 (Inter, Atkinson Hyperlegible Next, IBM Plex Sans, Literata, Source Serif 4 o la del sistema). Todas vienen con la app, con licencia SIL Open Font License.
- Clic derecho sobre un link a un perfil o un post: **Open Link in New Column**, **Open Link in Column ▸** u **Open Link in Browser**.
- Mientras cargan, las columnas muestran la silueta de sus posts y aparecen con un fundido cuando 𝕏 ya los dibujó.
- ¿Quitaste una columna sin querer? Tocá **Undo** en el aviso que aparece unos segundos.
- Al abrir una foto o un video, esa columna ocupa toda la ventana.

### Skins
Cambiá todo el aspecto con un clic: colores, tipografía, bordes, barras de título y algunos efectos dentro de las páginas de 𝕏. Abrí **Skins** en la barra de abajo (View → Skin en macOS).

![Los seis skins lado a lado: Broadsheet Ink, Broadsheet Color, Neon Drift, Root, Monolith y Glasshouse](.github/assets/skins/all-skins.jpg)

| Skin | Cómo se ve | Variantes |
|---|---|---|
| **Broadsheet Ink** | Un diario matutino: tinta sobre papel, títulos con serif y un grano de papel fino. Fotos y videos en grises (opcional) | Day, Night |
| **Broadsheet Color** | La edición del fin de semana: papel marfil, bermellón y azul marino | Day, Night |
| **Neon Drift** | Ciudad de noche: degradés de coral a dorado, o lima ácida y ultravioleta | Sunset Strip, Acid |
| **Root** | Una terminal: IBM Plex Mono en todo y un prompt `>` en la columna activa | Green, Amber |
| **Monolith** | Brutalista: losa negra con números de columna enormes, hormigón con regla, o colores de golosina con sombras duras | Slab, Béton, Candy Block |
| **Glasshouse** | Vidrio de los 2000: barras translúcidas sobre una aurora, botones de gel y orbes que brillan | Day, Night |

Los skins con Day/Night siguen el modo claro u oscuro de la app. Cada skin recuerda lo que cambies en **Customize** (tema, acento, tipografía y fuente de los posts), y **𝕏 Default** conserva el aspecto que tenías.

### Varias cuentas
- Cada columna puede usar una cuenta de 𝕏 distinta.
- Una columna cuya cuenta no inició sesión muestra un botón **Sign In** en su barra de título. Entrá con usuario y contraseña: las passkeys y “Iniciar sesión con Google/Apple” no funcionan dentro de la app.
- Cada cuenta tiene su propia sesión, aislada y guardada.
- Inicio de sesión guiado, de a una cuenta, que muestra cuál sigue, con la opción "Skip for Now" para dejarla para después.
- La primera columna de cada cuenta conserva el botón para postear, así siempre publicás desde la cuenta correcta.

### Lectura
- Ocultá anuncios y posts promocionados con un interruptor.
- **Descargá videos y GIFs** con el botón ⬇︎ de cada uno. Se guardan en tu carpeta Descargas, en la mejor calidad que ofrece 𝕏, con el progreso en el botón y en la barra de abajo.
- Zoom y recarga de todas las columnas a la vez, desde la barra de abajo o el teclado.
- La barra de navegación de celular de 𝕏 está oculta, así las columnas angostas muestran solo posts.

## Galería

#### Skins
![La ventana Skins con los seis skins, Root elegido, sus variantes y efectos](.github/assets/skins/skins-sheet.jpg)

| | |
|---|---|
| ![Broadsheet Ink](.github/assets/skins/broadsheet-ink.jpg) **Broadsheet Ink** | ![Broadsheet Color](.github/assets/skins/broadsheet-color.jpg) **Broadsheet Color** |
| ![Neon Drift, Sunset Strip](.github/assets/skins/neon-drift.jpg) **Neon Drift** | ![Root, Green](.github/assets/skins/root.jpg) **Root** |
| ![Monolith, Slab](.github/assets/skins/monolith.jpg) **Monolith** | ![Glasshouse, Day](.github/assets/skins/glasshouse.jpg) **Glasshouse** |

#### Agregar y reordenar columnas
![La ventana Columns, con la lista de columnas y el formulario para agregar una](.github/assets/columns-sheet.png)

#### Búsquedas como columnas
![Una columna de búsqueda con su buscador, al lado de otra columna](.github/assets/search.png)

## Instalación

Descargá el archivo para tu sistema desde la [última versión](https://github.com/danielcamposlozada/XDeck-Multi/releases/latest).

| Sistema | Archivo |
|---|---|
| macOS 13.3 o posterior (Apple silicon e Intel) | `XDeck-Multi-<versión>-macOS.zip` |
| Windows 10 o posterior | `XDeck-Multi-Setup-<versión>.exe` |
| Linux (x86-64) | `XDeck-Multi-<versión>-x86_64.AppImage` o `xdeck-multi_<versión>_amd64.deb` |

### Primera apertura

Las apps no están firmadas por Apple ni por Microsoft, así que la primera vez hay que hacer un paso más.

- **macOS:** descomprimí el archivo y mové **XDeck Multi** a Aplicaciones. Abrila una vez, andá a **Ajustes del Sistema → Privacidad y seguridad** y hacé clic en **Abrir igualmente**.
- **Windows:** si SmartScreen muestra "Windows protegió su PC", hacé clic en **Más información → Ejecutar de todas formas**.
- **Linux (AppImage):** hacelo ejecutable con `chmod +x XDeck-Multi-*.AppImage` y abrilo. En Ubuntu 24.04 y Linux Mint 22 necesita FUSE 2: `sudo apt install libfuse2t64`.
- **Linux (.deb):** `sudo apt install ./xdeck-multi_*_amd64.deb`.

## Uso

### Atajos de teclado

En Windows y Linux, usá Ctrl en lugar de ⌘.

| Atajo | Acción |
|---|---|
| ⌘ 1 … ⌘ 9 | Ir a la columna 1–9 |
| ⌃ Tab / ⌃ ⇧ Tab | Columna siguiente / anterior (Ctrl+Tab / Ctrl+Shift+Tab) |
| ⌘ [ | Atrás en la columna activa (Alt+← o Ctrl+[ en Windows y Linux) |
| ⇧ ⌘ R | Recargar la columna activa |
| ⌥ ⌘ ← / ⌥ ⌘ → | Mover la columna activa (Ctrl+Shift+RePág / AvPág en Windows y Linux) |
| ⌘ + / ⌘ − | Acercar / alejar |
| ⌘ 0 o ⌘ . | Zoom normal |
| ⌘ R | Recargar todas las columnas (también F5 en Windows y Linux) |
| ⌘ F | Ajustar la ventana a las columnas |
| ⌘ E | Editar columnas |
| ⌘ K | Ir a una columna por su nombre, o agregar una columna de búsqueda |
| ⌘ , | Abrir la carpeta de configuración |
| ⌘ / | Ver los atajos de teclado |
| Alt ← / Alt → | Mover a la izquierda o a la derecha la columna cuya barra de título tiene el foco (Windows y Linux) |

La columna activa, la última que tocaste o a la que saltaste, tiene una línea del color de acento en su barra de título. En macOS todos los comandos están también en la barra de menús (View, Columns, Help). Un clic en la barra de título de una columna la sube hasta arriba. Con clic derecho tenés Back, Reload Column, Move Left/Right, Remove Column y Edit Columns….

### Configuración

El botón **Columns** sirve para agregar, quitar y reordenar columnas. Todo lo demás está en `settings.json`: apretá ⌘, para abrir su carpeta, editá el archivo y reiniciá la app.

```json
{
  "$schema": "./schema.json",
  "columnWidth": 400,
  "columns": [
    { "type": "forYou" },
    { "type": "search" },
    { "type": "custom", "url": "https://x.com/i/lists/123456789" },
    { "type": "following", "account": "trabajo" },
    { "type": "notifications", "account": "trabajo" }
  ]
}
```

| Campo | Qué hace |
|---|---|
| `columnWidth` | Ancho de cada columna en puntos. Si no está, las columnas se reparten el ancho de la ventana. |
| `type` | `forYou`, `following`, `notifications`, `profile`, `search` o `custom`. |
| `url` | Para las columnas `custom`: cualquier dirección web, como una lista o una búsqueda. |
| `account` | Nombre opcional de la cuenta de 𝕏 de esa columna. Las columnas con el mismo nombre comparten sesión; las que no lo tienen usan la sesión principal. No distingue mayúsculas. |
| `title` | Nombre opcional para la barra de título de la columna. Se pone con **Rename…** en el menú de la barra de título. |
| `width` | Ancho opcional en puntos al 100% de zoom (240–900); se pone arrastrando el borde entre columnas. Los valores `narrow` / `wide` de antes siguen funcionando. |
| `refresh` | Opcional: recarga la columna cada `1`, `5` o `15` minutos mientras no la estés usando. Se pone con **Auto Refresh** en el menú de la barra de título. |

Dónde está `settings.json`:

| Sistema | Ruta |
|---|---|
| macOS | `~/Library/Containers/com.danielcamposlozada.XDeckMulti/Data/.config/XDeckMulti/` |
| Windows | `%APPDATA%\XDeckMulti\` |
| Linux | `~/.config/XDeckMulti/` |

## Requisitos

- **macOS 13.3 o posterior.** Las sesiones separadas y guardadas de las cuentas extra necesitan **macOS 14 o posterior**. En macOS 13 duran hasta que cerrás la app, porque WebKit no puede guardar más de una sesión en versiones anteriores.
- **Windows 10 o posterior**, de 64 bits.
- **Linux** x86-64 con GTK 3.

## Preguntas frecuentes

**¿Usa la API de 𝕏?**
No. Cada columna es x.com dentro de la app, y XDeck Multi solo ajusta cómo se ve la página. No hay claves de API ni más límites que los del sitio.

**¿Mi contraseña está segura?**
Iniciás sesión en x.com, dentro de la app. XDeck Multi nunca ve ni guarda tu contraseña. Las sesiones quedan en tu computadora, una por cuenta.

**Las passkeys no funcionan. ¿Por qué?**
Las passkeys solo funcionan en navegadores, no dentro de otras apps. Entrá con tu contraseña y, si lo usás, el código de verificación en dos pasos.

**Una columna queda vacía o 𝕏 se ve distinto.**
𝕏 cambia su sitio seguido. Apretá ⌘R para recargar. Si sigue mal, [abrí un issue](https://github.com/danielcamposlozada/XDeck-Multi/issues) con una captura.

**¿Puedo usarla junto al XDeck original?**
Sí. XDeck Multi tiene su propio nombre, identificador y carpeta de configuración.

## Compilar desde el código

### macOS

Necesita Xcode 26 o posterior (el ícono usa el formato de Icon Composer).

```sh
git clone https://github.com/danielcamposlozada/XDeck-Multi.git
cd XDeck-Multi
xcodebuild -project XDeck.xcodeproj -scheme XDeck -configuration Release -derivedDataPath build \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM= build
open "build/Build/Products/Release/XDeck Multi.app"
```

### Windows y Linux

Necesita Node.js 22.12 o posterior. Para empaquetar, mirá [`desktop/README.md`](desktop/README.md).

```sh
cd desktop
npm ci
npm start
```

Cómo funcionan por dentro las dos ediciones está explicado en [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Contribuir

Los reportes de errores y los pull requests son bienvenidos. Para cambios grandes, abrí un issue primero. Las dos ediciones comparten los scripts de página de [`shared/`](shared), y `npm run check` en `desktop/` verifica que coincidan con el código de macOS.

## Créditos

- [XDeck](https://github.com/morishin/XDeck), de [Shintaro Morikawa](https://github.com/morishin), la app sobre la que está hecho este fork.
- Varias cuentas, editor de columnas y edición para Windows y Linux: [Daniel Campos Lozada](https://noamdan.com).

## Licencia

[MIT](LICENSE). XDeck Multi no está afiliado a 𝕏 Corp.
