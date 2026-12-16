# Etapa 1 — Auditoría inicial ZP → ZX1 (2026-11-19)

## Fuentes inspeccionadas
- ZX1 `creator-zx1.html` — blob `41cc1985032ac87afe50408122bc6d9d5ddf1101`
- ZX1 `creator-engine.html` — blob `d14cd62fc2745b00e807d605940334e2dafd70f3`
- ZP `creator.html` — blob `56f09918c48ee5e2d730340b4af1cc3384145794`
- ZP `creator-engine.html` — blob `d980ed7dbc85d6f84ce1a00dbeea6d5ba9118f5d`
- ZP `zp-ui-system.css` — blob `48dc90d43b3f61f7216519c71ca2fecb8f98aabe`

## Hallazgos confirmados
1. Ambos frontends tienen la misma estructura base de rejilla: 16 columnas de pasos × 9 filas de PAD, con numeración superior y celdas `.c`.
2. Las reglas CSS base inspeccionadas para `.scr.pr`, `.gr`, `.c`, `.c.on` y `.c.hd2` son sustancialmente iguales entre ZP y ZX1. Por tanto, copiar solo esas reglas no resolverá por sí solo la diferencia visual reportada.
3. ZP activa el modo mediante `.scr.classList.toggle('pr')` y sincroniza la clase `lit` del botón PATTERN EDIT.
4. ZX1 convierte PATTERN EDIT en un botón HTML nativo para mejorar la activación táctil en Safari/iOS y mantiene un estado accesible `aria-pressed`. Debe preservarse esta mejora.
5. ZX1 ya tiene gestos de arrastre por celdas y envía comandos nativos de selección PAD y toggle de paso; tiene además Piano Roll con notas MIDI. Esas rutas deben conservarse y auditarse antes de cambiar handlers.
6. ZX1 contiene menús de patrones y transport, utilidades y puente hacia el motor ZX1. No reemplazar este puente ni los comandos por el motor ZP.
7. ZP separa su motor mediante un iframe oculto y su propia mensajería. Ese runtime NO se portará a ZX1.
8. Los archivos de engine de ZP y ZX1 tienen contenidos y tamaños distintos; se consideran referencias para comprender intención, nunca fuentes de reemplazo.

## Riesgos / verificaciones aún necesarias
- Identificar las reglas CSS posteriores que sobrescriben la rejilla en ZX1 y el layout responsive que produce la apariencia real.
- Verificar en runtime el tamaño calculado de ambos modos LCD antes/después; no alterar sus dimensiones.
- Comprobar si la diferencia pixelada viene de cascada CSS, contenedor/viewport, tipografía cargada, estados de clase o sincronización de render.
- Auditar el evento PATTERN EDIT completo y los mensajes de estado del motor ZX1.
- Confirmar scroll/zoom horizontal y comportamiento de pointer capture en iOS.
- No se ejecutaron pruebas de navegador ni de audio en esta auditoría estática.

## Plan inmediato
1. Comparar reglas CSS finales (incluidas media queries y overrides al final del documento).
2. Trazar el flujo PATTERN EDIT → apertura/cierre → render de pasos → estado del motor.
3. Proponer un cambio visual acotado a la GUI, sin tocar el engine.
4. Probar y revisar cada etapa antes de continuar.

## Estado
Auditoría estática inicial completada. Sin modificaciones en archivos de aplicación. Rama de trabajo: `feature/zp-step-sequencer-zx1`.


## Etapa visual — implementación inicial (2026-11-19)
- Añadida una capa CSS aislada `zx1-step-sequencer-pixel-lcd` al final de `creator-zx1.html`.
- Recupera lenguaje LCD pixelado: tipografía VT323, scanlines horizontales/verticales, celdas cuadradas, pasos activos iluminados, playhead/selección con borde luminoso y feedback de arrastre.
- El cambio se limita al modo `.step-sequencer-mode`; Piano Roll y SAMPLE EDIT no reciben estos estilos.
- Se detectó y corrigió un error de la primera iteración: el skin forzaba 400×190 px también en escritorio, aunque la geometría base existente es 220 px de alto y el modo móvil tiene reglas propias de 190 px. El skin corregido ya no impone ancho, alto ni max-height; deja las dimensiones a las reglas LCD originales de ZX1.
- No se añaden reglas que reubiquen LX/RX. Los encoders físicos permanecen en sus anclajes actuales.
- No se modificó `creator-engine.html`; su blob SHA coincide con el de la rama de respaldo: `d14cd62fc2745b00e807d605940334e2dafd70f3`.

