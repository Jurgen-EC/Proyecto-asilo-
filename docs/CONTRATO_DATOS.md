# Contrato de la capa de datos

La aplicación habla con los datos **solo** a través de un adaptador (`src/nucleo/datos`).
Hoy hay un adaptador de demostración. Cuando se defina la base de datos se escribe un
adaptador real que cumpla este contrato y las pantallas no cambian.

Cada versión del sistema agrega una sección nueva al adaptador sin modificar las anteriores.
Las firmas son lo que debe respetar cualquier adaptador; los nombres están en español.

## 1. Convenciones generales
- Todas las operaciones son asíncronas (`Promise`).
- Los errores son instancias de `ErrorDatos` con un código (`src/nucleo/datos/errores.js`):
  `CREDENCIALES_INVALIDAS`, `SIN_SESION`, `VALIDACION`, `NO_ENCONTRADO`, `SIN_PERMISO`,
  `CONEXION`, `OPERACION_DUPLICADA`, `NOMBRE_DUPLICADO` (V2), `CONVERSION_NO_CONFIGURADA` y `UNIDAD_INCOMPATIBLE` (V3), `DESCONOCIDO`. En la V4 una salida mayor a la existencia lanza `VALIDACION` con `campos.cantidad` y la propiedad `disponible` (texto decimal, en la unidad base). El adaptador traduce
  los errores de la base a estos códigos; la interfaz muestra `mensajeUsuario`, nunca el mensaje técnico.
- `ErrorDatos` puede traer `campos` (V2): mensajes por campo del formulario, por ejemplo
  `{ nombre: 'El nombre es obligatorio.' }`. La interfaz los muestra junto al campo.
- Identificadores: texto estable (UUID recomendado). Nunca se reutilizan.
- Cantidades y dinero viajan como **texto decimal** (por ejemplo `"3.5"`) y se calculan con
  `decimales.js`; nunca como números flotantes.
- Fechas y horas se guardan en UTC, las asigna el servidor, y se muestran en `America/Costa_Rica`.
- Nada se elimina físicamente: se desactiva o se anula con un movimiento nuevo.

## 2. Secciones implementadas

### 2.1 Versión 1: `autenticacion`
| Operación | Resultado | Errores |
|---|---|---|
| `iniciarSesion(correo, clave)` | `Usuario {id, correo, nombre}` y deja sesión activa | `CREDENCIALES_INVALIDAS`, `VALIDACION`, `CONEXION` |
| `cerrarSesion()` | nada | `CONEXION` |
| `obtenerSesion()` | `Usuario` o `null` | — |
| `alCambiarSesion(callback)` | función para desuscribirse; el callback recibe `Usuario` o `null` | — |

Cualquier adaptador debe pasar `ejecutarPruebasDeContrato` (`src/nucleo/datos/pruebasDeContrato.js`).

### 2.2 Versión 2: `productos`
Todas las operaciones exigen sesión (`SIN_SESION`). Los nombres de las operaciones siguen el Plan de
versiones (`crearProducto`, etc.), no los nombres cortos que figuraban como previstos.

| Operación | Resultado | Errores |
|---|---|---|
| `crearProducto({nombre, unidadBaseId})` | `Producto` | `VALIDACION` (con `campos.nombre` y/o `campos.unidadBaseId`), `NOMBRE_DUPLICADO` |
| `editarProducto(id, {nombre, unidadBaseId?})` | `Producto` (mismo `id`) | `VALIDACION`, `NOMBRE_DUPLICADO`, `NO_ENCONTRADO` |
| `obtenerProducto(id)` | `Producto` | `NO_ENCONTRADO` |
| `listarProductos({busqueda, estado, pagina, tamanoPagina, soloCompletos})` | `{items, total, pagina, tamanoPagina, totalPaginas}` | — |
| `cambiarEstadoProducto(id, activo)` | `Producto` | `NO_ENCONTRADO`, `VALIDACION` |

- `Producto`: `{id, nombre, nombreNormalizado, activo, unidadBaseId, creadoEn, actualizadoEn, creadoPor}`.
- **Unidad base (V3):** `crearProducto` la exige (unidad existente y activa; el nombre y la unidad se validan juntos y los mensajes vienen a la vez en `campos`).
  `editarProducto` valida y cambia la unidad base **solo si la entrada trae `unidadBaseId`**; si no la trae, la actual no se toca.
  Un producto conserva su unidad base aunque esa unidad se desactive, pero no se le puede elegir una unidad inactiva.
- **Producto INCOMPLETO:** el que no tiene unidad base (los creados en la V2). Sigue consultable y editable, pero no se puede usar en operaciones:
  `listarProductos({soloCompletos: true})` lo deja fuera y `SelectorDeProducto` solo ofrece productos completos.
- `estado` de `listarProductos`: `'activos'` (por defecto), `'inactivos'` o `'todos'`. Orden por nombre. Una página fuera de rango se acota a la última.
- Reglas (en `src/nucleo/datos/productos.js`, reutilizables por cualquier adaptador): nombre de 2 a 120 caracteres sin espacios sobrantes; único por `nombreNormalizado`
  (minúsculas, sin tildes, espacios colapsados; la ñ se conserva, PROVISIONAL); búsqueda sin mayúsculas ni tildes, todas las palabras deben aparecer.
- No existe `eliminarProducto`: los productos nunca se borran, se desactivan. Un nombre usado por un producto inactivo tampoco se puede reutilizar.
- Fechas, `creadoPor` e `id` los asigna la capa de datos, no la interfaz. En la base real: restricción de unicidad sobre `nombre_normalizado`.

### 2.3 Versión 3: `unidades`
Todas las operaciones exigen sesión (`SIN_SESION`).

| Operación | Resultado | Errores |
|---|---|---|
| `crearUnidad({nombre, abreviatura, dimension})` | `Unidad` | `VALIDACION` (con `campos.nombre`, `campos.abreviatura` o `campos.dimension`) |
| `editarUnidad(id, {nombre, abreviatura, dimension})` | `Unidad` (mismo `id`) | `VALIDACION`, `NO_ENCONTRADO` |
| `obtenerUnidad(id)` | `Unidad` | `NO_ENCONTRADO` |
| `listarUnidades({estado})` | `Unidad[]` ordenadas por nombre | — |
| `cambiarEstadoUnidad(id, activo)` | `Unidad` | `NO_ENCONTRADO`, `VALIDACION` |

- `Unidad`: `{id, nombre, abreviatura, dimension, activo, sugerida, nombreNormalizado, abreviaturaNormalizada, creadoEn, actualizadoEn, creadoPor}`.
- `dimension`: `'masa'`, `'volumen'` o `'conteo'`. `estado` de `listarUnidades`: `'activas'` (defecto), `'inactivas'` o `'todas'`.
- Reglas (en `src/nucleo/datos/unidades.js`): nombre de 2 a 40 caracteres, abreviatura de 1 a 10, sin espacios sobrantes; nombre **y** abreviatura únicos por comparación normalizada (sin mayúsculas, tildes ni espacios sobrantes), incluyendo unidades inactivas.
- Datos iniciales **sugeridos** (`sugerida: true`, editables, PROVISIONAL): Kilogramo (kg), Gramo (g), Litro (l), Mililitro (ml) y Unidad (u). En la base real son datos de la migración.
- No existe `eliminarUnidad`: las unidades nunca se borran, se desactivan. Una unidad inactiva sigue siendo válida para lo que ya la usa, pero no se ofrece para configuraciones nuevas.
- Una unidad que ya se usa (producto, presentación o equivalencia) no puede cambiar de dimensión.

