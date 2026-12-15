/**
 * CONTRATO DE LA CAPA DE DATOS
 * ----------------------------------------------------------------------------
 * Ninguna pantalla ni componente habla directamente con una base de datos.
 * Todo pasa por un "adaptador" que cumple este contrato. Hoy existe solo el
 * adaptador de demostración (adaptadorDemo.js). Cuando se defina la base de
 * datos real se escribe un adaptador nuevo y se registra en index.js; el resto
 * del sistema no cambia.
 *
 * Detalle completo (operaciones futuras, tablas, reglas): docs/CONTRATO_DATOS.md
 *
 * Forma de un adaptador:
 * {
 *   nombre: string,                 // 'demo', ...
 *   esDemo: boolean,                // true solo en el adaptador de demostración
 *   autenticacion: {
 *     iniciarSesion(correo, clave) -> Promise<Usuario>   // lanza ErrorDatos(CREDENCIALES_INVALIDAS)
 *     cerrarSesion()               -> Promise<void>
 *     obtenerSesion()              -> Promise<Usuario | null>
 *     alCambiarSesion(callback)    -> () => void          // devuelve la función para desuscribirse
 *   }
 * }
 *
 *   productos: {                    // Versión 2. Todas exigen sesión (SIN_SESION).
 *     crearProducto({ nombre, unidadBaseId })        -> Promise<Producto>   // VALIDACION (campos.nombre / campos.unidadBaseId) | NOMBRE_DUPLICADO
 *     editarProducto(id, { nombre, unidadBaseId? })  -> Promise<Producto>   // VALIDACION | NOMBRE_DUPLICADO | NO_ENCONTRADO
 *                                                    // Si no se envía unidadBaseId, la actual no cambia.
 *     obtenerProducto(id)                            -> Promise<Producto>   // NO_ENCONTRADO
 *     listarProductos({ busqueda, estado, pagina, tamanoPagina, soloCompletos })
 *                                                    -> Promise<{ items, total, pagina, tamanoPagina, totalPaginas }>
 *                                                    // estado: 'activos' (defecto) | 'inactivos' | 'todos'; orden por nombre
 *     cambiarEstadoProducto(id, activo: boolean)     -> Promise<Producto>   // NO_ENCONTRADO
 *   }                                 // No existe eliminarProducto: los productos nunca se borran, se desactivan.
 *
 *   unidades: {                     // Versión 3. Todas exigen sesión (SIN_SESION).
 *     crearUnidad({ nombre, abreviatura, dimension })        -> Promise<Unidad>   // VALIDACION (con campos)
 *     editarUnidad(id, { nombre, abreviatura, dimension })   -> Promise<Unidad>   // VALIDACION | NO_ENCONTRADO
 *     obtenerUnidad(id)                                      -> Promise<Unidad>   // NO_ENCONTRADO
 *     listarUnidades({ estado })                             -> Promise<Unidad[]> // estado: 'activas' (defecto) | 'inactivas' | 'todas'
 *     cambiarEstadoUnidad(id, activo: boolean)               -> Promise<Unidad>   // NO_ENCONTRADO | VALIDACION
 *   }                                 // No existe eliminarUnidad: las unidades nunca se borran, se desactivan.
 *
 *   presentaciones: {               // Versión 3. Todas exigen sesión (SIN_SESION).
 *     crearPresentacion(productoId, { nombre, unidadId, cantidadContenida })   -> Promise<Presentacion>  // NO_ENCONTRADO (producto) | VALIDACION (con campos)
 *     editarPresentacion(id, { nombre, unidadId, cantidadContenida })          -> Promise<Presentacion>  // NO_ENCONTRADO | VALIDACION
 *     obtenerPresentacion(id)                                                  -> Promise<Presentacion>  // NO_ENCONTRADO
 *     listarPresentaciones(productoId, { estado })                             -> Promise<Presentacion[]> // 'activas' (defecto) | 'inactivas' | 'todas'; NO_ENCONTRADO si no existe el producto
 *     cambiarEstadoPresentacion(id, activo: boolean)                           -> Promise<Presentacion>  // NO_ENCONTRADO | VALIDACION
 *   }                                 // No existe eliminarPresentacion: se desactivan.
 *
 *   conversiones: {                 // Versión 3. Todas exigen sesión (SIN_SESION).
 *     crearConversion({ productoId|null, unidadOrigenId, unidadDestinoId, factor })  -> Promise<Conversion>  // VALIDACION (con campos) | NO_ENCONTRADO (producto)
 *     cambiarFactorConversion(id, factor)    -> Promise<Conversion>   // crea una versión NUEVA y deja la anterior no vigente; VALIDACION | NO_ENCONTRADO
 *     retirarConversion(id)                  -> Promise<Conversion>   // la deja no vigente (no se borra); NO_ENCONTRADO | VALIDACION
 *     obtenerConversion(id)                  -> Promise<Conversion>   // NO_ENCONTRADO
 *     listarConversiones({ productoId = null, vigentes = true }) -> Promise<Conversion[]>  // productoId null = generales
 *     convertir(productoId, cantidad, origen, destino) -> Promise<{ cantidad, factor, conversionId, redondeado, presentacionOrigenId, presentacionDestinoId }>
 *         // origen/destino: id de unidad o { presentacionId }. Errores: CONVERSION_NO_CONFIGURADA (ConversionNoConfigurada),
 *         // UNIDAD_INCOMPATIBLE, VALIDACION, NO_ENCONTRADO. NUNCA asume una equivalencia.
 *   }
 *
 *   inventario: {                  // Versión 4. Todas exigen sesión (SIN_SESION). ÚNICA vía para cambiar existencias.
 *     registrarMovimiento({ productoId, tipo, subtipo, cantidad, unidadId | presentacionId, sentido?, referenciaTipo?, referenciaId?, nota?, claveIdempotencia })
 *         -> Promise<{ movimiento, existencia, repetido }>
 *         // UNA sola transacción: valida producto (existente, activo, completo) -> convierte a la unidad base (datos.conversiones.convertir)
 *         // -> si resta, verifica existencia suficiente -> inserta el movimiento -> actualiza la existencia. Si algo falla, no queda nada.
 *         // Idempotente: la misma claveIdempotencia devuelve el movimiento original (repetido: true). Fecha, hora y usuario los fija la capa de datos.
 *         // Errores: VALIDACION (con campos; una salida mayor a la existencia lleva campos.cantidad y `disponible`), NO_ENCONTRADO,
 *         // CONVERSION_NO_CONFIGURADA, UNIDAD_INCOMPATIBLE, OPERACION_DUPLICADA (clave reutilizada con otra operación)
 *     listarExistencias({ busqueda, estado, pagina, tamanoPagina })
 *         -> Promise<{ items: [{ productoId, nombre, activo, unidadBase: {id, nombre, abreviatura}, cantidadBase, actualizadoEn, sinExistencia }],
 *                      total, pagina, tamanoPagina, totalPaginas, incompletos }>   // solo productos COMPLETOS; `incompletos` = los que no aparecen
 *     obtenerExistencia(productoId) -> Promise<{ productoId, cantidadBase, unidadBase, actualizadoEn, sinExistencia }>   // NO_ENCONTRADO
 *     verificarConsistencia()       -> Promise<{ consistente, productosRevisados, movimientosRevisados, discrepancias[] }>
 *     alCambiarInventario(callback) -> () => void   // tiempo real: callback({ productoId, movimientoId }) tras cada movimiento aceptado
 *   }                                 // No existe editar ni eliminar movimientos: son inmutables. Se corrigen con movimientos nuevos (V12).
 *
 *   compras: {                     // Versión 5. Todas exigen sesión (SIN_SESION). Compra e ingreso son UNA sola operación.
 *     registrarCompra({ fechaCompra 'AAAA-MM-DD', nota?, lineas: [{ productoId, unidadId | presentacionId, cantidad, costoUnitario | costoTotal }], claveIdempotencia })
 *         -> Promise<{ compra: Compra (con lineas), repetido }>
 *         // UNA sola transacción: valida la compra -> por CADA línea ejecuta el mismo núcleo que registrarMovimiento (ingreso, subtipo 'compra',
 *         // referencia a la compra) -> guarda compra, líneas, movimientos y existencias. Si cualquier línea falla, NO queda nada guardado.
 *         // Idempotente: la misma claveIdempotencia devuelve la compra original (repetido: true); con otra compra distinta -> OPERACION_DUPLICADA.
 *         // Errores: VALIDACION (con campos: fechaCompra, nota, lineas, y por línea `lineas.N.productoId|unidadId|cantidad|costo`, N desde 0),
 *         // NO_ENCONTRADO, CONVERSION_NO_CONFIGURADA, UNIDAD_INCOMPATIBLE (estos con `linea` y campos de la línea), OPERACION_DUPLICADA
 *     listarCompras({ desde, hasta, productoId, pagina, tamanoPagina }) -> Promise<{ items: [{ ...Compra sin lineas, cantidadLineas, productos[] }], total, pagina, tamanoPagina, totalPaginas }>
 *         // desde/hasta 'AAAA-MM-DD' inclusivos; más reciente primero; VALIDACION si las fechas no son válidas; NO_ENCONTRADO si el producto no existe
 *     obtenerCompra(id) -> Promise<Compra con lineas enriquecidas (producto, unidad, presentacion, movimiento generado)>   // NO_ENCONTRADO
 *   }                                 // No existe editar ni eliminar compras: una compra confirmada no se edita (se corrige en la V12).
 *
 *   salidas: {                     // Versión 6. Todas exigen sesión (SIN_SESION). Una salida = UN producto y UN movimiento (tipo 'salida', subtipo 'salida_general').
 *     registrarSalida({ productoId, cantidad, unidadId | presentacionId, motivo, nota?, claveIdempotencia })
 *         -> Promise<{ salida: Salida, existencia, repetido }>
 *         // UNA sola transacción por el mismo núcleo que registrarMovimiento. Una salida mayor a la existencia se rechaza (VALIDACION con
 *         // campos.cantidad y `disponible`), no guarda nada y NUNCA se convierte en ajuste ni ingreso. Idempotente por claveIdempotencia.
 *         // Errores: VALIDACION (campos: productoId, cantidad, unidadId, motivo, nota), NO_ENCONTRADO, CONVERSION_NO_CONFIGURADA,
 *         // UNIDAD_INCOMPATIBLE, OPERACION_DUPLICADA (clave reutilizada con otra operación)
 *     listarSalidas({ desde, hasta, productoId, pagina, tamanoPagina }) -> Promise<{ items: Salida[], total, pagina, tamanoPagina, totalPaginas }>
 *         // desde/hasta 'AAAA-MM-DD' (día de registro en hora de Costa Rica), inclusivos; más reciente primero; solo salidas (nunca consumos)
 *     obtenerSalida(id) -> Promise<Salida>   // NO_ENCONTRADO
 *   }                                 // No existe editar ni eliminar salidas: se corrigen con movimientos nuevos (V12).
 *
 *   consumos: {                    // Versión 6. Misma forma que salidas, pero SIN motivo. Movimiento tipo 'salida', subtipo 'consumo'.
 *     registrarConsumo({ productoId, cantidad, unidadId | presentacionId, costoImporte?, nota?, claveIdempotencia }) -> Promise<{ consumo: Consumo, existencia, repetido }>
 *         // V8: `costoImporte` es OPCIONAL: un importe propio (mayor que cero, hasta 2 decimales), origen 'manual'. NO se deriva de ningún promedio.
 *         // Sin costo = null («sin costo registrado»), nunca 0. VALIDACION con campos.costoImporte si no es un importe válido.
 *     listarConsumos({ desde, hasta, productoId, pagina, tamanoPagina })  -> Promise<{ items: Consumo[], total, pagina, tamanoPagina, totalPaginas }>
 *     obtenerConsumo(id)                                                   -> Promise<Consumo>   // NO_ENCONTRADO
 *     editarCostoConsumo(id, { costoImporte })                              -> Promise<{ consumo: Consumo, cambiado }>   // V8
 *         // ÚNICO dato editable de un consumo (lo demás sigue inmutable). costoImporte vacío o null QUITA el costo. Cada cambio queda en el historial
 *         // `costoCambios` (el valor anterior no se pierde). Solo mientras el período no esté cerrado (hoy no existe el cierre: siempre se puede).
 *         // Errores: VALIDACION (campos.costoImporte), NO_ENCONTRADO. Si el valor es igual al actual no hace nada (cambiado: false).
 *   }
 *
 *   gastos: {                      // Versión 8. Todas exigen sesión (SIN_SESION). Un gasto es un importe con concepto; NO modifica compras ni costos.
 *     registrarGasto({ fechaGasto, concepto, importe, productoId?, compraId?, nota?, claveIdempotencia }) -> Promise<{ gasto: Gasto, repetido }>
 *         // Errores: VALIDACION (campos: fechaGasto, concepto, importe, productoId, compraId, nota, claveIdempotencia), OPERACION_DUPLICADA.
 *         // Idempotente por claveIdempotencia. Un gasto con compraId se identifica como RELACIONADO y NO se suma automáticamente a la compra.
 *     listarGastos({ desde, hasta, productoId, compraId, pagina, tamanoPagina }) -> Promise<{ items: Gasto[], total, pagina, tamanoPagina, totalPaginas }>
 *         // desde/hasta sobre fechaGasto ('AAAA-MM-DD', inclusivos); fecha más reciente primero. NO_ENCONTRADO si el producto o la compra no existen.
 *     obtenerGasto(id) -> Promise<Gasto>   // NO_ENCONTRADO
 *   }                                 // No existe editar ni eliminar gastos (el plan no los pide; una corrección queda pendiente).
 *
 *   costos: {                      // Versión 8. SOLO LECTURA. Costos de adquisición REALES. NO existe ninguna operación de costo promedio (BLOQUEADO).
 *     listarCostosPorProducto({ busqueda, estado, pagina, tamanoPagina })
 *         -> Promise<{ items: [{ productoId, nombre, activo, unidadBase, lineasDeCompra }], total, pagina, tamanoPagina, totalPaginas }>
 *     historialCostosAdquisicion(productoId, { desde, hasta, pagina, tamanoPagina })
 *         -> Promise<{ producto, items: [{ lineaId, compraId, fechaCompra, cantidad, unidad, presentacion, costoUnitario, costoTotal }], total, ... }>
 *         // Exactamente las líneas de compra registradas, tal como se registraron (sin promediar, sin costo por unidad base). NO_ENCONTRADO si no existe el producto.
 *   }
 *
 *   movimientos: {                 // Versión 7. SOLO LECTURA. Todas exigen sesión (SIN_SESION). Los movimientos son inmutables.
 *     listarMovimientos({ tipo, subtipo, desde, hasta, productoId, orden, pagina, tamanoPagina })
 *         -> Promise<{ items: MovimientoVista[], total, pagina, tamanoPagina, totalPaginas }>
 *         // tipo: 'ingreso' | 'salida' | 'ajuste'; subtipo: 'compra' | 'inventario_inicial' | 'salida_general' | 'consumo' | 'ajuste_conteo' | 'anulacion'
 *         // (un subtipo sin tipo deduce el tipo; un subtipo que no corresponde al tipo -> VALIDACION campos.subtipo).
 *         // desde/hasta 'AAAA-MM-DD' inclusivos, contados en hora de Costa Rica; orden: 'reciente' (defecto) | 'antiguo'; 20 por página (hasta 100).
 *         // Errores: VALIDACION (campos: tipo, subtipo, desde, hasta), NO_ENCONTRADO (el producto no existe; un producto inactivo SÍ se puede consultar)
 *     obtenerMovimiento(id) -> Promise<MovimientoDetalle>   // NO_ENCONTRADO
 *     consolidarMovimientos({ desde, hasta, productoId })
 *         -> Promise<{ desde, hasta, filas: [{ producto: {id, nombre}, unidadBase, entradas, salidas, salidasGenerales, consumos, diferencia, ajustes,
 *                                               cantidadEntradas, cantidadSalidas, cantidadAjustes }], totalMovimientos }>
 *         // Cantidades en la unidad base del producto (texto decimal). entradas = ingresos; salidas = salidas generales + consumos (con sus subtotales);
 *         // diferencia = entradas - salidas; ajustes = suma con signo de los ajustes (NO cuentan como entradas ni salidas).
 *         // Solo productos con movimientos en el período, ordenados por nombre. Errores: VALIDACION (desde, hasta), NO_ENCONTRADO
 *   }                                 // No existe editar ni eliminar movimientos.
 *
 *   reportes: {                    // Versión 9. SOLO LECTURA. Todas exigen sesión (SIN_SESION). Reflejan solo operaciones confirmadas.
 *     inventarioAlCierre({ mes })  -> Promise<{ mes, desde, hasta, cierre, filas: [{ producto: {id, nombre, activo}, unidadBase, existencia, cantidadMovimientos }], totalProductos }>
 *         // mes = 'AAAA-MM' (VALIDACION campos.mes si falta o no es válido). Existencia de cada producto al ÚLTIMO DÍA del mes, calculada desde los movimientos
 *         // (hora de Costa Rica). En la unidad base. Incluye los productos con algún movimiento hasta esa fecha (la existencia puede ser 0). Orden por nombre.
 *     resumenMovimientos({ mes })  -> Promise<{ mes, desde, hasta, filas: [{ producto, unidadBase, saldoInicial, ingresos, salidas, salidasGenerales, consumos, ajustes,
 *                                                saldoFinal, cantidadIngresos, cantidadSalidas, cantidadAjustes }], totalMovimientos }>
 *         // saldoInicial + ingresos - salidas + ajustes = saldoFinal (siempre). saldoInicial = existencia al cierre del mes anterior. Incluye un producto si tuvo
 *         // movimientos en el mes o empezó con saldo distinto de cero. Los ajustes NO cuentan como ingresos ni como salidas.
 *     comprasMensuales({ mes })    -> Promise<{ mes, desde, hasta, grupos: [{ producto, unidadBase, lineas: [{ lineaId, compraId, fechaCompra, cantidad, unidad, presentacion,
 *                                                costoUnitario, costoTotal, cantidadBase }], subtotalCosto, subtotalCantidadBase, cantidadLineas }],
 *                                                totalGeneral, cantidadCompras, cantidadLineas }>
 *         // El mes se cuenta por la fecha de la COMPRA (fechaCompra). Costos tal como se registraron (sin promediar). totalGeneral = suma de los subtotales.
 *   }                                // No existe exportar ni modificar: los reportes solo se consultan.
 *   // Versión 10 (solo lectura, misma sección `reportes`): gastos, consumo y costos totales. Ninguna cifra es oficial.
 *     gastosMensuales({ mes })     -> Promise<{ mes, desde, hasta, grupos: [{ concepto, gastos: Gasto[], subtotal, cantidadGastos, relacionados: { cantidad, total } }],
 *                                                totalGeneral, cantidadGastos, relacionados: { cantidad, total } }>
 *         // El mes se cuenta por la fecha del GASTO (fechaGasto). Agrupado por concepto (sin distinguir mayúsculas ni tildes); orden por concepto. Cada gasto aparece UNA
 *         // sola vez. Los gastos con compra relacionada se señalan (relacionadoConCompra) y NO cambian el total de la compra. totalGeneral = suma de los subtotales.
 *     consumoMensual({ mes })      -> Promise<{ mes, desde, hasta, grupos: [{ producto, unidadBase, consumos: [{ id, movimientoId, fechaRegistro, cantidad, unidad, presentacion,
 *                                                cantidadBase, costoImporte, costoOrigen, nota }], subtotalCantidadBase, costosRegistrados, cantidadConsumos, consumosSinCosto }],
 *                                                totalCostosRegistrados, cantidadConsumos, consumosSinCosto }>
 *         // El mes se cuenta por el DÍA de registro del consumo (hora de Costa Rica). Los costos son los registrados MANUALMENTE (costoOrigen 'manual'); un consumo sin costo
 *         // es un valor FALTANTE (costoImporte null, se cuenta en consumosSinCosto), nunca 0. Los costos registrados van aparte de las cantidades.
 *     costosMensuales({ mes })     -> Promise<{ mes, desde, hasta, componentes: { compras: { total, cantidadCompras, cantidadLineas },
 *                                                gastos: { total, cantidadGastos, relacionados: { cantidad, total } },
 *                                                consumo: { total, cantidadConsumos, consumosSinCosto } }, totalPreliminar, sinRegistros }>
 *         // Tres componentes SEPARADOS (compras, gastos y costos de consumo no son intercambiables). `totalPreliminar` = su suma y NUNCA es una cifra oficial (componentes por
 *         // confirmar: el hogar no definió qué categorías forman el total ni cómo se valora el consumo). `sinRegistros`: no hay compras, gastos ni consumos en el mes.
 *     costosDelAnio({ anio })      -> Promise<{ anio, meses: [{ mes, compras, gastos, consumo, totalPreliminar, sinRegistros }], mesesConRegistros, mesesSinRegistros }>
 *         // anio = 'AAAA' (VALIDACION campos.anio). Los meses del año que ya empezaron (hora de Costa Rica): los 12 si el año terminó, hasta el mes actual si está en curso, ninguno
 *         // si todavía no empezó. Los meses sin registros se incluyen y se marcan (sinRegistros). Cada mes coincide con costosMensuales. SOLO LECTURA: no hay ninguna operación de promedio.
 *
 *   conteos: {                     // Versión 11. Conciliación: conteo físico contra existencia digital. Todas exigen sesión (SIN_SESION).
 *     // REGLA CENTRAL: CONTAR NO MODIFICA EL INVENTARIO. Ninguna operación de esta sección crea movimientos ni cambia existencias.
 *     iniciarConteo({ nota, claveIdempotencia })  -> Promise<{ conteo: Conteo, repetido }>   // VALIDACION | OPERACION_DUPLICADA (la clave se reutilizó con otra nota)
 *     listarConteos({ estado, desde, hasta, productoId, pagina, tamanoPagina }) -> Promise<{ items: ConteoResumen[], total, pagina, tamanoPagina, totalPaginas }>
 *         // estado: 'en_curso' | 'finalizado'; desde/hasta ('AAAA-MM-DD', inclusivos, hora de Costa Rica) según el día en que se inició; productoId: los conteos que lo incluyen.
 *         // Más reciente primero. Errores: VALIDACION (campos: estado, desde, hasta), NO_ENCONTRADO (producto)
 *     obtenerConteo(id)                           -> Promise<Conteo>                           // NO_ENCONTRADO
 *     registrarCantidadFisica({ conteoId, productoId, cantidad, unidadId | presentacionId })
 *                                                 -> Promise<LineaDeConteo>                    // guarda o REEMPLAZA lo contado de ese producto
 *         // La cantidad puede ser 0 («no queda nada»). Se pasa a la unidad base del producto con la función de conversión y se guarda la existencia digital
 *         // AL MOMENTO DE CONTAR. Errores: VALIDACION (campos), NO_ENCONTRADO (conteo o producto), CONTEO_FINALIZADO, CONVERSION_NO_CONFIGURADA, UNIDAD_INCOMPATIBLE
 *     quitarCantidadFisica({ conteoId, productoId }) -> Promise<{ conteoId, productoId }>     // NO_ENCONTRADO | CONTEO_FINALIZADO
 *     finalizarConteo(conteoId)                   -> Promise<Conteo>                           // VALIDACION (sin productos contados) | NO_ENCONTRADO | CONTEO_FINALIZADO
 *   }                                 // No existe editar ni eliminar un conteo finalizado: un conteo finalizado no se modifica.
 *
 * Usuario:  { id: string, correo: string, nombre: string }
 * Conteo:   { id, estado: 'en_curso'|'finalizado', iniciadoEn, finalizadoEn, nota, iniciadoPor: {id, nombre}, finalizadoPor, cantidadLineas,
 *             resumen: { productosContados, coinciden, faltantes, sobrantes }, lineas: LineaDeConteo[] (por nombre de producto) }
 * ConteoResumen: Conteo sin `lineas`.
 * LineaDeConteo: { id, producto: {id, nombre, activo}, cantidadFisica, unidad, presentacion, cantidadFisicaBase, unidadBase,
 *                  existenciaDigital (al contar), diferencia (contado − digital), estado: 'coincide'|'faltante'|'sobrante',
 *                  existenciaActual, cambioPosterior (hubo movimientos después de contar), contadoEn, contadoPor }
 * MovimientoVista: { id, fechaHora (ISO), tipo, subtipo, sentido, producto: {id, nombre}, cantidadOriginal (texto), unidad: {id, nombre, abreviatura} | null,
 *                    presentacion: {id, nombre} | null, cantidadBase, unidadBase, referencia: { tipo: 'compra'|'salida'|'consumo', id } | null,
 *                    usuario: { id, nombre (null si no se conoce) }, nota }
 * MovimientoDetalle: MovimientoVista + { factorAplicado, conversionId, redondeado, existenciaAnterior, existenciaResultante,
 *                    origen: null | { tipo: 'compra', id, fechaCompra, nota } | { tipo: 'salida', id, motivo, nota } | { tipo: 'consumo', id, nota } }
 *                    (la clave de idempotencia nunca se expone)
 * Producto: { id, nombre, nombreNormalizado, activo, unidadBaseId (obligatoria desde la V3; null = INCOMPLETO),
 *             creadoEn, actualizadoEn (ISO), creadoPor (id del usuario) }
 * Reglas del catálogo (nombre 2-120, sin espacios sobrantes, único normalizado): ver productos.js
 * Unidad:   { id, nombre, abreviatura, dimension: 'masa'|'volumen'|'conteo', activo, sugerida,
 *             nombreNormalizado, abreviaturaNormalizada, creadoEn, actualizadoEn (ISO), creadoPor }
 * Reglas de las unidades (nombre y abreviatura únicos normalizados): ver unidades.js
 * Presentacion: { id, productoId, nombre, nombreNormalizado, unidadId, cantidadContenida (texto decimal > 0, hasta 4 decimales),
 *                 activo, creadoEn, actualizadoEn (ISO), creadoPor }.  Ejemplo: Caja = 12 unidades.
 * Reglas de las presentaciones (nombre único por producto, cantidad > 0): ver presentaciones.js
 * Compra:   { id, fechaCompra ('AAAA-MM-DD', elegida por el usuario, no futura), registradaEn (ISO, del servidor), usuarioId, nota, total (texto, 2 decimales) }
 * LineaCompra: { id, compraId, productoId, presentacionId (o null), cantidad, unidadId, costoUnitario, costoTotal (textos, 2 decimales), movimientoId }
 * Reglas de las compras (costos, fecha, validación por línea): ver compras.js
 * Salida:   { id, movimientoId, motivo, nota, fechaRegistro (ISO, del servidor), usuarioId, producto: {id, nombre}, cantidad (la ingresada, en su unidad
 *             o presentación), unidad, presentacion (o null), movimiento: { id, tipo, subtipo, cantidadBase, unidadBase, factorAplicado, conversionId,
 *             redondeado, fechaHora } }.  Consumo: igual pero SIN motivo.  Reglas puras: salidas.js
 * Consumo:  (como Salida, sin motivo) + costoImporte (texto con 2 decimales | null), costoOrigen ('manual' | null), costoActualizadoEn, costoCambios: [{ importeAnterior,
 *             importeNuevo, cambiadoEn, usuarioId }] (el más reciente primero).
 * Gasto:    { id, fechaGasto, concepto, importe (texto con 2 decimales), nota, usuarioId, registradoEn, producto: {id, nombre} | null,
 *             compra: {id, fechaCompra, total} | null, relacionadoConCompra }.  Reglas puras: gastos.js.  Costos: src/nucleo/costos (FormulaPendiente)
 * Conversion: { id, productoId (null = general), unidadOrigenId, unidadDestinoId, factor (1 origen = factor destino), vigente,
 *               sugerida, reemplazaId, reemplazadaPorId, creadoEn, creadoPor }.  Reglas y función de cálculo: conversiones.js
 * Movimiento: { id, productoId, tipo, subtipo, sentido (1 | -1), cantidadOriginal, unidadOriginalId, presentacionOriginalId (o null),
 *               factorAplicado, conversionId (o null), redondeado, cantidadBase, unidadBaseId, fechaHora (ISO, del servidor),
 *               usuarioId, claveIdempotencia, referenciaTipo, referenciaId, nota }.  Reglas puras: inventario.js
 *
 * Las versiones siguientes AGREGAN secciones al adaptador (productos, unidades,
 * movimientos, ...) sin cambiar las existentes. Ver docs/CONTRATO_DATOS.md.
 */

