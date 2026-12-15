# Modelo de datos planificado

Descripción neutral (sin depender de ninguna base). Se ajusta al motor elegido en ADR-001.
Los tipos: `texto`, `entero`, `decimal(p,s)`, `fecha`, `fecha_hora` (UTC), `booleano`, `id` (identificador único estable).
Todas las tablas incluyen `creado_en` y, cuando aplica, `creado_por` y `actualizado_en`.

## Versión 1 — usuarios
- **perfiles_usuario:** id (el mismo del mecanismo de autenticación), correo, nombre, activo (booleano).

## Versión 2 — productos
- **productos:** id, nombre, nombre_normalizado (único; minúsculas, sin tildes, espacios colapsados), activo, unidad_base_id (nulo hasta la V3).

## Versión 3 — unidades, presentaciones, conversiones
**Construida en la V3** (ver `ESTADO_V3.md` para el detalle de campos).
- **unidades:** id, nombre, abreviatura, dimension (`masa`|`volumen`|`conteo`), activo, sugerida, nombre_normalizado (único), abreviatura_normalizada (único).
- **presentaciones:** id, producto_id, nombre, nombre_normalizado (único por producto), unidad_id, cantidad_contenida decimal(14,4) > 0, activo.
- **conversiones:** id, producto_id (nulo = general), unidad_origen_id, unidad_destino_id, factor decimal(18,6) > 0, vigente, sugerida, reemplaza_id, reemplazada_por_id.
  1 origen = factor destino; sirve en los dos sentidos. Una sola vigente por par de unidades y alcance. El factor no se edita: se crea una versión nueva y la anterior queda no vigente.
- **productos.unidad_base_id:** obligatoria al crear, llave foránea a `unidades` (nula solo en productos heredados de la V2 = INCOMPLETOS).
- Datos iniciales: unidades kg, g, l, ml, u (sugeridas) y conversiones generales kg→g = 1000, l→ml = 1000.

## Versión 4 — movimientos y existencias
**Construida en la V4** (ver `ESTADO_V4.md` para el detalle).
- **movimientos:** id, producto_id, tipo (`ingreso`|`salida`|`ajuste`), subtipo (`compra`|`salida_general`|`consumo`|`ajuste_conteo`|`inventario_inicial`|`anulacion`),
  sentido (+1/-1), cantidad_original decimal(14,4), unidad_original_id, **presentacion_original_id** (nulo; si se registró en cajas, bolsas, etc.),
  conversion_id (nulo si no hubo conversión), factor_aplicado (factor total usado, decimal de alta precisión, p. ej. decimal(38,20)), **redondeado** (booleano),
  cantidad_base decimal(14,4) > 0, unidad_base_id, fecha_hora (servidor), usuario_id, clave_idempotencia (única), referencia_tipo, referencia_id, nota. **Inmutable.**
- **existencias:** producto_id (único), cantidad_base decimal(14,4) ≥ 0, actualizado_en. Solo la modifica `registrarMovimiento`.
- Restricciones: `clave_idempotencia` única; `sentido` solo +1 o -1; `cantidad_base > 0` en movimientos y `>= 0` en existencias; sin `UPDATE` ni `DELETE` sobre movimientos.
- **Cambios respecto al modelo original:** se agregaron `presentacion_original_id` y `redondeado` (trazabilidad de lo registrado) y **se quitó `anulado_por_id`**, porque
  contradice la inmutabilidad (habría que modificar el movimiento original). La V12 resuelve las anulaciones con un movimiento nuevo (`subtipo = anulacion`) que referencia al original (`referencia_tipo`, `referencia_id`).

## Versión 5 — compras
**Construida en la V5** (ver `ESTADO_V5.md` para el detalle de campos).
- **compras:** id, fecha_compra (fecha de calendario, no futura), registrada_en (servidor), usuario_id, nota (opcional), total decimal(14,2), clave_idempotencia (única). Inmutable.
- **compra_lineas:** id, compra_id, producto_id, presentacion_id (opcional), cantidad decimal(14,4) > 0 (con presentación, número de presentaciones), unidad_id, costo_unitario decimal(14,2) > 0, costo_total decimal(14,2) > 0, movimiento_id (único).
- Cada línea genera exactamente un movimiento (`ingreso` / `compra`, `referencia_tipo = 'compra'`, `referencia_id` = compra) con clave `<clave de la compra>:<n>`. Compra, líneas, movimientos y existencias se confirman en **una** transacción.