### 2.4 Versión 3: `presentaciones`
Todas las operaciones exigen sesión (`SIN_SESION`).

| Operación | Resultado | Errores |
|---|---|---|
| `crearPresentacion(productoId, {nombre, unidadId, cantidadContenida})` | `Presentacion` | `NO_ENCONTRADO` (producto), `VALIDACION` (con `campos`) |
| `editarPresentacion(id, {nombre, unidadId, cantidadContenida})` | `Presentacion` (mismo `id` y producto) | `NO_ENCONTRADO`, `VALIDACION` |
| `obtenerPresentacion(id)` | `Presentacion` | `NO_ENCONTRADO` |
| `listarPresentaciones(productoId, {estado})` | `Presentacion[]` por nombre | `NO_ENCONTRADO` (producto) |
| `cambiarEstadoPresentacion(id, activo)` | `Presentacion` | `NO_ENCONTRADO`, `VALIDACION` |

- `Presentacion`: `{id, productoId, nombre, nombreNormalizado, unidadId, cantidadContenida, activo, creadoEn, actualizadoEn, creadoPor}`. Ejemplo: Caja = 12 unidades.
- `cantidadContenida` viaja como texto decimal mayor que cero, hasta 4 decimales (se acepta coma o punto al escribirla y se guarda con punto).
- Reglas (en `src/nucleo/datos/presentaciones.js`): nombre de 2 a 60 caracteres, único **dentro del producto** (normalizado, incluye inactivas); unidad existente y activa (o la que ya tenía).
- Cada producto define sus presentaciones: no se asume que todas las cajas contienen lo mismo. Editar el contenido no reescribe el historial: los movimientos (V4) guardarán el factor con el que se registraron.
- Nunca se borran, se desactivan.

### 2.5 Versión 3: `conversiones` y la función `convertir`
Todas las operaciones exigen sesión (`SIN_SESION`).

| Operación | Resultado | Errores |
|---|---|---|
| `crearConversion({productoId\|null, unidadOrigenId, unidadDestinoId, factor})` | `Conversion` | `VALIDACION` (con `campos`), `NO_ENCONTRADO` (producto) |
| `cambiarFactorConversion(id, factor)` | `Conversion` **nueva**; la anterior queda no vigente | `VALIDACION`, `NO_ENCONTRADO` |
| `retirarConversion(id)` | `Conversion` no vigente (no se borra) | `VALIDACION`, `NO_ENCONTRADO` |
| `obtenerConversion(id)` | `Conversion` | `NO_ENCONTRADO` |
| `listarConversiones({productoId = null, vigentes = true})` | `Conversion[]` (`productoId` nulo = generales) | `NO_ENCONTRADO` (producto) |
| `convertir(productoId, cantidad, origen, destino)` | `{cantidad, factor, conversionId, redondeado, presentacionOrigenId, presentacionDestinoId}` | `CONVERSION_NO_CONFIGURADA`, `UNIDAD_INCOMPATIBLE`, `VALIDACION`, `NO_ENCONTRADO` |

- `Conversion`: `{id, productoId (null = general), unidadOrigenId, unidadDestinoId, factor, vigente, sugerida, reemplazaId, reemplazadaPorId, creadoEn, creadoPor}`. Significa **1 origen = `factor` destino**. Una fila sirve en los dos sentidos (la inversa es 1 / factor, con decimales exactos).
- `factor`: texto decimal mayor que cero, hasta 6 decimales (`decimal(18,6)`).
- **Alcance:** una conversión **general** solo une unidades de la misma dimensión; una conversión **de un producto** puede cruzar dimensiones (1 l de aceite = 0,92 kg) y tiene prioridad sobre la general. Solo hay una vigente por par de unidades (en cualquier sentido) y alcance: no se aceptan duplicadas ni circulares.
- **Versionado:** el factor nunca se edita en el lugar. `cambiarFactorConversion` crea una versión nueva y deja la anterior no vigente. PROVISIONAL: se aplica siempre, aunque la anterior no se haya usado todavía (a partir de la V4, los movimientos guardan `conversion_id` y `factor_aplicado`).
- Datos iniciales sugeridos: kg → g (1000) y l → ml (1000), como filas generales explícitas.
- `convertir`: `origen`/`destino` son un id de unidad o `{presentacionId}` (la presentación debe ser del producto y estar activa). Factor total = contenido de la presentación de origen × equivalencia entre unidades ÷ contenido de la de destino. Resultado a 4 decimales, redondeo half-up (regla de redondeo PROVISIONAL: constante única en `decimales.js`); `redondeado` avisa si hubo redondeo.
- Si no hay equivalencia: `CONVERSION_NO_CONFIGURADA` (error `ConversionNoConfigurada`) para unidades de la misma dimensión, `UNIDAD_INCOMPATIBLE` para dimensiones distintas (por ejemplo litros a kilogramos). **Nunca se asume una equivalencia.**
- Solo hay conversión directa (una fila) más el paso por la presentación; no se encadenan equivalencias (kg → g → mg). Quien necesite mg configura kg ↔ mg.
- Reglas puras en `src/nucleo/datos/conversiones.js`, reutilizables por cualquier adaptador.

### 2.6 Versión 4: `inventario`
Todas las operaciones exigen sesión (`SIN_SESION`). **`registrarMovimiento` es la única forma de cambiar existencias.**

| Operación | Resultado | Errores |
|---|---|---|
| `registrarMovimiento(entrada)` | `{movimiento, existencia, repetido}` | `VALIDACION` (con `campos`), `NO_ENCONTRADO` (producto, unidad o presentación), `CONVERSION_NO_CONFIGURADA`, `UNIDAD_INCOMPATIBLE`, `OPERACION_DUPLICADA` |
| `listarExistencias({busqueda, estado, pagina, tamanoPagina})` | `{items, total, pagina, tamanoPagina, totalPaginas, incompletos}` | — |
| `obtenerExistencia(productoId)` | `{productoId, cantidadBase, unidadBase, actualizadoEn, sinExistencia}` | `NO_ENCONTRADO` |
| `verificarConsistencia()` | `{consistente, productosRevisados, movimientosRevisados, discrepancias[]}` | — |
| `alCambiarInventario(callback)` | función para desuscribirse; el callback recibe `{productoId, movimientoId}` tras cada movimiento **aceptado** | — |

