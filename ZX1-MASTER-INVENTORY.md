# DIRTYFINGAZ ZX1 · INVENTARIO MAESTRO

> Índice técnico de referencia. Consultar este archivo antes de modificar, conectar o reemplazar módulos. Distingue archivos reales, responsabilidades conocidas y trabajo pendiente. No implica que una función esté terminada o probada.

- Proyecto: DIRTYFINGAZ ZX1
- Repositorio: https://github.com/alexandermaulen/Dirtyfingaz-ZX1
- Línea canónica documentada: `main`
- Documento de decisiones: `CM-ZX1-SURVEY.md`
- Última actualización de este inventario: 2026-12-03

## 1. Mapa de superficies

| ID | Nombre fácil de buscar | Archivo | Responsabilidad | Estado conocido |
|---|---|---|---|---|
| ZX1-VIEW-01 | CREATOR / SAMPLER VIEW | `creator-zx1.html` | Interfaz sampler vertical, hardware GUI, pads, pantallas y controles Creator | Existente; conservar sin cambios colaterales |
| ZX1-HOST-01 | ZX1 HOST / HOME | `index.html` | Entrada host, navegación de vistas e iframe Creator | Existente |
| ZX1-ENGINE-01 | CREATOR AUDIO ENGINE | `creator-engine.html` | Motor Creator: AudioContext, transporte lookahead, samples, voces, DSP, patrones y comunicación con Creator | Implementado; scheduler actual usa setInterval de 20 ms en hilo principal; arquitectura objetivo documentada en `docs/AUDIO-ENGINE-ARCHITECTURE-2026.md` |
| ZX1-VIEW-02 | DJ MIX / TURNTABLE VIEW | `dj-mix.html` | Página independiente DJ Mix, plato digital, menú curvo, 3 knobs y fader vertical | Vista hardware conectada al motor host mediante puente same-origin; QA físico pendiente |
| ZX1-NAV-DJMIX-01 | DJ MIX FULLSCREEN NAVIGATION | `index.html` + `dj-mix.html` | La pestaña MIX abre `dj-mix.html` a pantalla completa como Creator; botón `← ZX1` solicita volver al inicio del host | Integrado; navegación verificada a nivel de código |
| ZX1-DJMIX-HOST-01 | DJ MIX HOST · DUAL DECK | `index.html` + `dj-mix.js` | Vista DJ Mix existente del host: Deck A/B, carga de archivos, play/pause, CUE, crossfader local y modo AMIGO con señalización P2P | Código presente; QA de audio/dispositivos pendiente |
| ZX1-DJMIX-HOST-CSS-01 | DJ MIX HOST STYLES | `dj-mix.css` | Estilos de la vista dual-deck existente en el host | Vinculado desde `index.html`; no es el CSS de `dj-mix.html` |
| ZX1-DJMIX-HOST-AUDIO-01 | DJ MIX HOST AUDIO LOGIC | `dj-mix.js` | Web Audio para dos decks, mezcla/crossfader y conexión P2P entre teléfonos | Implementación existente; no confundir con la vista hardware nueva |
| ZX1-DJMIX-HW-01 | DJ MIX HARDWARE VIEW | `dj-mix.html` | Página hardware con plato, media luna, tres perillas y fader responsive | Puente same-origin conectado al audio host; scratch avanzado y QA físico pendientes |
| ZX1-DJ-STYLE-01 | DJ MIX VISUAL STYLE | CSS interno de `dj-mix.html` | CRT completo, scanlines, pixel art, Game Boy/Nokia 90s, relieve 2D/3D y verde neón | Incluido en DJ MIX |
| ZX1-DJ-ORIENT-01 | DJ MIX RESPONSIVE LAYOUT | CSS `@media(orientation:portrait/landscape)` en `dj-mix.html` | Reorganiza el deck para vertical y horizontal | Implementado en código; pendiente QA físico iPhone 11 |
| ZX1-DJ-INTERACT-01 | DJ MIX HARDWARE AUDIO BRIDGE | JavaScript interno de `dj-mix.html` + `index.html` + `dj-mix.js` | Selector A/B, LOAD, PLAY/PAUSE, CUE, scrub de plato, crossfader y knobs GAIN/FILTER/FX sobre el motor Web Audio del host | Integración de audio real en código; P2P ahora envía señal procesada pre-fader; scratch avanzado, SYNC/LOOP/EQ y QA físico pendientes |
| ZX1-NAV-01 | CREATOR DJ MIX ENTRY | `creator-zx1.html` | Acceso visible DJ MIX desde la superficie Creator | Añadido; verificar ubicación visual y flujo desde host |
| ZX1-STORAGE-01 | PROJECT / SAMPLE STORAGE | `zp-storage.js` | Persistencia local de proyectos y samples | Existente; no modificar para DJ Mix sin contrato explícito |
| ZX1-CORE-01 | COMMAND CORE | `zp-core.js` | Registro y ejecución de comandos internos | Existente |
| ZX1-UI-01 | UI SYSTEM STYLES | `zp-ui-system.css` | Estilos estructurales de la interfaz hardware Creator | Existente |
| ZX1-AGENT-01 | CONTEXTUAL AGENT | `zp-agent.js`, `zp-agent.css`, `zp-agent-registry.json` | Agente contextual, acciones permitidas y diccionario de controles | Existente |
| ZX1-LAYOUT-01 | PANEL / ENCODER LAYOUT | `zp-layout.js`, `zp-layout.css` | Dock/paneles contextuales y comportamiento LX/RX | Existente |