## Versión 6 — salidas y consumos
**Construida en la V6** (ver `ESTADO_V6.md`). Salida y consumo son conceptos distintos: dos tablas, dos servicios. Cada operación genera exactamente un movimiento (tipo `salida`; subtipo `salida_general` o `consumo`).
- **salidas:** id, movimiento_id (único), motivo (texto, obligatorio, hasta 200), nota (nulo), fecha_registro (servidor), **clave_idempotencia (única)**.
- **consumos:** id, movimiento_id (único), nota (nulo), fecha_registro (servidor), **clave_idempotencia (única)**. **Sin motivo.**
- `costo_importe` y `costo_origen` del consumo se agregan en la **V8** (ver más abajo).
- El movimiento generado lleva `referencia_tipo` = `salida` o `consumo` y `referencia_id` = id del registro. Inmutables: sin `UPDATE` ni `DELETE`.

## Versión 7 — historial y consolidado (sin tablas nuevas)
**Construida en la V7** (ver `ESTADO_V7.md`). **No crea tablas ni campos:** solo consulta `movimientos`, `compras`, `salidas`, `consumos`, `productos`, `unidades` y `presentaciones`. Recomendaciones para una base real:
- **Índices** sobre `movimientos`: (`producto_id`, `fecha_hora`), (`tipo`, `subtipo`, `fecha_hora`) y (`fecha_hora`), para filtrar por producto, tipo, clase y período con miles de movimientos.
- **Día en hora de Costa Rica:** los filtros `desde` y `hasta` son inclusivos y se cuentan por el día en `America/Costa_Rica` (en PostgreSQL, `(fecha_hora AT TIME ZONE 'America/Costa_Rica')::date`); un índice sobre esa expresión acelera el filtro por período.
- **Existencia anterior y resultante** de un movimiento: suma de `sentido × cantidad_base` de los movimientos del mismo producto en **orden de registro** (por ejemplo `sum(sentido * cantidad_base) over (partition by producto_id order by secuencia)`). Para que el orden sea estable se recomienda una columna `secuencia` (identidad autoincremental) en `movimientos`, o desempatar por (`fecha_hora`, `id`).
- **Consolidado:** una sola consulta agrupada por producto con `sum(...) filter (where tipo = ...)`; los ajustes se suman con signo y **no** entran en entradas ni salidas.
- Todo es de **solo lectura**: el rol que ejecuta estas consultas no necesita permisos de escritura.

## Versión 8 — gastos y costos de adquisición (sin fórmula de promedio)
**Construida en la V8** (ver `ESTADO_V8.md`).
- **gastos:** id, fecha_gasto, concepto (3 a 120), importe decimal(14,2) > 0, producto_id (nulo), compra_id (nulo), nota (nulo), usuario_id, registrado_en (servidor), **clave_idempotencia (única)**. Inmutable (sin `UPDATE` ni `DELETE`).
  Un gasto con `compra_id` es un gasto **relacionado**: **no se suma** al costo de la compra ni a ningún total (la regla se cierra al aprobarse la fórmula).
- **consumos (columnas nuevas):** `costo_importe` decimal(14,2) nulo (> 0), `costo_origen` (`manual`) nulo, `costo_actualizado_en` nulo. Es el **único dato editable** de un consumo. Sin costo = nulo, nunca 0.
- **consumo_costo_cambios (nueva):** id, consumo_id, importe_anterior (nulo), importe_nuevo (nulo), cambiado_en, usuario_id. Solo `INSERT`: el valor anterior no se pierde. *(Se agregó respecto al modelo original, para mantener la trazabilidad.)*
- **No existe tabla ni campo de costo promedio:** la fórmula está pendiente de aprobación del hogar (RF-027, RF-028, RF-029). Los costos de adquisición se leen directamente de las líneas de compra.

## Versión 9 — reportes mensuales de inventario y compras (sin tablas nuevas)
**Construida en la V9** (ver `ESTADO_V9.md`). **No crea tablas ni campos:** solo consulta `movimientos`, `compras`, `compra_lineas`, `productos`, `unidades` y `presentaciones`. Recomendaciones para una base real:
- **Estado al cierre y resumen del mes:** una consulta agrupada por producto sobre `movimientos`. La existencia al cierre es `sum(sentido * cantidad_base)` de los movimientos con día en `America/Costa_Rica` menor o igual al último día del mes; el saldo inicial es la misma suma con día menor al primero. Se pueden calcular juntos con `sum(...) filter (where ...)`. Los ajustes se suman con signo y **no** entran en ingresos ni salidas.
- **Día en hora de Costa Rica:** `(fecha_hora AT TIME ZONE 'America/Costa_Rica')::date`; el índice sobre esa expresión (y sobre `producto_id`) acelera los reportes. Son los mismos índices recomendados para la V7.
- **Compras del mes:** filtrar `compras` por `fecha_compra` (la fecha de la compra, **no** `registrada_en`) y unir con `compra_lineas` y con el movimiento de cada línea (`movimiento_id`) para la cantidad en la unidad base. Índices recomendados: `compras (fecha_compra)` y `compra_lineas (compra_id, producto_id)`.
- Los importes se suman con `numeric` exacto (nunca coma flotante); `total_general` es la suma de los subtotales y vale `0.00` si no hay compras.
- Todo es de **solo lectura**: el rol que ejecuta estas consultas no necesita permisos de escritura.