**Entrada de `registrarMovimiento`:** `{productoId, tipo, subtipo, cantidad, unidadId | presentacionId, sentido?, referenciaTipo?, referenciaId?, nota?, claveIdempotencia}`.
- `tipo`: `ingreso` (suma), `salida` (resta) o `ajuste` (debe traer `sentido`: `1` suma, `-1` resta; PROVISIONAL, lo afina la V12).
- `subtipo` permitido por tipo (PROVISIONAL): ingreso → `compra`, `inventario_inicial`; salida → `salida_general`, `consumo`; ajuste → `ajuste_conteo`, `anulacion`.
- Se indica la unidad **o** la presentación (por ejemplo 3 cajas), nunca las dos. La cantidad se acepta con coma o punto.
- **No se recibe** la fecha, la hora ni el usuario: los asigna la capa de datos (si llegan, se ignoran).

**Una sola transacción** (todo o nada): 1) producto existente, activo y **completo** (con unidad base); 2) validar y convertir a la unidad base con `convertir` (V3), guardando lo usado; 3) si resta, verificar existencia suficiente; 4) insertar el movimiento; 5) actualizar la existencia. Si algo falla no queda nada guardado.
- **Salida mayor a la existencia:** se rechaza (`VALIDACION`, `campos.cantidad` = «No hay cantidad suficiente de «X». Disponible: 4 kg.», propiedad `disponible`), no cambia nada y **nunca** se convierte en ajuste, ingreso ni compra. La existencia nunca queda negativa (tampoco con un ajuste que resta).
- **Idempotencia:** la misma `claveIdempotencia` con la misma operación devuelve el movimiento original (`repetido: true`, y la existencia actual) sin duplicar, aunque ahora ya no alcanzara la existencia. La misma clave con **otra** operación se rechaza con `OPERACION_DUPLICADA` (PROVISIONAL).
- **Concurrencia:** dos operaciones simultáneas sobre el mismo producto no se pisan (dos salidas de 3 con existencia 5: solo una se acepta).
- **Inmutabilidad:** no existen operaciones para editar o borrar movimientos ni para fijar una existencia a mano. Las correcciones son movimientos nuevos (V12).
- Si la cantidad se redondea (4 decimales, half-up) queda registrado en `redondeado`; una cantidad que queda en cero al convertir se rechaza.
- **Unidad base:** con movimientos registrados, `editarProducto` ya no permite cambiarla (`VALIDACION`, `campos.unidadBaseId`).

**`Movimiento`:** `{id, productoId, tipo, subtipo, sentido, cantidadOriginal, unidadOriginalId, presentacionOriginalId, factorAplicado, conversionId, redondeado, cantidadBase, unidadBaseId, fechaHora, usuarioId, claveIdempotencia, referenciaTipo, referenciaId, nota}`.
Guarda la cantidad y la unidad **originales**, el factor y la conversión **usados** (así cambiar después una equivalencia o una presentación no reescribe el historial) y la cantidad base.

**`listarExistencias`:** solo productos **completos**, ordenados por nombre; `estado` como en productos (`'activos'` por defecto). Cada ítem: `{productoId, nombre, activo, unidadBase: {id, nombre, abreviatura}, cantidadBase, actualizadoEn, sinExistencia}`; un producto sin movimientos tiene existencia `"0"`. `incompletos` cuenta los productos del mismo filtro que no aparecen por no tener unidad base.

**`verificarConsistencia`:** compara, por producto, la suma de `sentido × cantidadBase` de sus movimientos contra la existencia guardada; `discrepancias` lista las diferencias.

**Para la base real:** bloqueo de fila (`SELECT … FOR UPDATE`) o actualización condicional dentro de una función transaccional; índice único sobre `clave_idempotencia`; `CHECK (cantidad_base >= 0)` en existencias; sin permisos de `UPDATE`/`DELETE` sobre `movimientos`; reglas puras reutilizables en `src/nucleo/datos/inventario.js`; `alCambiarInventario` con la suscripción en tiempo real de la base o una consulta periódica. Las pruebas de contrato incluyen una de **atomicidad** que cada adaptador activa con `crearConFalloSimulado`.

### 2.7 Versión 5: `compras`
Todas las operaciones exigen sesión (`SIN_SESION`). **Decisión del equipo:** registrar una compra aumenta automáticamente el inventario; compra e ingreso son **una sola operación** (sin captura doble ni duplicación).

| Operación | Resultado | Errores |
|---|---|---|
| `registrarCompra({fechaCompra, nota?, lineas, claveIdempotencia})` | `{compra, repetido}` (la compra incluye `lineas`) | `VALIDACION` (con `campos`), `NO_ENCONTRADO`, `CONVERSION_NO_CONFIGURADA`, `UNIDAD_INCOMPATIBLE`, `OPERACION_DUPLICADA` |
| `listarCompras({desde, hasta, productoId, pagina, tamanoPagina})` | `{items, total, pagina, tamanoPagina, totalPaginas}` | `VALIDACION` (fechas), `NO_ENCONTRADO` (producto) |
| `obtenerCompra(id)` | Compra con líneas enriquecidas | `NO_ENCONTRADO` |

- `lineas`: `[{productoId, unidadId | presentacionId, cantidad, costoUnitario | costoTotal}]`. Si hay `presentacionId`, `cantidad` es el **número de presentaciones** (3 cajas) y no se envía `unidadId`.
- `Compra`: `{id, fechaCompra, registradaEn, usuarioId, nota, total}`. `fechaCompra` ('AAAA-MM-DD') la elige el usuario y **no puede ser futura** (se compara con el día de hoy en Costa Rica); `registradaEn`, `usuarioId`, `id` y `total` **los asigna la capa de datos**: si la entrada los trae, se ignoran.
- `LineaCompra`: `{id, compraId, productoId, presentacionId, cantidad, unidadId, costoUnitario, costoTotal, movimientoId}`; los importes son textos con 2 decimales. Con presentación, `unidadId` es la unidad de la presentación (informativa) y el costo unitario es el de **una presentación**.
- **Transacción única:** valida la compra → por **cada línea** ejecuta el mismo núcleo que `registrarMovimiento` (`tipo: 'ingreso'`, `subtipo: 'compra'`, `referenciaTipo: 'compra'`, `referenciaId` = id de la compra) → guarda compra, líneas, movimientos y existencias. **Si cualquier línea falla, no queda nada guardado** (ni compra, ni las líneas anteriores, ni existencias).
- **Idempotencia:** `claveIdempotencia` de la compra (máx. 80 caracteres). La de cada línea se deriva: `<clave>:1`, `<clave>:2`… Reenviar la misma compra devuelve la original (`repetido: true`) sin duplicar; la misma clave con una compra distinta → `OPERACION_DUPLICADA`.
- **Costos:** el usuario escribe `costoUnitario` **o** `costoTotal` (uno solo); el sistema calcula el otro y guarda ambos. Total = cantidad × unitario; unitario = total ÷ cantidad, con decimales exactos, redondeo half-up a 2 decimales (PROVISIONAL) y mayores que cero (PROVISIONAL: confirmar si se aceptan costos en cero). El costo de adquisición queda **tal como se registró**: no se promedia (la fórmula del costo promedio está sin aprobar).
- **Errores por línea:** los mensajes por campo llevan la posición de la línea (`lineas.0.cantidad`, `lineas.1.costo`, `lineas.2.productoId`, `lineas.0.unidadId`…, 0 = primera). Un error de una línea conserva su código y agrega `linea` (1 = primera) y el mensaje «Línea N: …». Los errores de varios campos y varias líneas vienen **juntos**.
- Una compra confirmada **no se edita ni se borra**; no existen operaciones para eso. Se corrige con el mecanismo de la V12. El ingreso generado conserva lo usado (cantidad base, factor, conversión): editar después una presentación o una equivalencia no lo reescribe.
- Reglas puras en `src/nucleo/datos/compras.js`, reutilizables por cualquier adaptador. En el demo, compras y movimientos viven en la misma clave de `sessionStorage` para confirmarse con una sola escritura.
- No se agregan proveedor, factura ni impuestos: no están confirmados por el hogar.

