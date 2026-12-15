# ESTADO DE VERSIÓN 11

> **Resumen honesto:** la V11 está **construida y probada en modo demostración**, pero **NO cumple la definición de terminado del plan** (punto 1: «conectados a la base de datos real»), porque la base de datos sigue sin definirse (ADR-001 pendiente). Los conteos viven en `sessionStorage` (clave `inventario.demo.conteos`) y **se pierden al cerrar la pestaña**. Lo más importante de esta versión, y lo que más se probó: **contar NO modifica el inventario**. Un conteo solo registra lo que se contó y lo compara con la existencia digital; no crea movimientos ni toca existencias. Corregir una diferencia es un **ajuste**, que llega en la V12.

## Versión completada
- Versión 11: Conciliación (conteo físico contra existencia digital), noviembre de 2026. Estado: **parcial (demo)**.
- Se construyó sobre la V10 tal como la dejó el equipo (`docs/ESTADO_V10.md`): 627 pruebas pasando al empezar.

## Stack vigente
- **Base de datos / alojamiento:** NO definidos. Adaptador de demostración (`sessionStorage`) con banner «MODO DEMOSTRACIÓN».
- **Bibliotecas:** sin cambios (React 18.3, react-router-dom 6, Vite 5, decimal.js 10, Vitest 2 + Testing Library + jsdom). No se agregó ninguna.
- **Comandos:** `npm install` · `npm run dev` · `npm test` · `npm run build`.

## Requerimientos
| Requerimiento | Estado |
| --- | --- |
| RF-037 Contrastar las existencias digitales con las físicas | Implementado y probado en demo (`/conteos`: registrar lo contado, comparar y consultar el historial) |
| RNF-078 Consistencia entre existencias digitales y físicas | Parcial: la comparación muestra las diferencias (faltante, sobrante o coincide) y se conserva en el historial; **corregirlas** (los ajustes) llega en la V12 |
- **Bloqueado:** la verificación contra base real (todas las pruebas de aceptación «conectado a la base real»).

## Archivos
**Nuevos**
- `src/nucleo/datos/conteos.js` (reglas puras) y `src/nucleo/datos/pruebasContratoConteos.js` (pruebas de contrato reutilizables)
- `src/modulos/conteos/`: `ModuloConteos.jsx`, `PaginaConteos.jsx`, `PaginaNuevoConteo.jsx`, `PaginaConteo.jsx`, `PaginaComparacionConteo.jsx`, `textos.js`
- `src/pruebas/conteos.test.js` y `src/pruebas/conteos.test.jsx`
- `docs/ESTADO_V11.md`

**Modificados**
- `src/nucleo/datos/errores.js` (código nuevo `CONTEO_FINALIZADO`), `contrato.js` y `adaptadorDemo.js` (sección `conteos`)
- `src/nucleo/modulos.js` («Conteos y ajustes» pasa a `disponible`), `src/App.jsx` (ruta `conteos/*`), `src/estilos.css`
- `src/pruebas/adaptadorDemo.test.js`
- `docs/CONTRATO_DATOS.md`, `MODELO_DE_DATOS_PLANIFICADO.md`, `GUIA_CONEXION_BASE_DE_DATOS.md`, `README.md`; `package.json` (versión 0.11.0)

## Modelo de datos
Almacenado aparte, en `inventario.demo.conteos` = `{ conteos, lineas }`: **no forma parte de las existencias ni de los movimientos** (`inventario.demo.inventario` nunca se escribe al contar).
- **conteo:** `id`, `estado` (`en_curso` | `finalizado`), `iniciadoEn`, `finalizadoEn` (nulo mientras está en curso), `usuarioId` (quien lo inició), `finalizadoPor`, `nota` (hasta 500 caracteres), `claveIdempotencia`.
- **línea de conteo** (una por producto y conteo): `id`, `conteoId`, `productoId`, `cantidadFisica` (texto decimal, **puede ser 0**), `unidadId`, `presentacionId`, `factorAplicado`, `conversionId`, `redondeado`, `cantidadFisicaBase`, `unidadBaseId`, `existenciaDigitalBase` (**copia de la existencia al momento de contar**), `diferencia` (contado − digital), `estado` (`coincide` | `faltante` | `sobrante`), `contadoPor`, `creadoEn`, `actualizadoEn`.
- Detalle y recomendaciones para la base real: `docs/MODELO_DE_DATOS_PLANIFICADO.md` (sección «Versión 11») y la tarea **BD-15** de la guía de conexión.