## Verificación estática de la etapa visual
- CSS nuevo presente en la rama de trabajo.
- Estado JS `step-sequencer-mode` y toggle PATTERN EDIT presentes.
- Handlers pointerdown/pointermove del step grid preservados.
- La capa visual final no fuerza dimensiones del LCD; se conservan las reglas de geometría preexistentes de escritorio y móvil.
- Sin selectores nuevos de posición para LX/RX.
- Motor ZX1 idéntico al snapshot de respaldo.

## Pendiente de prueba de aceptación en navegador/dispositivo
No se ha ejecutado aún el sitio en un navegador real ni se ha verificado audio. Antes de avanzar a MIDI se debe probar:
1. PATTERN EDIT abre y cierra alternadamente.
2. El panel rectangular aparece con dimensiones y ubicación acordadas.
3. LX/RX permanecen físicamente donde estaban.
4. El estilo pixelado se aprecia en iPhone y escritorio.
5. Tocar y arrastrar celdas activa pasos sin duplicar toggles ni saltar de PAD.
6. Reproducción mueve el indicador de paso y no altera samples ni patrones ajenos.
7. SAMPLE EDIT y Piano Roll siguen abriendo correctamente.


## Corrección de auditoría — geometría y zoom (2026-11-19)
- Revisión del CSS real detectó que el primer skin añadía `width:min(400px,96vw)`, `height:190px` y `max-height:190px` en todos los tamaños. Esto contradecía el CSS base: Pattern Edit tiene 220 px de alto en escritorio y 190 px en el breakpoint móvil; el ancho móvil también lo define el CSS existente.
- Se retiraron las dimensiones forzadas del skin. La capa visual solo modifica la presentación interna y deja la geometría al CSS existente.
- Se detectó además un override `width/min-width:100%!important` sobre la rejilla que impedía que el zoom horizontal inline de `applyZoom()` tomara control. Se retiró el override para que el zoom original funcione.
- Se conserva el motor y los listeners de interacción. El cambio aún requiere prueba real de toque, zoom y reproducción en Safari/iPhone.


## Etapa visual — corrección de herramientas ocultas (2026-11-19)

### Fallos confirmados en main
- El CSS del modo `.step-sequencer-mode` ocultaba `.piano-tools` completo. Los botones de zoom (+/−) estaban dentro de esa barra, por lo que no podían verse ni utilizarse en Step Sequencer.
- El mismo bloque ocultaba `.transport-line`, aunque la GUI ya recibía el evento `zp-engine-playhead` y actualizaba su ancho. El progreso/playhead existía en lógica, pero quedaba invisible.
- Había dos bloques CSS posteriores que imponían geometrías incompatibles al panel `.scr.pr` (expansión a la zona central y panel fijo 400×190). Se retiraron esas imposiciones y se dejó que las reglas LCD originales de ZX1 gobiernen sus dimensiones en escritorio y móvil.

### Cambio aplicado
- `creator-zx1.html`: mostrar la línea de progreso en Step Sequencer; mostrar únicamente el grupo de zoom dentro de la barra; mantener ocultas las herramientas exclusivas del Piano Roll mientras se está en Step mode.
- Se conserva `applyZoom()` y su control inline de ancho/min-width de la rejilla.
- No se modificaron `creator-engine.html`, audio, scheduler, samples, asignaciones, bancos, PADs, SAMPLE EDIT ni las posiciones/diseño de LX/RX.
- No se alteró la geometría base de la LCD.