### 2.8 Versión 6: `salidas` y `consumos`
Todas las operaciones exigen sesión (`SIN_SESION`). **Decisión del equipo (PROPUESTA TÉCNICA, pendiente de validar con el hogar):** salida y consumo son conceptos **distintos**: cada uno tiene su propia tabla, su propio servicio y sus propias pantallas. Los dos descuentan existencias por el **mismo núcleo** que `registrarMovimiento` (sin duplicar lógica de existencias) y cada operación genera **exactamente un movimiento** (un producto por operación).

| Operación | Resultado | Errores |
|---|---|---|
| `registrarSalida({productoId, cantidad, unidadId \| presentacionId, motivo, nota?, claveIdempotencia})` | `{salida, existencia, repetido}` | `VALIDACION` (con `campos`), `NO_ENCONTRADO`, `CONVERSION_NO_CONFIGURADA`, `UNIDAD_INCOMPATIBLE`, `OPERACION_DUPLICADA` |
| `listarSalidas({desde, hasta, productoId, pagina, tamanoPagina})` | `{items, total, pagina, tamanoPagina, totalPaginas}` | `VALIDACION` (fechas), `NO_ENCONTRADO` (producto) |
| `obtenerSalida(id)` | `Salida` | `NO_ENCONTRADO` |
| `registrarConsumo({productoId, cantidad, unidadId \| presentacionId, nota?, claveIdempotencia})` | `{consumo, existencia, repetido}` | los mismos, sin `motivo` |
| `listarConsumos(...)`, `obtenerConsumo(id)` | igual que las salidas | igual |

- **Movimiento generado:** `tipo: 'salida'`; `subtipo: 'salida_general'` (salida) o `'consumo'` (consumo); `referenciaTipo: 'salida'` o `'consumo'` y `referenciaId` = id del registro. Así ambos aparecen como **Salidas** en el historial y el consolidado (V7) sin perder su distinción. La nota y el motivo viven en la salida o el consumo, no en el movimiento.
- **Salida:** `{id, movimientoId, motivo, nota, fechaRegistro, usuarioId, producto: {id, nombre}, cantidad, unidad, presentacion, movimiento: {id, tipo, subtipo, cantidadBase, unidadBase, factorAplicado, conversionId, redondeado, fechaHora}}`. **Consumo:** igual pero **sin `motivo`**. `fechaRegistro`, `usuarioId` e `id` los asigna la capa de datos. `cantidad`, `unidad` y `presentacion` conservan lo que se ingresó (1 caja, 500 g); `movimiento` conserva lo usado (factor, conversión, cantidad base), de modo que cambiar después una presentación o una equivalencia no lo reescribe.
- **Entrada:** si hay `presentacionId`, `cantidad` es el número de presentaciones (1 caja) y no se envía `unidadId`. `motivo` es **obligatorio en las salidas** (texto, hasta 200 caracteres, PROVISIONAL); un consumo **no tiene motivo** y, si llega, se ignora. `nota` es opcional (hasta 500). Cantidad mayor que cero (coma o punto). Los mensajes llegan en `campos` (`productoId`, `cantidad`, `unidadId`, `motivo`, `nota`, `claveIdempotencia`), todos a la vez.
- **Una sola transacción:** valida → ejecuta el núcleo de movimientos (producto existente, activo y completo; conversión a la unidad base; existencia suficiente) → guarda el movimiento, la existencia y la salida o el consumo **juntos**, o no guarda nada.
- **Regla obligatoria:** una salida o consumo **mayor a la existencia SIEMPRE se rechaza** (`VALIDACION`, `campos.cantidad` = «No hay cantidad suficiente de «X». Disponible: 5 kg.», propiedad `disponible`): no cambia nada, no crea movimiento ni registro y **nunca** se convierte en ajuste, ingreso ni compra.
- **Idempotencia:** `claveIdempotencia` de la operación (máx. 80 caracteres). La del movimiento se deriva: `<clave>:1`. Reenviar la misma operación devuelve la original (`repetido: true`, con la existencia actual) sin duplicar, aunque ahora ya no alcanzara la existencia; la misma clave con **otra** operación, o usada en una salida y en un consumo, se rechaza con `OPERACION_DUPLICADA`.
- **Listados:** `desde` y `hasta` ('AAAA-MM-DD', inclusivos) se cuentan sobre el día de `fechaRegistro` **en hora de Costa Rica**; la más reciente primero. `listarSalidas` nunca trae consumos y `listarConsumos` nunca trae salidas.
- **Inmutables:** no existen operaciones para editar, anular ni borrar salidas o consumos; se corrigen con movimientos nuevos (V12).
- **Errores:** un error del movimiento conserva su código y llega con mensajes por campo (`CONVERSION_NO_CONFIGURADA` y `UNIDAD_INCOMPATIBLE` en `campos.unidadId`; producto inexistente en `campos.productoId`).
- **No incluye costos del consumo** (V8) ni recetas (V14).
- Reglas puras en `src/nucleo/datos/salidas.js`, reutilizables por cualquier adaptador. En el demo, movimientos, existencias, salidas y consumos viven en la misma clave de `sessionStorage` para confirmarse con una sola escritura.
- **Para la base real:** las tablas `salidas` y `consumos` con `clave_idempotencia` única y sin `UPDATE`/`DELETE`; el movimiento, la actualización de la existencia y el registro de la salida o el consumo dentro de la **misma transacción**, con el mismo bloqueo de fila o actualización condicional que `registrarMovimiento`.

### 2.9 Versión 7: `movimientos` (historial, detalle y consolidado)
**Solo lectura.** Todas las operaciones exigen sesión (`SIN_SESION`). Los movimientos son inmutables: no existe editar, anular ni eliminar desde esta sección.

| Operación | Resultado | Errores |
|---|---|---|
| `listarMovimientos({tipo, subtipo, desde, hasta, productoId, orden, pagina, tamanoPagina})` | `{items: MovimientoVista[], total, pagina, tamanoPagina, totalPaginas}` | `VALIDACION` (`campos.tipo`, `subtipo`, `desde`, `hasta`), `NO_ENCONTRADO` (producto) |
| `obtenerMovimiento(id)` | `MovimientoDetalle` | `NO_ENCONTRADO` |
| `consolidarMovimientos({desde, hasta, productoId})` | `{desde, hasta, filas, totalMovimientos}` | `VALIDACION` (`campos.desde`, `hasta`), `NO_ENCONTRADO` (producto) |