## Funciones y componentes clave
- `datos.conteos` (contrato 2.13 de `docs/CONTRATO_DATOS.md`), todas exigen sesión:
  - `iniciarConteo({ nota, claveIdempotencia })` → `{ conteo, repetido }` (idempotente).
  - `listarConteos({ estado, desde, hasta, productoId, pagina, tamanoPagina })` → historial paginado, el más reciente primero.
  - `obtenerConteo(id)` → el conteo con sus líneas, su resumen y, en cada línea, la existencia digital al contar, la diferencia, el estado y la existencia actual (`cambioPosterior`).
  - `registrarCantidadFisica({ conteoId, productoId, cantidad, unidadId | presentacionId })` → guarda o **reemplaza** lo contado de un producto.
  - `quitarCantidadFisica({ conteoId, productoId })` y `finalizarConteo(conteoId)`.
- Reglas puras en `src/nucleo/datos/conteos.js`: `validarInicioDeConteo`, `validarCantidadFisica`, `calcularDiferencia`, `resumenDeLineas`, `normalizarConsultaConteos`, `conteoCumpleFiltros`. Un adaptador real puede reutilizarlas o replicarlas.
- La conversión a la unidad base usa la **misma función central** de las compras y salidas (`convertirCantidad`): nunca se asume una equivalencia.
- Pantallas: `/conteos` (historial con filtros), `/conteos/nuevo`, `/conteos/:id` (registrar lo contado, guardar el avance, corregir, quitar y finalizar) y `/conteos/:id/comparacion`.

## Reglas aplicadas
- **Contar NO modifica el inventario:** ninguna operación de `conteos` crea movimientos ni cambia existencias (probado con `verificarConsistencia`, con el total de movimientos y con las existencias antes y después de registrar, quitar, finalizar y consultar).
- **Comparación:** `diferencia = contado − digital`, con decimales exactos. **Faltante:** se contó menos de lo que dice el sistema. **Sobrante:** se contó más. **Coincide:** igual.
- **La existencia digital se guarda al contar** y no cambia después. Si hubo movimientos desde entonces, la comparación lo avisa («Cambió desde el conteo: ahora X») sin alterar la diferencia. Si se vuelve a contar el producto, se guarda la existencia de ese momento.
- **Un conteo finalizado no se modifica:** registrar, quitar o finalizar de nuevo lanzan `CONTEO_FINALIZADO` y no cambian nada. No se puede finalizar un conteo sin productos contados.
- **Se puede contar solo una parte** de los productos (conteo parcial). **Volver a contar un producto reemplaza** lo anterior (una sola línea por producto y conteo).
- **Se puede contar cero** («no queda nada»), pero no una cantidad negativa. Contar cero tampoco se salta la regla de equivalencias.
- **Unidad o presentación:** lo contado se registra en la unidad base del producto o en una de sus presentaciones, y se convierte con la función central; si no hay equivalencia configurada, se rechaza (`CONVERSION_NO_CONFIGURADA` o `UNIDAD_INCOMPATIBLE`).
- **Idempotencia:** reenviar el mismo inicio de conteo no duplica el conteo; la misma clave con otra nota se rechaza (`OPERACION_DUPLICADA`). En la pantalla, tocar «Empezar conteo» dos veces abre un solo conteo.
- **Validación en la capa de datos**, con mensajes por campo juntos (`VALIDACION`); la pantalla solo los muestra junto al campo.
- **El conteo no se influye:** la pantalla de registro **no muestra** lo que dice el sistema; la comparación se ve aparte.
- **Historial:** el más reciente primero; filtra por estado, por producto (los conteos que lo incluyen) y por fechas inclusivas contadas por el día en que se inició, en hora de Costa Rica. La diferencia de un conteo finalizado se puede consultar después, aunque el inventario cambie.
- Nada se borra: no existe editar ni eliminar un conteo.

