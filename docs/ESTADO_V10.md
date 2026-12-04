# ESTADO DE VERSIÓN 10

> **Resumen honesto:** la V10 está **construida y probada en modo demostración**, pero **NO cumple la definición de terminado del plan** (punto 1: «conectados a la base de datos real»), porque la base de datos sigue sin definirse (ADR-001 pendiente). Los reportes leen los datos del adaptador demo (`sessionStorage`), que **se pierden al cerrar la pestaña**. **Ninguna cifra económica de estos reportes es oficial:** el total mensual y el promedio son vistas **preliminares** con aviso, y el promedio de los costos totales mensuales (RF-035) **sigue BLOQUEADO como cifra oficial**.

## Versión completada
- Versión 10: Reportes mensuales II: gastos, consumo y costos totales, noviembre de 2026. Estado: **parcial (demo)**.
- Se construyó sobre la V9 tal como la dejó el equipo (`docs/ESTADO_V9.md`).

## Stack vigente
- **Base de datos / alojamiento:** NO definidos. Adaptador de demostración (`sessionStorage`) con banner «MODO DEMOSTRACIÓN».
- **Bibliotecas:** sin cambios (React 18.3, react-router-dom 6, Vite 5, decimal.js 10, Vitest 2 + Testing Library + jsdom). No se agregó ninguna.
- **Comandos:** `npm install` · `npm run dev` · `npm test` · `npm run build`.

## Requerimientos
| Requerimiento | Estado |
| --- | --- |
| RF-033 Reportes mensuales de gastos | Implementado y probado en demo (`/reportes/gastos`) |
| RF-034 Reportes mensuales de consumo | Implementado y probado en demo (`/reportes/consumo`) |
| RF-036 Incluir compras y gastos/consumo en reportes de costos | Implementado y probado en demo (`/reportes/costos`): tres componentes separados con el detalle de su origen |
| RNF-86 Información clara de cantidades y costos | Cumplido en lo construido: cantidades con su unidad y lo ingresado, importes exactos, faltantes como «Sin costo registrado» y meses sin registros explícitos |
| RF-035 Promedio de los costos totales mensuales | **BLOQUEADO como cifra oficial** (fórmula sin aprobar). Solo existe una **vista preliminar** en pantalla, rotulada «Preliminar, fórmula pendiente de aprobación», que no se imprime |
- **Bloqueado además:** la verificación contra base real (todas las pruebas de aceptación «conectado a la base real»).

## Archivos
**Nuevos**
- `src/modulos/reportes/PaginaReporteGastos.jsx`, `PaginaReporteConsumo.jsx`, `PaginaReporteCostos.jsx` — `/reportes/gastos`, `/reportes/consumo` y `/reportes/costos`
- `src/modulos/reportes/ReglasDelReporte.jsx` — panel de reglas visible en cada reporte
- `src/nucleo/datos/pruebasContratoReportesCostos.js` — pruebas de contrato reutilizables
- `src/pruebas/reportesGastos.test.jsx`, `reportesConsumo.test.jsx`, `reportesCostos.test.jsx`, `reportesCostosReglas.test.js`, `ayudasReportesCostos.jsx` (ayudas compartidas, no es un archivo de pruebas)
- `docs/ESTADO_V10.md`

**Modificados**
- `src/nucleo/datos/reportes.js` (reglas puras: `gastosDelMes`, `consumoDelMes`, `costosDelMes`, `validarAnio`, `mesesDelReporteAnual`), `contrato.js` (cuatro operaciones nuevas en `reportes`), `adaptadorDemo.js` (implementación demo), `pruebasContratoReportes.js` (la prueba de «solo lectura» lista ahora las operaciones de la V9 y de la V10)
- `src/nucleo/costos/index.js` — se agrega `calcularPromedioMensualPreliminar` y `ROTULO_PRELIMINAR` (el costo promedio por producto sigue bloqueado)
- `src/modulos/reportes/NavegacionReportes.jsx` (enlaces Gastos, Consumo y Costos), `ModuloReportes.jsx` (rutas), `src/estilos.css`
- `src/pruebas/adaptadorDemo.test.js`, `costos.test.js` (la prueba que lista lo que exporta el módulo de costos se actualizó y se agregaron las del promedio preliminar), `impresion.test.js`
- `docs/CONTRATO_DATOS.md` (sección 2.12), `docs/MODELO_DE_DATOS_PLANIFICADO.md`, `docs/GUIA_CONEXION_BASE_DE_DATOS.md` (tarea BD-14), `package.json` (versión 0.10.0)