- **Filtros de `listarMovimientos`:** `tipo` = `'ingreso'`, `'salida'` o `'ajuste'`; `subtipo` = `'compra'`, `'inventario_inicial'`, `'salida_general'`, `'consumo'`, `'ajuste_conteo'` o `'anulacion'`. Un `subtipo` sin `tipo` deduce el tipo; un `subtipo` que no corresponde al `tipo` es `VALIDACION` (`campos.subtipo`). `desde` y `hasta` son `'AAAA-MM-DD'`, **inclusivos y contados en hora de Costa Rica**; `desde` posterior a `hasta` es `VALIDACION`. `orden` = `'reciente'` (por defecto) o `'antiguo'`. Página de 20 por defecto, hasta 100; una página fuera de rango se acota a la última. Un producto inactivo **sí** se puede consultar.
- **Orden:** `'reciente'` = el más nuevo primero; a igual fecha y hora, el registrado después va primero.
- `MovimientoVista`: `{id, fechaHora (ISO), tipo, subtipo, sentido, producto: {id, nombre}, cantidadOriginal (texto), unidad: {id, nombre, abreviatura} | null, presentacion: {id, nombre} | null, cantidadBase, unidadBase, referencia: {tipo: 'compra'|'salida'|'consumo', id} | null, usuario: {id, nombre (null si no se conoce)}, nota}`. La cantidad conserva lo **usado al registrar** (unidad o presentación).
- `MovimientoDetalle` = `MovimientoVista` + `{factorAplicado, conversionId, redondeado, existenciaAnterior, existenciaResultante, origen}`, donde `origen` es `null` (registrado directo), `{tipo: 'compra', id, fechaCompra, nota}`, `{tipo: 'salida', id, motivo, nota}` o `{tipo: 'consumo', id, nota}`. **La clave de idempotencia nunca se expone.**
- `existenciaAnterior` y `existenciaResultante` son la suma de `sentido × cantidadBase` de los movimientos del mismo producto, **en orden de registro**, justo antes y después de este movimiento (no se guardan en el movimiento).
- **`consolidarMovimientos`:** devuelve una fila por producto **con movimientos en el período**, ordenadas por nombre: `{producto: {id, nombre}, unidadBase, entradas, salidas, salidasGenerales, consumos, diferencia, ajustes, cantidadEntradas, cantidadSalidas, cantidadAjustes}`. Todas las cantidades van en la **unidad base** del producto, como texto decimal exacto.
  - `entradas` = suma de los ingresos. `salidas` = `salidasGenerales` + `consumos` (cuentan juntas como Salidas pero se conserva cada subtotal). `diferencia` = `entradas` − `salidas`. `ajustes` = suma con signo de los ajustes: **no cuentan como entradas ni como salidas** (propuesta del plan, PROVISIONAL).
  - `totalMovimientos` = suma de las tres cantidades de movimientos de todas las filas. No hay total entre productos (unidades distintas).
  - **Verificable:** cada total coincide con la suma de los movimientos que devuelve `listarMovimientos` con el mismo producto y período (`tipo: 'ingreso'`, `tipo: 'salida'`, `subtipo: 'consumo'`, etc.).
- Reglas puras reutilizables: `src/nucleo/datos/movimientos.js`. Pruebas de contrato reutilizables: `src/nucleo/datos/pruebasContratoMovimientos.js`.

### 2.10 Versión 8: `gastos`, `costos` y el costo del consumo
Todas las operaciones exigen sesión (`SIN_SESION`). **El costo promedio está BLOQUEADO** (RF-027, RF-028, RF-029): depende de una fórmula que el hogar todavía no aprobó. **No existe ninguna operación de costo promedio** en el contrato; la lógica queda aislada en `src/nucleo/costos` (`calcularCostoPromedio`, que lanza `FormulaPendiente`) y las pantallas muestran «Pendiente de definición». No se asume promedio ponderado, simple, último costo ni costo por unidad base.

**Gastos (RF-012)**

| Operación | Resultado | Errores |
|---|---|---|
| `registrarGasto({fechaGasto, concepto, importe, productoId?, compraId?, nota?, claveIdempotencia})` | `{gasto, repetido}` | `VALIDACION` (con `campos`), `OPERACION_DUPLICADA` |
| `listarGastos({desde, hasta, productoId, compraId, pagina, tamanoPagina})` | `{items, total, pagina, tamanoPagina, totalPaginas}` | `VALIDACION` (fechas), `NO_ENCONTRADO` (producto o compra) |
| `obtenerGasto(id)` | `Gasto` | `NO_ENCONTRADO` |

- **Gasto:** `{id, fechaGasto, concepto, importe, nota, usuarioId, registradoEn, producto: {id, nombre} | null, compra: {id, fechaCompra, total} | null, relacionadoConCompra}`. El importe es texto decimal exacto con 2 decimales. `usuarioId`, `registradoEn` e `id` los asigna la capa de datos.
- **Entrada:** `fechaGasto` 'AAAA-MM-DD' (no futura, en hora de Costa Rica); `concepto` de 3 a 120 caracteres (PROVISIONAL); `importe` mayor que cero, hasta 2 decimales (coma o punto); `nota` hasta 500; `claveIdempotencia` hasta 80. Un `productoId` o `compraId` inexistente se avisa en `campos.productoId` o `campos.compraId`. Todos los mensajes llegan juntos.
- **Un gasto NO se suma a nada:** un gasto con `compraId` se identifica como relacionado (`relacionadoConCompra: true`), pero **no cambia el total de la compra ni el historial de costos**. Cómo se evita contar dos veces el mismo importe se decide al aprobarse la fórmula. La lista no entrega totales.
- **Idempotencia:** reenviar el mismo gasto devuelve el original (`repetido: true`); la misma clave con otro gasto se rechaza con `OPERACION_DUPLICADA`.
- **Listados:** `desde` y `hasta` sobre `fechaGasto` (inclusivos); la fecha más reciente primero.
- **Inmutables:** no existen operaciones para editar ni borrar gastos (el plan no las pide). Una corrección queda como pendiente.

**Costo del consumo (RF-030)**
- `registrarConsumo` acepta `costoImporte` **opcional**: un importe propio, origen `manual`, mayor que cero y con hasta 2 decimales. **No se deriva de ningún promedio.** Sin costo es `null` («sin costo registrado»), nunca 0. Un costo inválido: `VALIDACION` con `campos.costoImporte`, sin registrar nada. Una salida ignora `costoImporte`.
- `Consumo` suma: `costoImporte` (texto con 2 decimales o `null`), `costoOrigen` (`'manual'` o `null`), `costoActualizadoEn` y `costoCambios`: `[{importeAnterior, importeNuevo, cambiadoEn, usuarioId}]`, el más reciente primero.
- **`editarCostoConsumo(id, {costoImporte})` → `{consumo, cambiado}`:** es el **único dato editable** de un consumo (todo lo demás sigue inmutable). `costoImporte` vacío o `null` quita el costo. **Cada cambio queda en el historial y el valor anterior no se pierde.** Un valor igual al actual no hace nada (`cambiado: false`). Solo mientras el período no esté cerrado: el «cierre» todavía no existe (se define con los reportes, V9 y V10), así que hoy siempre se puede; `periodoCerrado` (en `src/nucleo/costos`) es el punto donde se conectará. Errores: `VALIDACION` (`campos.costoImporte`), `NO_ENCONTRADO` (también para el id de una salida).
- La misma clave de idempotencia con otro costo se rechaza con `OPERACION_DUPLICADA`.

