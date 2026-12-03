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
| ZX1-ENGINE-01 | CREATOR AUDIO ENGINE | `creator-engine.html` | Motor de audio aislado, transporte, samples, patrones y comunicación con Creator | Existente; referencia central para futura integración DJ |
| ZX1-VIEW-02 | DJ MIX / TURNTABLE VIEW | `dj-mix.html` | Página independiente DJ Mix, plato digital, menú curvo, 3 knobs y fader vertical | Prototipo visual/interactivo; audio DJ real pendiente |
| ZX1-DJ-STYLE-01 | DJ MIX VISUAL STYLE | CSS interno de `dj-mix.html` | CRT completo, scanlines, pixel art, Game Boy/Nokia 90s, relieve 2D/3D y verde neón | Incluido en DJ MIX |
| ZX1-DJ-ORIENT-01 | DJ MIX RESPONSIVE LAYOUT | CSS `@media(orientation:portrait/landscape)` en `dj-mix.html` | Reorganiza el deck para vertical y horizontal | Implementado en código; pendiente QA físico iPhone 11 |
| ZX1-DJ-INTERACT-01 | DJ MIX BASIC INTERACTION | JavaScript interno de `dj-mix.html` | Movimiento visual del plato, pointer scratch visual, selección de menú, knobs UI y fader UI | Interacción visual; no procesa audio real |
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

## 4. DJ MIX · funciones que faltan conectar

No confundir controles visuales con motor DJ terminado. Pendiente para una fase posterior:
1. Integrar carga y selección de pistas.
2. Implementar deck(s) de audio reales y transporte.
3. Conectar scratch al audio del deck, con control de velocidad/posición.
4. Implementar CUE, SYNC, LOOP, FX, EQ y BROWSE funcionales.
5. Conectar las tres perillas a parámetros de audio documentados.
6. Conectar el fader a mezcla real y definir si actúa como crossfader u otro fader.
7. Definir el contrato DJ Mix ↔ `creator-engine.html` antes de editar el motor.
8. Preservar estado al girar el dispositivo y probar vertical/horizontal en Safari iPhone 11.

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