## Modelo de datos
**Sin tablas ni campos nuevos.** Los reportes solo consultan `gastos`, `consumos`, `movimientos`, `compras`, `compra_lineas`, `productos`, `unidades` y `presentaciones`. **No se almacena ningún total, promedio ni costo mensual:** son vistas calculadas al presentar. Recomendaciones para la base real (en `docs/MODELO_DE_DATOS_PLANIFICADO.md`): gastos por `fecha_gasto`, consumos por el día de `fecha_registro` en `America/Costa_Rica`, compras por `fecha_compra`, importes con `numeric` exacto y rol de solo lectura.

## Funciones y componentes clave
- **`datos.reportes.gastosMensuales({mes})`**, **`consumoMensual({mes})`**, **`costosMensuales({mes})`** y **`costosDelAnio({anio})`** (contrato en `docs/CONTRATO_DATOS.md`, 2.12). Todas de solo lectura, sin exportar ni modificar nada. Reglas puras en `src/nucleo/datos/reportes.js`.
- **`costosMensuales`** devuelve `componentes: {compras, gastos, consumo}` separados y `totalPreliminar` (nunca `total`: se llama así a propósito para que ninguna pantalla lo trate como oficial) y `sinRegistros`.
- **`calcularPromedioMensualPreliminar(meses)`** (`src/nucleo/costos`): promedio simple de los totales de los meses **con registros**, con decimales exactos y redondeo half-up a 2 decimales. Devuelve `{disponible, promedio, mesesIncluidos, mesesSinRegistros, rotulo}`. **No es oficial.**
- Pantallas, todas con selector de mes (`?mes=AAAA-MM`), botón Imprimir, encabezado de impresión y panel «Reglas de este reporte»:
  - **Gastos:** los gastos del mes por concepto, con cada registro, el subtotal y el total general. El gasto relacionado con una compra se marca con «Relacionado con compra» y enlaza a su compra. El total abre `/gastos` con el mismo período.
  - **Consumo:** los productos consumidos con cantidad ingresada (por ejemplo 2 × Caja) y descontada en la unidad base. El costo va en una columna aparte, «Costo registrado manualmente»; un consumo sin costo dice «Sin costo registrado». Cada subtotal de cantidad y el total abren `/consumos` con el período, y cada consumo abre su detalle.
  - **Costos:** tabla con **Compras, Gastos y Costos de consumo** separados, cada uno con su detalle de origen (reporte propio y listado del período). La fila «Total mensual (preliminar)» lleva el rótulo **Preliminar** y el aviso visible **«Componentes por confirmar»**. Debajo, los meses del año (con los meses sin registros marcados) y el **promedio preliminar**.