**Costos de adquisición (RF-026, RNF-86): solo lectura**

| Operación | Resultado | Errores |
|---|---|---|
| `listarCostosPorProducto({busqueda, estado, pagina, tamanoPagina})` | `{items: [{productoId, nombre, activo, unidadBase, lineasDeCompra}], total, pagina, tamanoPagina, totalPaginas}` | — |
| `historialCostosAdquisicion(productoId, {desde, hasta, pagina, tamanoPagina})` | `{producto, items: [{lineaId, compraId, fechaCompra, cantidad, unidad, presentacion, costoUnitario, costoTotal}], total, ...}` | `NO_ENCONTRADO`, `VALIDACION` (fechas) |

- El historial es **exactamente las líneas de compra registradas**, tal como se registraron (RF-026 se registra en las compras de la V5). `costoUnitario` es por unidad o por presentación, igual que en la compra. **No se promedia, no se rotula como promedio, no se convierte a costo por unidad base y no entrega totales.** Un producto sin compras tiene historial vacío (faltante, no ceros).
- Un gasto o un consumo con costo **no cambian** el historial.
- Reglas puras en `src/nucleo/datos/gastos.js` y `salidas.js`; módulo aislado en `src/nucleo/costos`. En el demo, los gastos viven en `inventario.demo.gastos` y el costo de los consumos con su historial dentro de `inventario.demo.inventario`.
- **Para la base real:** la tabla `gastos` con `clave_idempotencia` única y sin `UPDATE`/`DELETE`; las columnas de costo en `consumos` y la tabla de cambios (solo `INSERT`); `editarCostoConsumo` en una sola transacción (actualizar el consumo e insertar el cambio); las consultas de costos de adquisición leen las líneas de compra sin agrupar.

### 2.11 Versión 9: `reportes` (inventario y compras)
**Solo lectura.** Todas las operaciones exigen sesión (`SIN_SESION`) y reciben `{mes: 'AAAA-MM'}`. Reflejan únicamente operaciones confirmadas (movimientos y compras guardados). No existe exportar ni modificar desde esta sección.

| Operación | Resultado | Errores |
|---|---|---|
| `inventarioAlCierre({mes})` | `{mes, desde, hasta, cierre, filas, totalProductos}` | `VALIDACION` (`campos.mes`) |
| `resumenMovimientos({mes})` | `{mes, desde, hasta, filas, totalMovimientos}` | `VALIDACION` (`campos.mes`) |
| `comprasMensuales({mes})` | `{mes, desde, hasta, grupos, totalGeneral, cantidadCompras, cantidadLineas}` | `VALIDACION` (`campos.mes`) |

- **Mes:** `'AAAA-MM'` con año entre 2000 y 2100; si falta o no es válido, `VALIDACION` con el mensaje en `campos.mes`. `desde` y `hasta` son el primer y el último día del mes (`'AAAA-MM-DD'`). Los días se cuentan en hora de Costa Rica.
- **`inventarioAlCierre`:** `filas` = `[{producto: {id, nombre, activo}, unidadBase, existencia, cantidadMovimientos}]`, ordenadas por nombre. `existencia` es la suma de `sentido × cantidadBase` de todos los movimientos del producto **hasta el último día del mes**, en su unidad base y como texto decimal. Incluye los productos con algún movimiento hasta esa fecha (la existencia puede ser 0, y un producto inactivo también aparece). `cierre` es el último día del mes.
- **`resumenMovimientos`:** `filas` = `[{producto, unidadBase, saldoInicial, ingresos, salidas, salidasGenerales, consumos, ajustes, saldoFinal, cantidadIngresos, cantidadSalidas, cantidadAjustes}]`, ordenadas por nombre. **`saldoInicial + ingresos − salidas + ajustes = saldoFinal`** siempre. `saldoInicial` es la existencia al cierre del mes anterior; `salidas = salidasGenerales + consumos`; `ajustes` es la suma con signo y **no cuenta como ingresos ni como salidas**. Incluye un producto si tuvo movimientos en el mes o si empezó con saldo distinto de cero. `totalMovimientos` = suma de las tres cantidades de movimientos de todas las filas.
- **`comprasMensuales`:** el mes se cuenta por la **fecha de la compra** (`fechaCompra`), no por el día en que se registró. `grupos` = `[{producto, unidadBase, lineas, subtotalCosto, subtotalCantidadBase, cantidadLineas}]`, ordenados por nombre; cada línea es `{lineaId, compraId, fechaCompra, cantidad, unidad, presentacion, costoUnitario, costoTotal, cantidadBase}` (de la más antigua a la más reciente). `cantidad` es lo registrado (unidad o presentación) y `cantidadBase` su equivalente en la unidad base. **Los costos son los registrados en cada línea: sin promediar.** `subtotalCosto` y `totalGeneral` son importes con 2 decimales (`totalGeneral` = suma de los subtotales; `'0.00'` si no hay compras). `cantidadCompras` cuenta compras distintas.
- **Verificable:** cada total coincide con la suma de lo que lo compone (`listarMovimientos` con el mismo producto y período para el inventario; las líneas y `listarCompras` para las compras).
- Reglas puras reutilizables: `src/nucleo/datos/reportes.js`. Pruebas de contrato reutilizables: `src/nucleo/datos/pruebasContratoReportes.js`.
- Los reportes de gastos, consumo y costos totales (V10) están en la sección 2.12, en esta misma sección `reportes`.

### 2.12 Versión 10: `reportes` (gastos, consumo y costos totales)
**Solo lectura**, en la misma sección `reportes`. Todas las operaciones exigen sesión (`SIN_SESION`). Reflejan únicamente operaciones confirmadas. No existe exportar ni modificar. **Ninguna cifra económica es oficial**: no hay ninguna operación de promedio en el contrato (RF-035 sigue bloqueado como cifra oficial).

| Operación | Resultado | Errores |
|---|---|---|
| `gastosMensuales({mes})` | `{mes, desde, hasta, grupos, totalGeneral, cantidadGastos, relacionados}` | `VALIDACION` (`campos.mes`) |
| `consumoMensual({mes})` | `{mes, desde, hasta, grupos, totalCostosRegistrados, cantidadConsumos, consumosSinCosto}` | `VALIDACION` (`campos.mes`) |
| `costosMensuales({mes})` | `{mes, desde, hasta, componentes, totalPreliminar, sinRegistros}` | `VALIDACION` (`campos.mes`) |
| `costosDelAnio({anio})` | `{anio, meses, mesesConRegistros, mesesSinRegistros}` | `VALIDACION` (`campos.anio`) |