const SECCIONES_REQUERIDAS = {
  autenticacion: ['iniciarSesion', 'cerrarSesion', 'obtenerSesion', 'alCambiarSesion'],
  productos: ['crearProducto', 'editarProducto', 'obtenerProducto', 'listarProductos', 'cambiarEstadoProducto'],
  unidades: ['crearUnidad', 'editarUnidad', 'obtenerUnidad', 'listarUnidades', 'cambiarEstadoUnidad'],
  compras: ['registrarCompra', 'listarCompras', 'obtenerCompra'],
  salidas: ['registrarSalida', 'listarSalidas', 'obtenerSalida'],
  consumos: ['registrarConsumo', 'listarConsumos', 'obtenerConsumo', 'editarCostoConsumo'],
  gastos: ['registrarGasto', 'listarGastos', 'obtenerGasto'],
  costos: ['listarCostosPorProducto', 'historialCostosAdquisicion'],
  conversiones: ['crearConversion', 'cambiarFactorConversion', 'retirarConversion', 'obtenerConversion', 'listarConversiones', 'convertir'],
  presentaciones: ['crearPresentacion', 'editarPresentacion', 'obtenerPresentacion', 'listarPresentaciones', 'cambiarEstadoPresentacion'],
  inventario: ['registrarMovimiento', 'listarExistencias', 'obtenerExistencia', 'verificarConsistencia', 'alCambiarInventario'],
  movimientos: ['listarMovimientos', 'obtenerMovimiento', 'consolidarMovimientos'],
  reportes: ['inventarioAlCierre', 'resumenMovimientos', 'comprasMensuales', 'gastosMensuales', 'consumoMensual', 'costosMensuales', 'costosDelAnio'],
  conteos: ['iniciarConteo', 'listarConteos', 'obtenerConteo', 'registrarCantidadFisica', 'quitarCantidadFisica', 'finalizarConteo'],
};

export function validarAdaptador(adaptador) {
  if (!adaptador || typeof adaptador !== 'object') {
    throw new Error('El adaptador de datos no es válido.');
  }
  if (typeof adaptador.nombre !== 'string') {
    throw new Error('El adaptador de datos debe declarar su "nombre".');
  }
  if (typeof adaptador.esDemo !== 'boolean') {
    throw new Error('El adaptador de datos debe declarar si "esDemo" es verdadero o falso.');
  }
  for (const [seccion, metodos] of Object.entries(SECCIONES_REQUERIDAS)) {
    for (const metodo of metodos) {
      if (typeof adaptador[seccion]?.[metodo] !== 'function') {
        throw new Error(`El adaptador "${adaptador.nombre}" no implementa ${seccion}.${metodo}().`);
      }
    }
  }
  return adaptador;
}