## 2. Archivos de documentación y validación

| Nombre fácil de buscar | Archivo | Uso |
|---|---|---|
| MASTER INVENTORY | `ZX1-MASTER-INVENTORY.md` | Este mapa rápido de módulos y archivos |
| MASTER SURVEY | `CM-ZX1-SURVEY.md` | Decisiones, requisitos, fases y trazabilidad |
| PROJECT README | `README.md` | Entrada general, arquitectura y flujo de desarrollo |
| VALIDATION SCRIPT | `scripts/validate-zx1.mjs` | Validación estática, contratos y snapshot de encuesta |
| BROWSER SMOKE | `scripts/smoke-step-grid.mjs` | Pruebas de navegador descritas en el README/Survey |
| GITHUB PAGES WORKFLOW | `.github/workflows/pages.yml` | Publicación manual según configuración documentada |

## 3. DJ MIX · diseño aprobado como referencia

La referencia visual del usuario es el sampler DJ horizontal verde fosforescente, con estética de pantalla CRT completa, píxel marcado tipo Game Boy/Nokia de los años 90, textura de fósforo/scanlines y carcasa con volumen 2D/3D.

Composición horizontal 16:9:
- Plato digital grande en el lado izquierdo.
- Pantalla de menú curva tipo media luna inmediatamente al lado del plato.
- Tres perillas en columna vertical.
- Fader DJ vertical en el borde derecho.
- Controles PLAY y PAUSE en el lado izquierdo.
- Chasis con tornillos, biseles y textura CRT.

Composición vertical:
- Reorganización responsive del mismo módulo al girar el teléfono.
- No debe perderse el estado de la vista al cambiar orientación.
- La referencia visual entregada en el chat no está guardada como archivo de imagen dentro del repositorio. El CSS/HTML actual recrea el lenguaje visual; no afirmar que la imagen original está incorporada como asset.

## 4. DJ MIX · arquitectura y conexión pendiente

Hay dos superficies DJ distintas y no deben confundirse:

- **DJ MIX HOST (existente):** `index.html` contiene el módulo dual-deck; `dj-mix.js` implementa carga de audio en Deck A/B, play/pause, CUE al inicio, crossfader local y modo AMIGO con señalización/conexión P2P entre dos teléfonos. `dj-mix.css` da estilo a este módulo. El código existe; su QA real de audio, permisos, Safari y conexión entre dispositivos debe verificarse por separado.
- **DJ MIX HARDWARE VIEW (nueva):** `dj-mix.html` recrea la referencia física verde CRT, plato, menú curvo, tres knobs y fader responsive. Su puente same-origin `postMessage` está conectado a `index.html` + `dj-mix.js`; las acciones de carga, transporte, CUE, scrub, fader y knobs actúan sobre el audio del host. La vista no crea un motor de audio duplicado.

Trabajo futuro: completar y validar el comportamiento de scratch de vinilo, definir SYNC/LOOP/EQ con semántica real, comprobar la mezcla local/P2P en Safari y dispositivos físicos, y medir latencia/continuidad. El puente reutiliza el motor host y evita duplicar AudioContexts. `creator-engine.html` permanece fuera de esta intervención.

Pendientes de la nueva vista hardware:
1. LOAD/BROWSE, PLAY/PAUSE, CUE, scrub temporal, knobs GAIN/FILTER/FX y fader: conectados en código al host.
2. Convertir el scrub temporal en scratch de vinilo con respuesta de velocidad/tono y probar gestos largos/cortos.
3. Definir e implementar SYNC con detección/alineación BPM y fase; no simular sincronía con cambios visuales.
4. Definir LOOP con límites IN/OUT y cuantización musical real.
5. Definir EQ de bandas y su cadena de audio; no etiquetar el menú FX/EQ como implementado antes de conectar DSP real.
6. Verificar preservación de estado vertical/horizontal y ejecutar QA físico Safari/iPhone.
7. Medir latencia, discontinuidades, clipping y consumo en sesiones prolongadas.

### 4.1 Búsqueda por controles · DJ MIX HARDWARE VIEW

Decisión aprobada: **un solo plato físico grande con selector A/B**. El deck seleccionado recibe PLAY/PAUSE, CUE y scratch; el crossfader controla la mezcla A/B del host. La interfaz no crea un AudioContext propio. La comunicación usa mensajes de origen verificado entre el iframe y el host.

| Nombre fácil | Selector / ID actual en `dj-mix.html` | Estado |
|---|---|---|
| DJ DECK SELECTOR | `#selectA`, `#selectB` | Selector A/B conectado al motor host |
| DJ BROWSE / LOAD | `.menu-item[data-menu="BROWSE"]` | Abre el selector en la vista hardware y transfiere el archivo seleccionado al deck activo del host |
| DJ PLAY | `#play` | PLAY del deck seleccionado, motor host |
| DJ PAUSE | `#pause` | PAUSE del deck seleccionado, motor host |
| DJ PLATTER / SCRATCH | `#platter` | Scratch mediante ajuste temporal del audio del deck seleccionado; scratch de vinilo avanzado pendiente |
| DJ MENU | `#menu`, `.menu-item[data-menu]` | Selección visual BROWSE/CUE/SYNC/LOOP/FX/EQ/SETUP |
| DJ KNOB GAIN | `.knob[data-knob="GAIN"]` | Gain por deck real (0–2×), independiente para A/B |
| DJ KNOB FILTER | `.knob[data-knob="FILTER"]` | BiquadFilter real por deck; low-pass a la izquierda, high-pass a la derecha y neutro al centro |
| DJ KNOB FX | `.knob[data-knob="FX"]` | Delay wet por deck con feedback limitado y retardo de 280 ms |
| DJ CROSS FADER | `#crossfader` | Controla `#djFader` del host y su mezcla Web Audio |
| DJ STATUS | `#status` | Estado visual |

### 4.2 Búsqueda por controles · DJ MIX HOST dual deck