- **Mes y año:** `mes` es `'AAAA-MM'` (como en la 2.11) y `anio` es `'AAAA'` (texto o número, entre 2000 y 2100); si faltan o no son válidos, `VALIDACION` con el mensaje en `campos.mes` o `campos.anio`.
- **`gastosMensuales`:** el mes se cuenta por la **fecha del gasto** (`fechaGasto`). `grupos` = `[{concepto, gastos, subtotal, cantidadGastos, relacionados: {cantidad, total}}]`, ordenados por concepto; los gastos se agrupan por concepto **sin distinguir mayúsculas ni tildes** y cada gasto aparece **una sola vez**, con su concepto. `gastos` son los mismos `Gasto` de la 2.10 (de la fecha más antigua a la más reciente). `totalGeneral` es la suma de los subtotales. Un gasto con compra relacionada se señala (`relacionadoConCompra`) y **no cambia el total de la compra**; `relacionados` suma esos gastos para que nadie los cuente dos veces por error.
- **`consumoMensual`:** el mes se cuenta por el **día de registro** del consumo en hora de Costa Rica. `grupos` = `[{producto, unidadBase, consumos, subtotalCantidadBase, costosRegistrados, cantidadConsumos, consumosSinCosto}]`, ordenados por producto; cada consumo trae `{id, movimientoId, fechaRegistro, cantidad, unidad, presentacion, cantidadBase, costoImporte, costoOrigen, nota}`: lo que se ingresó (por ejemplo 2 cajas) y lo descontado en la unidad base. Los **costos registrados manualmente** (`costoOrigen: 'manual'`) van **aparte** de las cantidades. Un consumo **sin costo** es un valor **faltante** (`costoImporte: null`, se cuenta en `consumosSinCosto`): **nunca 0**, no suma y no se estima. `totalCostosRegistrados` es la suma de los costos registrados.
- **`costosMensuales`:** `componentes` = **tres componentes separados** que no son intercambiables: `compras: {total, cantidadCompras, cantidadLineas}` (costo total de las líneas de compra del mes, por `fechaCompra`), `gastos: {total, cantidadGastos, relacionados: {cantidad, total}}` (por `fechaGasto`, con los relacionados señalados) y `consumo: {total, cantidadConsumos, consumosSinCosto}` (solo costos registrados manualmente). Cada componente es **igual a la suma de sus registros** y coincide con `comprasMensuales`, `gastosMensuales` y `consumoMensual`. `totalPreliminar` es la suma de los tres y **nunca es una cifra oficial**: se llama así a propósito (no `total`). El hogar todavía no definió qué categorías forman el total ni cómo se valora el consumo, y compras y costos de consumo pueden contar dos veces el mismo dinero (lo comprado y lo consumido). Un gasto relacionado con una compra se cuenta **una sola vez**, en Gastos. `sinRegistros` es verdadero si el mes no tiene compras, gastos ni consumos; un mes con solo consumos sin costo **no** es un mes sin registros, aunque su total sea cero.
- **`costosDelAnio`:** `meses` = `[{mes, compras, gastos, consumo, totalPreliminar, sinRegistros}]` (los tres componentes como importes), con los meses del año que **ya empezaron** en hora de Costa Rica: los doce si el año terminó, hasta el mes actual si está en curso y ninguno si todavía no empezó (no se inventan meses futuros). Los meses sin registros **se incluyen y se marcan** (`sinRegistros`); `mesesConRegistros` y `mesesSinRegistros` los cuentan. Cada mes coincide con `costosMensuales` del mismo mes. Sirve de base al promedio preliminar.
- **Promedio de los costos totales mensuales (RF-035): no es del contrato.** Se calcula en `src/nucleo/costos` (`calcularPromedioMensualPreliminar`), solo en pantalla, con el rótulo «Preliminar, fórmula pendiente de aprobación», y **no aparece en la vista imprimible**. Supuesto provisional: promedio simple de los totales de los meses **con registros** del año elegido; los meses sin registros se excluyen y se cuentan aparte (su tratamiento queda pendiente).
- **Verificable:** cada importe se puede rastrear hasta su registro de origen (`obtenerGasto`, `obtenerConsumo`, `obtenerCompra`) y cada total coincide con los listados del mismo período (`listarGastos`, `listarConsumos`, `listarCompras`).
- Reglas puras reutilizables: `src/nucleo/datos/reportes.js` (`gastosDelMes`, `consumoDelMes`, `costosDelMes`, `validarAnio`, `mesesDelReporteAnual`). Pruebas de contrato reutilizables: `src/nucleo/datos/pruebasContratoReportesCostos.js`.
- **Para la base real:** sin tablas nuevas; solo lectura. Los importes se suman con `numeric` exacto; los gastos se filtran por `fecha_gasto`; los consumos por el día de `fecha_registro` en `America/Costa_Rica`; las compras por `fecha_compra`.

### 2.13 Versión 11: `conteos` (conciliación: conteo físico contra existencia digital)
Todas las operaciones exigen sesión (`SIN_SESION`). **REGLA CENTRAL: contar NO modifica el inventario.** Ninguna operación de esta sección crea movimientos ni cambia existencias; un ajuste es otra operación (V12) y siempre pasa por `registrarMovimiento`. Código de error nuevo: `CONTEO_FINALIZADO`.

| Operación | Resultado | Errores |
|---|---|---|
| `iniciarConteo({nota, claveIdempotencia})` | `{conteo, repetido}` | `VALIDACION` (`campos.claveIdempotencia`, `nota`), `OPERACION_DUPLICADA` (misma clave con otra nota) |
| `listarConteos({estado, desde, hasta, productoId, pagina, tamanoPagina})` | `{items: ConteoResumen[], total, pagina, tamanoPagina, totalPaginas}` | `VALIDACION` (`campos.estado`, `desde`, `hasta`), `NO_ENCONTRADO` (producto) |
| `obtenerConteo(id)` | `Conteo` | `NO_ENCONTRADO` |
| `registrarCantidadFisica({conteoId, productoId, cantidad, unidadId \| presentacionId})` | `LineaDeConteo` (guarda o **reemplaza** lo contado de ese producto) | `VALIDACION` (`campos.cantidad`, `unidadId`, `productoId`), `NO_ENCONTRADO` (conteo o producto), `CONTEO_FINALIZADO`, `CONVERSION_NO_CONFIGURADA`, `UNIDAD_INCOMPATIBLE` |
| `quitarCantidadFisica({conteoId, productoId})` | `{conteoId, productoId}` | `NO_ENCONTRADO`, `CONTEO_FINALIZADO` |
| `finalizarConteo(conteoId)` | `Conteo` (finalizado) | `VALIDACION` (`campos.conteo`: sin productos contados), `NO_ENCONTRADO`, `CONTEO_FINALIZADO` |