## Pruebas
`npm test` → **701 pruebas, todas pasan** (34 archivos; la V10 tenía 627) y `vite build` compila.
- `adaptadorDemo.test.js` (313): contrato de V1 a V10 y **32 pruebas nuevas de conteos** (iniciar e idempotencia, validaciones, faltante, sobrante y coincide, decimales exactos, presentación y otra unidad, contar cero, reemplazo, conteo parcial, quitar, **no modifica el inventario**, existencia digital al contar y cambio posterior, dos conteos independientes, finalizar, finalizado inmodificable, historial con filtros, fechas en hora de Costa Rica con reloj simulado y paginación).
- `conteos.test.js` (11): reglas puras. `conteos.test.jsx` (31): pantallas (acceso, empezar, registrar, corregir, quitar, finalizar con confirmación, conteo finalizado, comparación, historial y errores).
- Resto sin cambios (V1 a V10).
- **Se comprobó que las pruebas detectan errores** rompiendo a propósito el código en 8 puntos y confirmando que fallan: calcular la diferencia al revés, mostrar la existencia actual en vez de la de cuando se contó, permitir modificar un conteo finalizado, hacer que contar cambie la existencia, no permitir contar cero, duplicar la línea al volver a contar, permitir finalizar un conteo vacío y confundir faltantes con sobrantes.
- **No probado:** nada contra una base real; no se revisó la interfaz en un navegador real ni en tablet.

## Permisos requeridos (para la V18)
`conteos.ver` y `conteos.registrar` (más los que defina la matriz de roles). **No se aplican todavía**: todo usuario autenticado tiene acceso completo (temporal). Quién puede realizar conteos queda para la V18.

## Decisiones provisionales (PROVISIONAL)
- **Conteo «a ciegas»:** la pantalla de registro no muestra la existencia digital, para no influir al contar. La comparación (provisional si el conteo sigue en curso) sí se puede ver aparte.
- **Contar en la unidad base o en una presentación:** la pantalla ofrece esas dos opciones. La capa de datos acepta cualquier unidad con equivalencia configurada.
- **Productos:** la pantalla ofrece los productos activos y con unidad base; la capa de datos también deja contar un producto inactivo con existencia.
- **Varios conteos en curso a la vez** están permitidos. **No se pueden cancelar ni borrar:** un conteo que no se termina queda en el historial como «En curso».
- **Límite de la cantidad contada:** 1.000.000.000. **Nota:** hasta 500 caracteres.
- «Una diferencia queda disponible para consultarse en conteos posteriores» se resuelve con el historial: desde cada producto de una comparación se llega a sus conteos, y cada conteo finalizado conserva sus diferencias.
- Código de error nuevo: `CONTEO_FINALIZADO`.

## Pendientes para el hogar
- Quién hace los conteos, con qué frecuencia y si el conteo debe ser siempre «a ciegas».
- Si se necesita un conteo total obligatorio (todos los productos) o basta con el parcial.
- Si hay una tolerancia (una diferencia pequeña que no importe) y qué hacer con las diferencias, que se corregirán con ajustes en la V12.

## Deuda técnica
1. **Base de datos real (bloqueante):** ADR-001, provisionar, conectar y escribir `conteos` en el adaptador real (tarea **BD-15** de `docs/GUIA_CONEXION_BASE_DE_DATOS.md`): tablas, restricciones y que contar nunca escriba movimientos.
2. Permisos no aplicados (V18).
3. No se puede cancelar un conteo abierto; si se abren muchos, se acumulan en el historial.
4. La comparación no se imprime ni se exporta (no estaba en el plan).
5. La interfaz no se revisó en un navegador real ni en tablet; solo pruebas automáticas.
6. `package-lock.json` sigue en una versión vieja; npm lo ajusta solo al volver a instalar.

## Siguiente versión
**V12: Ajustes de inventario y anulación trazable.** Advertencias:
- **Un ajuste debe pasar por `registrarMovimiento`** (tipo `ajuste`, con `sentido`, subtipo `ajuste_conteo`) y nunca tocar existencias directamente; contar sigue sin modificar el inventario.
- Las líneas de un conteo **finalizado son inmutables**: el vínculo «esta línea ya se ajustó» (una sola vez por línea) debe vivir en la tabla de ajustes (`conteo_linea_id` único, usando el `id` de la `LineaDeConteo`), no en la línea.
- La existencia digital de la línea es la de **cuando se contó**; al ajustar hay que calcular contra la existencia **actual** y mostrar el cambio real antes de confirmar (la línea ya trae `existenciaActual` y `cambioPosterior`). Rechazar si el resultado sería negativo.
- Los ajustes cambian el resumen del mes y el inventario al cierre de los reportes de la V9 (por su día de registro, hora de Costa Rica); los reportes de costos no los incluyen (no tienen costo).
- Antes de empezar, conectar la base real sigue siendo necesario para probar la atomicidad y la concurrencia de verdad.