## Reglas aplicadas
- **No se presenta como definitivo ningún promedio ni total cuya regla siga pendiente:** el total mensual y el promedio llevan el rótulo «Preliminar» y avisos; el promedio dice «Preliminar, fórmula pendiente de aprobación».
- **El total preliminar y el promedio NO aparecen en la impresión:** llevan la clase `no-imprimir` (la hoja de estilos de impresión la oculta). La impresión oficial incluye los tres componentes con su detalle, las reglas y una nota: «Los componentes del costo total mensual están por confirmar. Este reporte no incluye totales ni promedios oficiales».
- **Los componentes del costo se muestran separados:** compras, gastos y costos de consumo no son intercambiables. Cada componente es igual a la suma de sus registros y coincide con su propio reporte.
- **Control de doble conteo:** un gasto relacionado con una compra se señala en todos los reportes y se cuenta **una sola vez** (en Gastos); no cambia el componente Compras ni el total de la compra. El aviso también advierte que **compras y costos de consumo pueden contar dos veces el mismo dinero**.
- **Los meses sin registros se muestran explícitamente:** cada reporte individual muestra un mensaje claro de que no hay registros en ese período («No hay gastos / consumos / registros en {mes}»), también al elegir ese mes desde el selector; el reporte de costos marca los meses vacíos del año como «Sin registros» y no deja imprimir un mes vacío. Su tratamiento en el promedio queda pendiente.
- **Cada importe se rastrea hasta su origen:** los registros de gastos y de consumo se ven dentro del reporte, con enlace a su compra o a su detalle, y los totales abren los listados del mismo período.
- **Los consumos sin costo son faltantes:** nunca se muestran como cero, no suman y no se estiman.
- Importes exactos (decimales, sin errores de coma flotante). Las fechas se cuentan en hora de Costa Rica: compras por la fecha de la compra, gastos por la fecha del gasto y consumos por el día de registro (23:30 del 31 es del mes; 00:30 del 1 es del siguiente).
- No se exporta a PDF ni a Excel. No se afirma ninguna cifra económica como oficial.

## Pruebas
`npm test` → **627 pruebas, todas pasan** (32 archivos) y `vite build` compila; se corrieron juntos al final.
- `adaptadorDemo.test.js` (281): contrato de V1 a V9 y **24 pruebas nuevas** de gastos, consumo, costos mensuales y costos del año.
- `reportesCostosReglas.test.js` (18): reglas puras, límites del mes, decimales exactos y rendimiento con 10.000 registros.
- `reportesCostos.test.jsx` (17), `reportesGastos.test.jsx` (9) y `reportesConsumo.test.jsx` (8): pantallas.
- `costos.test.js` (12, +7 del promedio preliminar) e `impresion.test.js` (7, +2 de impresión).
- Resto (V1 a V9, sin cambios): `salidas.test.jsx` (16), `movimientos.test.jsx` (23), `reportesInventario.test.jsx` (24), `comprasFormulario.test.jsx` (15), `consolidado.test.jsx` (16), `productos.test.jsx` (13), `gastos.test.jsx` (12), `inventario.test.jsx` (14), `consumosCosto.test.jsx` (12), `costos.test.jsx` (11), `reportesCompras.test.jsx` (15), `comprasLista.test.jsx` (12), `conversiones.test.jsx` (11), `presentaciones.test.jsx` (10), `movimientos.test.js` (13), `unidades.test.jsx` (9), `reportes.test.js` (8), `movimientosRendimiento.test.js` (3), `productosIncompletos.test.jsx` (3), `selectorDePeriodo.test.jsx` (7), `aplicacion.test.jsx` (7), `reportesRendimiento.test.js` (1), `utilidades.test.js` (12), `periodo.test.js` (5), `periodos.test.js` (3).
- **Casos de aceptación del plan cubiertos:** cada componente mensual es igual a la suma de sus registros (contrato y pantalla, comparado contra los otros reportes y los listados); un gasto relacionado con una compra aparece marcado y no se duplica; el rótulo «Preliminar» aparece en pantalla y la cifra (total preliminar y promedio) no está dentro de nada que se imprima; un mes sin datos muestra un mensaje claro en los tres reportes, incluso al elegirlo desde el selector.
- **No se hicieron pruebas de mutación**, como se pidió.
- **No probado:** nada contra una base real; no se revisó la interfaz en un navegador real ni se probó la impresión con una impresora (la impresión se verifica por las reglas de la hoja de estilos). Los avisos de `act(...)` que quedan en la salida vienen de una prueba de la V3 (`presentaciones.test.jsx`), no de las nuevas.