- `Conteo`: `{id, estado: 'en_curso'|'finalizado', iniciadoEn, finalizadoEn, nota, iniciadoPor: {id, nombre}, finalizadoPor, cantidadLineas, resumen: {productosContados, coinciden, faltantes, sobrantes}, lineas}` (las líneas, por nombre de producto). `ConteoResumen` es lo mismo **sin** `lineas`.
- `LineaDeConteo`: `{id, producto: {id, nombre, activo}, cantidadFisica, unidad, presentacion, cantidadFisicaBase, unidadBase, existenciaDigital, diferencia, estado: 'coincide'|'faltante'|'sobrante', existenciaActual, cambioPosterior, contadoEn, contadoPor}`.
- **Comparación:** `diferencia = cantidadFisicaBase − existenciaDigital`, con decimales exactos y en la unidad base. `faltante`: se contó menos de lo que dice el sistema; `sobrante`: se contó más; `coincide`: igual.
- **`existenciaDigital` es la existencia al momento de contar** el producto y **no cambia** después; `existenciaActual` es la de hoy y `cambioPosterior` indica que difieren (hubo movimientos después). Si se vuelve a contar el producto, se guarda la existencia de ese momento.
- **Cantidad contada:** texto decimal; **puede ser 0** («no queda nada»), no negativa, máximo 1.000.000.000. Se indica **o** `unidadId` **o** `presentacionId`. Se convierte a la unidad base con la misma función central de conversión que las compras y las salidas (contar cero también valida la equivalencia); si no hay equivalencia, se rechaza.
- **Un conteo finalizado no se modifica:** registrar, quitar o finalizar de nuevo lanzan `CONTEO_FINALIZADO`. No se puede finalizar un conteo sin productos contados. Se puede contar solo una parte de los productos (conteo parcial). **No existe** editar ni eliminar un conteo.
- **`iniciarConteo` es idempotente:** la misma `claveIdempotencia` con la misma nota devuelve el conteo original (`repetido: true`); con otra nota lanza `OPERACION_DUPLICADA`.
- **`listarConteos`:** el más reciente primero; `estado` = `'en_curso'` o `'finalizado'`; `desde`/`hasta` (`'AAAA-MM-DD'`, inclusivos) se cuentan por el **día en que se inició el conteo**, en hora de Costa Rica; `productoId` devuelve los conteos que incluyen ese producto (así la diferencia de un producto queda consultable en los conteos posteriores).
- Reglas puras reutilizables: `src/nucleo/datos/conteos.js`. Pruebas de contrato reutilizables: `src/nucleo/datos/pruebasContratoConteos.js`.

## 3. Secciones previstas (se agregan al construir cada módulo)
_(Las versiones 2 a 11 ya están en las secciones 2.2 a 2.13; ver `ESTADO_V2.md` a `ESTADO_V11.md`.)_

| Versión | Sección | Operaciones |
|---|---|---|
| 3 | `unidades`, `presentaciones` y `conversiones` (hechas) | CRUD de cada una; `convertir(productoId, cantidad, origen, destino)` → `{cantidad, factor, conversionId, ...}` o error `ConversionNoConfigurada` |
| 4 | `inventario` (hecha) | `registrarMovimiento(entrada)`, `listarExistencias`, `obtenerExistencia`, `verificarConsistencia()`, `alCambiarInventario` (sección 2.6) |
| 5 | `compras` (hecha) | `registrarCompra`, `listarCompras`, `obtenerCompra` (ver 2.7) |
| 6 | `salidas`, `consumos` (hechas) | `registrarSalida`, `registrarConsumo`, `listarSalidas`, `listarConsumos`, `obtenerSalida`, `obtenerConsumo` (ver 2.8) |
| 7 | `movimientos` (hecha) | `listarMovimientos`, `obtenerMovimiento`, `consolidarMovimientos` (ver 2.9) |
| 8 | `gastos`, `costos` (hechas) | `registrarGasto`, `listarGastos`, `obtenerGasto`, `listarCostosPorProducto`, `historialCostosAdquisicion(productoId)`, `editarCostoConsumo` (ver 2.10). Costo promedio BLOQUEADO |
| 9–10 | `reportes` (hechas) | V9: `inventarioAlCierre`, `resumenMovimientos`, `comprasMensuales` (2.11); V10: `gastosMensuales`, `consumoMensual`, `costosMensuales`, `costosDelAnio` (2.12). Promedio mensual: solo vista preliminar, no es del contrato |
| 11 | `conteos` (V11 hecha) | `iniciarConteo`, `listarConteos`, `obtenerConteo`, `registrarCantidadFisica`, `quitarCantidadFisica`, `finalizarConteo` (ver 2.13) |
| 12 | `ajustes` | `confirmarAjuste({conteoLineaId, motivo, claveIdempotencia})`, `anularMovimiento({movimientoId, motivo})` |
| 13 | `desinfecciones` | `registrar`, `marcarDesinfectada({id, cantidad})`, `listar` |
| 14–15 | `platillos`, `recetas` | CRUD, `estandarizar`, `calcular(recetaId, comensales)` |
| 17 | `importaciones` | `validarArchivo`, `confirmarImportacion` |
| 18 | `usuarios`, `permisos` | administración de usuarios y permisos |

## 4. `registrarMovimiento`: la única forma de cambiar existencias
Toda compra, ingreso, salida, consumo, ajuste y anulación pasa por esta operación. Ninguna
otra operación modifica existencias.

**Entrada:** `{ productoId, tipo: 'ingreso'|'salida'|'ajuste', subtipo, cantidad, unidadId | presentacionId, sentido (solo ajustes), referenciaTipo, referenciaId, nota, claveIdempotencia }`
(Detalle de la V4 en la sección 2.6.)

**Debe ejecutar todo en una sola transacción:**
1. Validar producto existente, activo y completo (con unidad base).
2. Convertir la cantidad a la unidad base (error si no hay conversión configurada).
3. Si es salida: verificar existencia suficiente; si no alcanza, **rechazar sin cambiar nada** (`VALIDACION` con la cantidad disponible).
4. Insertar el movimiento (con cantidad original, unidad original, factor aplicado, cantidad base, usuario y hora del servidor).
5. Actualizar la existencia del producto.

**Garantías exigidas a la base:**
- Atomicidad: si algo falla no queda nada parcial.
- Idempotencia: la misma `claveIdempotencia` devuelve el resultado original sin duplicar.
- Concurrencia: dos operaciones simultáneas sobre el mismo producto no se pisan.
- Los movimientos no se editan ni se borran (restricción en la base).
- Una salida mayor a la existencia **siempre** se rechaza; nunca se convierte en ajuste, compra o ingreso.
- El estado de la interfaz nunca es la fuente oficial de la existencia.

## 5. Seguridad y permisos
- Los permisos se verifican en la capa confiable, no solo ocultando botones.
- Cada versión registra los permisos que necesita en su ESTADO (por ejemplo `productos.crear`);
  la Versión 18 los consolida en roles. Mientras tanto, todo usuario autenticado tiene acceso completo.
- Nunca poner claves secretas en variables `VITE_*` (quedan visibles en el navegador).