| Nombre fácil | Selector / ID actual en `index.html` | Archivo lógico |
|---|---|---|
| DJ HOST ROOT | `#djMix` | `index.html` |
| DECK A / B | `#djDecks`, `[data-deck="A"]`, `[data-deck="B"]` | `index.html` |
| PLATTER A / B | `#djPlatterA`, `#djPlatterB` | `index.html` + `dj-mix.js` |
| AUDIO A / B | `#djAudioA`, `#djAudioB` | `index.html` + `dj-mix.js` |
| LOAD A / B | `#djLoadA`, `#djLoadB`; archivos `#djFileA`, `#djFileB` | `index.html` + `dj-mix.js` |
| PLAY A / B | `#djPlayA`, `#djPlayB` | `index.html` + `dj-mix.js` |
| CUE A / B | `#djCueA`, `#djCueB` | `index.html` + `dj-mix.js` |
| CROSS FADER | `#djFader` | `index.html` + `dj-mix.js` |
| AMIGO / P2P | `#djPeer`, `#djCreateInvite`, `#djAcceptInvite`, `#djConnectAnswer`, `#djHangup` | `index.html` + `dj-mix.js` |

Los nombres de búsqueda son etiquetas documentales. El puente hardware-host valida `origin` y `event.source`. GAIN, FILTER y FX ya actúan sobre nodos Web Audio independientes por deck. SYNC, LOOP y EQ de bandas siguen pendientes; FX es un Delay sencillo, no una suite de efectos.

## 5. Reglas de intervención

- Antes de modificar, buscar primero por el nombre fácil y el ID ZX1-VIEW/ENGINE/NAV correspondiente.
- No mezclar DJ MIX con CREATOR SAMPLER ni alterar el motor Creator para resolver una necesidad visual.
- Mantener archivos de vista separados mientras no exista un contrato aprobado de integración.
- Cada control nuevo debe tener identidad interna única, nombre funcional corto y comportamiento documentado.
- Registrar cambios de arquitectura en este inventario, README y MASTER SURVEY.
- Distinguir siempre: implementado en código, validado automáticamente, probado en dispositivo y desplegado.
- No declarar QA iPhone 11 ni despliegue Cloudflare sin evidencia.

## 6. Búsqueda rápida

- `DJ MIX` → `dj-mix.html`
- `SAMPLER` → `creator-zx1.html`
- `AUDIO ENGINE` → `creator-engine.html`
- `HOST HOME` → `index.html`
- `PROJECT STORAGE` → `zp-storage.js`
- `COMMAND CORE` → `zp-core.js`
- `MASTER SURVEY` → `CM-ZX1-SURVEY.md`
- `MASTER INVENTORY` → `ZX1-MASTER-INVENTORY.md`


## 7. Arquitectura del motor de audio · referencia 2026

| Nombre fácil | Archivo | Responsabilidad | Estado |
|---|---|---|---|
| AUDIO ENGINE ARCHITECTURE 2026 | `docs/AUDIO-ENGINE-ARCHITECTURE-2026.md` | Decisión de arquitectura, comparación de referencias, reloj musical, scheduler, DSP, rendimiento y migración por fases | Documento objetivo aprobado; implementación por fases pendiente |

- Baseline confirmado en `creator-engine.html`: AudioContext con latencyHint interactive; scheduler setInterval de 20 ms; lookahead adaptativo aproximado 250–750 ms; programación de samples mediante AudioBufferSourceNode.start(when); playhead visual lee currentTime vía requestAnimationFrame.
- El scheduler ya registra gaps, lateness, recuperación y voces activas. La arquitectura nueva debe conservar y ampliar esas métricas, no reemplazarlas por intuición.
- El DJ Host usa un runtime de audio separado del Creator. No hay todavía un AudioRuntime único compartido entre ambas superficies.
- Nuevo módulo puro zx1-musical-clock.js (PPQ 960) conectado a creator-engine.html para centralizar duración de 1/16; la extensión a grids/meter dinámicos sigue pendiente.
- Prioridad de intervención: extraer reloj musical puro y pruebas deterministas; endurecer scheduler; perfilar voces/DSP; evaluar Worker y AudioWorklet con benchmarks; después definir migración incremental hacia servicio compartido.
- No ejecutar una reescritura total ni alterar la estética CRT. Cada fase debe pasar pruebas de paridad y tener rollback.