### Validación
- Commit funcional: `6a0d188bd88c9d67bdecbc639e76e798cc8f7d12`.
- GitHub Actions / Pages run [44571316507](https://github.com/alexandermaulen/Dirtyfingaz-ZX1/actions/runs/44571316507): SUCCESS en el SHA funcional.
- Validación de contratos, subida de artefacto y despliegue Pages completados.
- QA Safari/iPhone, visibilidad real, interacción táctil y reproducción audible: pendientes; no se declaran probados.

### Próxima etapa
Auditar y completar la matriz solicitada: playhead por columna/celda, selección y edición de todos los pasos, MIDI por PAD, movimiento de notas, selección múltiple, clipboard tipado, undo/redo y controles contextuales LX/RX/SHIFT. Cada capacidad se implementará contra los comandos nativos de ZX1, nunca copiando el motor de ZP.


## Incidencia de transporte — avance visual a saltos (2026-12-12)

### Síntoma reportado
- La barra/playhead del Step Sequencer aparentaba avanzar en saltos de dos posiciones.

### Causa localizada
- En `creator-engine.html`, `scheduleStep()` tenía un bucle de recuperación que, cuando el temporizador llegaba más de 45 ms tarde, adelantaba `stepIndex` sin programar el sonido ni emitir el evento `zp-engine-playhead` de esos pasos.
- En móviles/Safari, una demora breve del event loop podía activar ese descarte y hacer que el indicador saltara posiciones.

### Corrección aplicada
- Se eliminó el avance silencioso de posiciones durante la recuperación.
- Si el scheduler llega tarde, conserva el paso pendiente y reajusta su deadline a 3 ms delante del reloj de audio; el resto mantiene el intervalo de semicorchea calculado desde BPM.
- No se cambian BPM, división musical, loop, patrones, notas MIDI, interfaz ni el protocolo de mensajes.

### Commit
- GitHub `b60296f39e8340bf91c9b71ede7277b3f47cb3b3` — `Fix step sequencer scheduler catch-up skipping`.

### Validación pendiente
- Confirmar CI/Pages tras el commit.
- Reproducir en Safari/iPhone y escritorio a BPM bajo, medio y alto; revisar audio y playhead juntos.
- Confirmar que no aparecen saltos, dobles disparos ni deriva acumulativa. No declarar QA físico hasta ejecutarlo.


### Verificación posterior de integraciones (2026-12-12)

- Cloudflare MCP reconectado y autenticado; `GET /accounts` y lectura de listado de Workers respondieron correctamente.
- Worker identificado: `dirtyfingaz-zx1`; tiene assets activos, sin bindings configurados en la lectura de settings.
- La cuenta no devuelve proyectos en `/pages/projects`; por tanto no se debe confundir el Worker con un proyecto Cloudflare Pages.
- Cloudflare reporta versiones/despliegues del Worker, pero la respuesta de descarga del contenido no expuso el bundle para compararlo con el commit de GitHub. No se declara sincronización del Worker con el commit hasta verificar su artefacto o publicar una versión construida desde el mismo source.
- GitHub Actions para el commit `b60296f39e8340bf91c9b71ede7277b3f47cb3b3`: `ZX1 main CI` completado con éxito; validación de fuente y contratos y registro JSON exitosas.
- Workflow `Deploy ZX1 demo to GitHub Pages` completado con éxito; incluye `Verify Step Grid in a real browser`, subida de artefacto y despliegue exitosos.
- Estado: corrección confirmada en GitHub y validación de navegador CI aprobada. La publicación Cloudflare Worker queda pendiente de sincronización verificable; no afirmar que está actualizado.


### Sincronización Cloudflare Worker completada (2026-12-12)

- Se identificó que `dirtyfingaz-zx1` es un Worker de Static Assets configurado en `wrangler.jsonc` (`assets.directory: .`), no un proyecto Cloudflare Pages. Por eso la consulta de Pages no devolvía el destino correcto.
- Se respetó `.assetsignore` y se cargó el conjunto de 15 archivos estáticos que componen la publicación desde GitHub `main`, incluyendo `creator-engine.html` con la corrección del scheduler.
- La carga de assets y el reemplazo del Worker respondieron `success: true`; se creó la versión Cloudflare **283**: `dcd8e293-7a5c-43dd-a83f-31f9f62e76a2`.
- Despliegue activo al 100%: `01614423-70ee-48ca-82ac-1843877503eb`, origen `api`, commit de origen registrado `45b4af368c82a30df8f3f32feadbc139c49b145c`.
- Se verificó por API que la versión 283 conserva Static Assets, `not_found_handling: 404-page`, `serve_directly: true`, `base_path: /`, compatibility date `2026-11-19` y no agrega bindings.
- Validación de navegador externo del endpoint Worker queda pendiente: el entorno MCP puede leer/escribir la API Cloudflare pero bloquea peticiones directas al dominio `workers.dev`. GitHub Pages CI ya había aprobado el Step Grid en Chromium.
- No declarar QA físico iPhone/Safari hasta probarlo en el dispositivo.


## Etapa 2 — Transporte multipatrón y BPM Glass (2026-12-13)

### Diagnóstico confirmado
- El transporte solo cambiaba de patrón en el límite del loop cuando `songMode` estaba activo. El estado inicial y varias operaciones de selección/creación podían dejar el proyecto en `Pattern Mode`, aunque existiera una secuencia de varios patrones.
- El orden de canción se conserva en `songOrder`; el cambio de patrón se produce al completar el rango configurado de pasos, no cada dos pasos.
- El BPM ya tenía comandos de ajuste unitario y entrada numérica, pero faltaba una superficie unificada y cómoda para móvil.

### Cambios
- Al iniciar reproducción con más de un patrón válido, el transporte activa Song Mode y alinea la posición con el patrón activo dentro de `songOrder`.
- Al seleccionar, crear o duplicar patrones, el índice de canción se sincroniza con el patrón activo; Song Mode queda disponible automáticamente cuando hay más de un patrón.
- En el límite de patrón, el motor filtra referencias eliminadas y avanza una sola posición en el orden de canción; actualiza estado MIDI, rejilla y pantalla.

### Pendiente de verificación
- CI y prueba real de navegador/audio: duración de compás, cambio de patrón al completar 16 pasos, BPM y ausencia de disparos duplicados.
- BPM Glass, vista Utility de pantalla completa, bancos por carpeta y navegador One Shot: implementación y validación siguientes.
- No se afirma prueba física en iPhone/Safari en esta etapa.


## Etapa 3 — BPM Glass y Utility Hub (2026-12-13)

- BPM Glass integrado con lectura numérica grande, entrada BPM editable (40–240), botones ±1, reset a 120 y control vertical con pasos discretos. Se abre desde la rueda BPM y desde Utility.
- Utility mantiene el botón físico existente y su arquitectura de grupos/favoritos/búsqueda; ahora se presenta como vista independiente de pantalla completa con safe areas y scroll propio.
- Se añade grupo de apariencia con selección de tema Verde, Ámbar, Cian y Rojo, reutilizando `applySkin` y la persistencia local existente.
- Pendiente: completar el navegador One Shot y las asignaciones de carpetas por PAD (1–9), con persistencia de archivos; verificar la interfaz y los gestos en Safari/iPhone.


## Etapa 4 — One Shot Browser por PAD (2026-12-13)

- Se incorpora `CHANGE ONE SHOT` al Sample Edit y una vista CRT dedicada para explorar audio.
- Cada carpeta se asigna por clave de proyecto + banco + PAD, de modo que los PAD 1–9 pueden conservar bibliotecas distintas sin mezclar asignaciones.
- El contenido de carpetas y sus archivos se guarda en IndexedDB; al elegir un archivo se reutiliza el canal de carga de samples ya existente del motor, evitando crear otro motor de audio.
- Se filtran extensiones de audio habituales y se conserva el PAD/BANK activo como destino.
- Pendiente: validar compatibilidad de selección de carpetas en Safari/iOS, límites reales de cuota IndexedDB y carga de archivos grandes; en navegadores sin soporte de directorios se debe permitir selección múltiple como alternativa.


## Etapa 5 — Reloj musical fluido estilo FL Studio (2026-12-13)

### Referencia de división
- Compás 4/4 con 16 pasos por patrón; cada paso equivale a una semicorchea (1/16).
- Duración de cada paso: `60 / BPM / 4` segundos. Ejemplo a 120 BPM: 125 ms; a 100 BPM: 150 ms.
- El cambio de patrón ocurre en el límite del compás configurado y conserva el reloj continuo.

### Corrección
- Se eliminó la compresión de pasos atrasados que podía programar varios golpes con marcas temporales prácticamente iguales tras una demora del hilo principal.
- Si el temporizador despierta tarde, el scheduler reancla el próximo paso pendiente una sola vez y mantiene la separación exacta de semicorchea para los pasos siguientes; no avanza el índice durante la recuperación.
- El audio sigue programándose sobre el reloj de Web Audio con ventana anticipada; el temporizador JavaScript solo alimenta el scheduler.

### Verificación pendiente
- Ejecutar CI y smoke test de Step Grid.
- Medir intervalos reales del playhead y audio en 60, 90, 120, 140 y 160 BPM, incluyendo carga de CPU y transiciones de patrón.
- Validar con escucha real en Safari/iOS y Android; no se declara esa prueba hasta ejecutarla.


### Etapa 6 — Sincronización del playhead con el reloj de audio (2026-12-13)

- Se reemplazaron los timeouts independientes por paso por una cola de eventos de playhead ligada a `AudioContext.currentTime` y un único ciclo `requestAnimationFrame`.
- Cuando el hilo visual se retrasa, el render consume los eventos vencidos y muestra el paso más reciente; no intenta reproducir visualmente una ráfaga de pasos atrasados.
- El render de la rejilla recibe el ID del patrón correspondiente al evento programado, evitando que el último paso del patrón anterior pinte la rejilla del patrón siguiente antes de tiempo.
- La publicación de Piano State y el refresco visual del patrón se difieren hasta el evento de playhead del límite musical; el scheduler puede preparar el siguiente patrón con anticipación sin adelantar su presentación al usuario.
- Se centralizó la duración de semicorchea en `stepDurationSeconds()`: `60 / BPM / 4`.
- Se agregó `scripts/test-transport-clock.mjs` para verificar divisiones 1/16 entre 40–240 BPM, duración de 16 pasos, límites de loop y sincronización del playhead.
- El test se incorporó tanto a `ZX1 main CI` como al flujo de publicación GitHub Pages.
- Pendiente: esperar resultados de CI, confirmar el smoke test de navegador y realizar escucha real en iPhone/Safari. No se declara prueba física de audio.



### Etapa 6 — Validación y publicación (2026-12-13)

- Playhead migrado de timeouts por paso a una cola sincronizada con `AudioContext.currentTime` y render `requestAnimationFrame`.
- El evento visual conserva el `patternId` que corresponde al paso programado. La publicación del nuevo patrón se realiza al llegar el playhead al límite musical, no al anticipar el audio.
- CI `ZX1 main CI`: SUCCESS para el commit `f58013833b45c2e638a5ca0d12b59d695a9cab0f`; validación de fuente, prueba de reloj y registry JSON aprobados.
- GitHub Pages: SUCCESS; prueba Step Grid en Chromium aprobada en viewport móvil y despliegue finalizado.
- Se sincronizaron 14 archivos runtime desde GitHub `main` al Worker Static Assets, respetando `.assetsignore`; 3 buckets de archivos nuevos/modificados subidos correctamente.
- Cloudflare Worker versión **293**: `1e8f7e2e-d875-40ed-b5b5-348440a29c8b`; despliegue activo **100%**: `28a46e2f-661b-4ea0-8466-e705599e4c66`, origen API. Configuración Static Assets conservada: `404-page`, `serve_directly: true`, `base_path: /`, compatibility date `2026-11-19`, sin bindings nuevos.
- La publicación Cloudflare corresponde al mismo conjunto de archivos runtime de GitHub `main` validado en este ciclo. Los archivos de bitácora, scripts y configuración Wrangler se excluyen del paquete runtime según `.assetsignore`.
- Pendiente fuera de CI: escucha y comprobación táctil real en iPhone/Safari; no se declara QA físico de dispositivo.



### Etapa 7 — Pruebas de integración del scheduler (2026-12-14)

- Se añadió `scripts/test-transport-scheduler.mjs`, que ejecuta las funciones reales `stepDurationSeconds`, `advanceTransportStep` y `scheduleStep` extraídas del motor, con reloj de AudioContext simulado.
- Se comprueba la secuencia completa de cuatro patrones (A→B→C→D representados por PATTERN_01…04), 16 pasos por patrón, vuelta al primer patrón, intervalos de semicorchea a 120 BPM y disparos de pads.
- Se prueba además el cambio de 120 a 90 BPM durante la ejecución y que los pasos todavía no programados adopten el nuevo intervalo.
- El test se agregó a CI y al flujo de publicación Pages.
- Primer intento de la prueba detectó un error en el doble de prueba (captura de `this`), no en el motor. Se corrigió el stub y se volvió a ejecutar.
- CI final para el commit `2e32e934ef7b869d7193fa20889826e83bcce27c`: **SUCCESS**, incluidos reloj musical, scheduler multi-pattern, validación de fuentes y registry JSON.
- Prueba Chromium Step Grid móvil: **SUCCESS** en el despliegue Pages inmediatamente anterior. La ejecución Pages que incorpora el nuevo test de scheduler está en cola y debe finalizar antes de certificar ese ciclo.
- No se simula ni se declara validación física de audio en iPhone. La prueba automatizada valida la programación de eventos, no la salida audible de hardware.



## Etapa 8 — Encoders LX / RX para marcadores IN / OUT del sample (2026-12-16)

### Corrección implementada
- Se reasignó LX exclusivamente a **SAMPLE IN** y RX exclusivamente a **SAMPLE OUT**. Ya no navegan contextos, desplazan paneles ni controlan parámetros contextuales.
- Ambos encoders transmiten ajustes incrementales al comando nativo `creator.sample.trim.set`; el giro desplaza el marcador correspondiente y al soltar se confirma el valor para persistirlo.
- Se conserva el ajuste fino por teclado con SHIFT y las teclas de dirección.
- El motor rechaza ajustes cuando el PAD activo no contiene un sample, valida el límite entre IN/OUT y guarda el rango asociado al PAD y banco activos.
- La reproducción del PAD ya utiliza el rango guardado para calcular el offset de inicio y la duración de la fuente; se conserva ese comportamiento no destructivo.
- Se añadieron pruebas automatizadas para la asignación LX/RX, ausencia de navegación contextual, límites de marcadores, uso del rango en reproducción y persistencia al confirmar.

### Validación pendiente
- Ejecutar CI y el workflow Pages con la nueva prueba.
- Probar el giro físico/táctil y la escucha del recorte en Safari/iPhone. La validación automatizada no sustituye la prueba de hardware.
- Publicar Cloudflare únicamente después de que la validación de GitHub termine correctamente.


## Etapa 9 — Restauración de interacción LX/RX y touch IN/OUT (2026-12-16)

### Regresión identificada y corregida
- El primer parche añadió un segundo handler de giro sobre LX/RX, mientras el módulo original de encoders seguía activo. Los dos handlers enviaban cambios concurrentes del mismo rango y podían sobrescribirse. Se retiró el handler duplicado y se conservó un único camino de entrada por encoder, usando directamente la referencia RX existente.
- Se recuperaron controles táctiles explícitos **TOUCH · IN** y **TOUCH · OUT** junto a la waveform. Seleccionan el marcador activo y permiten moverlo arrastrando la forma de onda.
- Los controles táctiles permanecen disponibles en los modos de selección y touch libre; solo quedan bloqueados en el modo START/END dedicado a encoders.
- La waveform conserva el gesto táctil directo para mover el marcador más cercano y la selección simultánea de ambos marcadores en modo touch libre.
- La selección visual y el estado accesible `aria-pressed` se sincronizan con el estado confirmado por el motor.

### Validación
- Se ampliaron las pruebas de regresión para exigir un único handler por encoder y la presencia de ambos controles táctiles.
- Pendiente: CI, despliegue Pages/Cloudflare y prueba física en iPhone/Safari.

- Ajuste adicional: cuando el usuario selecciona TOUCH · IN/OUT, el siguiente arrastre de waveform actúa sobre ese marcador; tocar cerca de un marcador sigue permitiendo seleccionarlo directamente.


## Corrección de interacción IN/OUT sobre CRT — 2026-12-16

- Se retiran los botones añadidos `TOUCH · IN` y `TOUCH · OUT`: no forman parte del diseño ZX1 solicitado.
- La edición táctil ocurre directamente sobre la waveform dentro del CRT redondo: tocar cerca de la pestaña/línea IN u OUT selecciona ese marcador y arrastrar el dedo actualiza su posición en tiempo real.
- Se mantiene la selección por proximidad del marcador y el soporte de pointer capture / multitouch existente.
- LX continúa ajustando SAMPLE IN y RX SAMPLE OUT; no son controles de volumen maestro.
- El test automatizado ahora valida el gesto directo sobre el CRT y la ausencia de controles táctiles añadidos.