## Permisos requeridos (para la V18)
`reportes.gastos`, `reportes.consumo`, `reportes.costos` (además de los de la V9). **No se aplican todavía**: todo usuario autenticado tiene acceso completo (temporal).

## Decisiones provisionales (PROVISIONAL)
- **Gastos relacionados con una compra** entran al componente Gastos (marcados como relacionados), porque son un importe aparte que no está dentro del total de la compra.
- **Compras y costos de consumo** se suman en el total preliminar, con el aviso de que pueden contar dos veces el mismo dinero (lo comprado y lo consumido). El hogar debe decidir qué categorías forman el total.
- **Promedio preliminar (suposición provisional):** promedio simple de los totales de los meses **con registros** del año elegido, hasta el mes actual; los meses sin registros se excluyen y se cuentan aparte. El período y el tratamiento de los meses vacíos están pendientes.
- **Impresión:** el total preliminar, su aviso y todo el cuadro de meses del año con el promedio solo se ven en pantalla; la impresión lleva una nota de componentes por confirmar (se oculta más de lo que pedía el plan, para que ninguna cifra incierta salga en papel).
- **Meses del año:** los doce si el año ya terminó, solo hasta el mes actual si está en curso y ninguno si todavía no empezó (no se inventan meses futuros «vacíos»).
- **`periodoCerrado`** sigue devolviendo siempre falso: el «cierre» no se definió y no se conectó.
- Los gastos se agrupan por concepto sin distinguir mayúsculas ni tildes (el nombre mostrado es el del primer gasto). Un mes con solo consumos sin costo **no** es un mes sin registros, aunque su total sea cero.
- El subtotal de un concepto no es un enlace: sus registros están a la vista dentro del reporte, y el total abre `/gastos` del período (`/gastos` no filtra por concepto).
- La capa de datos nombra el total `totalPreliminar` (nunca `total`) para que ninguna pantalla lo trate como oficial.

## Pendientes para el hogar
- **Qué categorías forman el total mensual** (compras, gastos y costos de consumo) y **cómo se valora el consumo**, para evitar contar dos veces el mismo dinero.
- **Qué período usa el promedio** (año calendario, últimos doce meses u otro) y **qué se hace con los meses vacíos**.
- **Fórmula del promedio:** RF-035 permanece **BLOQUEADO** como cifra oficial (y el costo promedio por producto, RF-027, RF-028 y RF-029, también).
- Si un costo puede ser **cero** (productos donados), **cómo corregir un gasto mal registrado**, cuándo y cómo se **cierra un período** y **qué hacer con un producto desactivado que todavía tiene existencia** (pendientes de versiones anteriores).

## Deuda técnica
1. **Base de datos real (bloqueante):** ADR-001, provisionar, conectar y escribir las consultas de los reportes (tarea **BD-14** de `docs/GUIA_CONEXION_BASE_DE_DATOS.md`; sin tablas nuevas). Siguen pendientes BD-1 a BD-13.
2. El «cierre» de período no existe: `periodoCerrado` es el punto de conexión pendiente.
3. Permisos no aplicados (V18).
4. El README no se actualizó con la V10 (no se recibió el archivo).
5. La interfaz y la impresión no se revisaron en un navegador ni en una impresora real; solo pruebas automáticas.
6. Avisos de `act(...)` ocasionales en la prueba de presentaciones de la V3.

## Siguiente versión
**V11: Conteos físicos** (según el plan). Advertencias: los ajustes por conteo deben pasar por `registrarMovimiento` (tipo `ajuste`, con `sentido`, subtipo `ajuste_conteo`) y nunca tocar existencias directamente; los reportes de la V9 y la V10 reflejan los ajustes como movimientos confirmados, así que un ajuste cambiará el resumen y el inventario al cierre del mes en que se registre (por su día de registro, hora de Costa Rica). Los reportes de costos no incluyen los ajustes (no tienen costo). Conectar la base real sigue siendo necesario para probar la atomicidad de verdad.