## Versión 10 — reportes mensuales de gastos, consumo y costos (sin tablas nuevas)
**Construida en la V10** (ver `ESTADO_V10.md`). **No crea tablas ni campos:** solo consulta `gastos`, `consumos`, `movimientos`, `compras`, `compra_lineas`, `productos`, `unidades` y `presentaciones`. Recomendaciones para una base real:
- **Gastos del mes:** filtrar `gastos` por `fecha_gasto` (la fecha que eligió el usuario, **no** `registrado_en`) y agrupar por el concepto normalizado (minúsculas y sin tildes). Un gasto con `compra_id` es un gasto **relacionado**: sigue siendo un importe aparte y **no** se suma al total de la compra. Índice recomendado: `gastos (fecha_gasto)`.
- **Consumo del mes:** unir `consumos` con su movimiento (`movimiento_id`) para la cantidad en la unidad base, y filtrar por el día de `fecha_registro` en `America/Costa_Rica`. Los costos son los de `consumos.costo_importe` (origen `manual`); un consumo con `costo_importe` nulo es un **faltante** (se cuenta aparte) y nunca se trata como cero. Índice recomendado: la expresión del día en hora de Costa Rica sobre `consumos (fecha_registro)`.
- **Costos mensuales:** tres consultas independientes (compras, gastos y consumo) cuyos importes se muestran **separados**; el total es solo una suma **preliminar** calculada al presentar, nunca almacenada. **No se guarda ningún promedio ni total mensual**: son vistas de pantalla (el hogar todavía no aprobó qué categorías forman el total ni la fórmula).
- Los importes se suman con `numeric` exacto (nunca coma flotante). Todo es de **solo lectura**: el rol que ejecuta estas consultas no necesita permisos de escritura.

## Versión 11 — conteos
**Construida en la V11** (ver `ESTADO_V11.md`). **Regla central: contar no modifica el inventario**: estas tablas son independientes de `movimientos` y `existencias`, y las operaciones de conteo nunca escriben en ellas.
- **conteos:** id, estado (`en_curso`|`finalizado`), iniciado_en, finalizado_en (nulo mientras está en curso), usuario_id (quien lo inició), finalizado_por, nota (hasta 500 caracteres), clave_idempotencia (única).
- **conteo_lineas:** id, conteo_id, producto_id, cantidad_fisica decimal(14,4) ≥ 0, unidad_id, presentacion_id (opcional; la unidad o la presentación con la que se contó), factor_aplicado, conversion_id, redondeado, cantidad_fisica_base decimal(14,4) ≥ 0, unidad_base_id, existencia_digital_base (**copia de la existencia al momento de contar**), diferencia (cantidad_fisica_base − existencia_digital_base), estado (`coincide`|`faltante`|`sobrante`), contado_por, creado_en, actualizado_en. Única por (`conteo_id`, `producto_id`): contar un producto otra vez **reemplaza** la línea.
- **Un conteo finalizado es inmutable:** sus líneas no se editan ni se borran (restricción o disparador en la base). Terminar un conteo es una sola operación atómica; no se puede finalizar sin líneas.
- **Existencia actual** (para avisar que cambió desde el conteo): se lee de `existencias` en el momento de consultar; no se guarda en el conteo.
- **Índices recomendados:** `conteos (iniciado_en)`, `conteos (estado)`, `conteo_lineas (conteo_id)` y `conteo_lineas (producto_id)` (para el historial por producto). Las fechas del historial se cuentan por el día de `iniciado_en` en `America/Costa_Rica`.

## Versión 12 — ajustes
- **ajustes:** id, conteo_linea_id (único), producto_id, cantidad_previa, cantidad_nueva, diferencia, motivo (≥ 10 caracteres), usuario_id, movimiento_id.

## Versión 13 — desinfección
- **desinfecciones:** id, producto_id, cantidad, unidad_id, estado (`pendiente`|`desinfectada`), registrado_en/por, desinfectada_en/por, origen_id (opcional).

## Versiones 14–15 — recetas
- **platillos:** id, nombre, activo.
- **recetas:** id, platillo_id, version, porciones_base > 0, estado (`borrador`|`estandarizada`), es_carne.
- **receta_ingredientes:** id, receta_id, producto_id, cantidad > 0, unidad_id (sin repetir producto por receta).

## Versión 17 — importaciones
- **importaciones:** id, nombre_archivo, usuario_id, fecha_hora, filas_totales, filas_cargadas, filas_con_error.

## Versión 18 — permisos
- Se define con la matriz de roles aprobada. Ver el listado de permisos que cada versión registre en su ESTADO.

## Excluido del alcance
Todo lo del módulo nutricional de residentes (RF-058 a RF-073). No crear tablas para eso.
