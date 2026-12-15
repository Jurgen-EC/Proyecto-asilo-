// PRUEBAS DE CONTRATO DE LOS CONTEOS FÍSICOS Y LA CONCILIACIÓN (Versión 11)
// Cualquier adaptador (demo o de la base real) debe pasarlas.
import { describe, it, expect, vi, afterEach } from 'vitest';

export function ejecutarPruebasContratoConteos(nombre, crearAdaptador, credenciales) {
  describe(`Contrato de conteos físicos (conciliación): ${nombre}`, () => {
    afterEach(() => { vi.useRealTimers(); });
    let n = 0;

    async function conSesion() {
      const a = crearAdaptador();
      await a.autenticacion.iniciarSesion(credenciales.correo, credenciales.clave);
      const unidades = await a.unidades.listarUnidades({ estado: 'todas' });
      const un = Object.fromEntries(unidades.map((u) => [u.abreviatura, u.id]));
      const producto = (nombreProducto, unidad = 'kg') => a.productos.crearProducto({ nombre: nombreProducto, unidadBaseId: un[unidad] });
      const movimiento = (p, extra) => a.inventario.registrarMovimiento({ productoId: p.id, unidadId: p.unidadBaseId, claveIdempotencia: `mov-${++n}`, ...extra });
      const ingreso = (p, cantidad) => movimiento(p, { tipo: 'ingreso', subtipo: 'compra', cantidad });
      const salida = (p, cantidad) => a.salidas.registrarSalida({ productoId: p.id, unidadId: p.unidadBaseId, cantidad, motivo: 'Donación', claveIdempotencia: `sal-${++n}` });
      const iniciar = async (nota) => (await a.conteos.iniciarConteo({ nota, claveIdempotencia: `conteo-${++n}` })).conteo;
      // Cuenta un producto en su unidad base (o en lo que se indique).
      const contar = (conteo, p, cantidad, extra = {}) => a.conteos.registrarCantidadFisica({
        conteoId: conteo.id, productoId: p.id, cantidad, ...(extra.presentacionId ? {} : { unidadId: p.unidadBaseId }), ...extra,
      });
      return { a, c: a.conteos, un, producto, ingreso, salida, iniciar, contar };
    }
    const congelarReloj = () => vi.useFakeTimers({ toFake: ['Date'] });
    const enFecha = (iso) => vi.setSystemTime(new Date(iso));
    const estadoDelInventario = async (a, productos) => ({
      movimientos: (await a.movimientos.listarMovimientos({ tamanoPagina: 100 })).total,
      existencias: await Promise.all(productos.map(async (p) => (await a.inventario.obtenerExistencia(p.id)).cantidadBase)),
    });

    it('exige sesión en todas las operaciones', async () => {
      const a = crearAdaptador();
      for (const llamar of [
        () => a.conteos.iniciarConteo({ claveIdempotencia: 'k' }),
        () => a.conteos.listarConteos(),
        () => a.conteos.obtenerConteo('x'),
        () => a.conteos.registrarCantidadFisica({ conteoId: 'x', productoId: 'y', cantidad: '1', unidadId: 'z' }),
        () => a.conteos.quitarCantidadFisica({ conteoId: 'x', productoId: 'y' }),
        () => a.conteos.finalizarConteo('x'),
      ]) await expect(llamar()).rejects.toMatchObject({ codigo: 'SIN_SESION' });
    });

    it('no ofrece editar ni borrar un conteo', async () => {
      const { c } = await conSesion();
      for (const op of ['editarConteo', 'eliminarConteo', 'borrarConteo', 'reabrirConteo', 'ajustarConteo']) expect(c[op]).toBeUndefined();
    });

    describe('iniciar un conteo', () => {
      it('crea un conteo en curso, vacío, con quien lo inició, la hora y la nota sin espacios sobrantes', async () => {
        const { c } = await conSesion();
        const { conteo, repetido } = await c.iniciarConteo({ nota: '  Conteo de la bodega  ', claveIdempotencia: 'k-1' });
        expect(repetido).toBe(false);
        expect(conteo).toMatchObject({
          id: expect.any(String), estado: 'en_curso', finalizadoEn: null, finalizadoPor: null, nota: 'Conteo de la bodega',
          iniciadoPor: { id: expect.any(String) }, cantidadLineas: 0, lineas: [], resumen: { productosContados: 0, coinciden: 0, faltantes: 0, sobrantes: 0 },
        });
        expect(Number.isNaN(Date.parse(conteo.iniciadoEn))).toBe(false);
        expect(await c.obtenerConteo(conteo.id)).toEqual(conteo);
      });

      it('la nota es opcional', async () => {
        const { c } = await conSesion();
        expect((await c.iniciarConteo({ claveIdempotencia: 'k-1' })).conteo.nota).toBeNull();
        expect((await c.iniciarConteo({ nota: '   ', claveIdempotencia: 'k-2' })).conteo.nota).toBeNull();
      });

      it('valida la clave y la nota (VALIDACION con mensaje por campo)', async () => {
        const { c } = await conSesion();
        await expect(c.iniciarConteo({})).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { claveIdempotencia: expect.any(String) } });
        await expect(c.iniciarConteo()).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { claveIdempotencia: expect.any(String) } });
        await expect(c.iniciarConteo({ claveIdempotencia: 'k', nota: 'x'.repeat(501) })).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { nota: expect.any(String) } });
        await expect(c.iniciarConteo({ claveIdempotencia: 'k', nota: 42 })).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { nota: expect.any(String) } });
        expect((await c.listarConteos()).total).toBe(0);
      });

      it('reenviar el mismo inicio no duplica el conteo; la misma clave con otra nota se rechaza', async () => {
        const { c } = await conSesion();
        const primero = await c.iniciarConteo({ nota: 'A', claveIdempotencia: 'k-1' });
        const segundo = await c.iniciarConteo({ nota: 'A', claveIdempotencia: 'k-1' });
        expect(segundo.repetido).toBe(true);
        expect(segundo.conteo.id).toBe(primero.conteo.id);
        expect((await c.listarConteos()).total).toBe(1);
        await expect(c.iniciarConteo({ nota: 'B', claveIdempotencia: 'k-1' })).rejects.toMatchObject({ codigo: 'OPERACION_DUPLICADA' });
      });
    });

    describe('registrar lo contado y compararlo con la existencia digital', () => {
      it('un faltante: se contó menos de lo que dice el sistema', async () => {
        const { c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); await ingreso(papa, '10');
        const conteo = await iniciar();
        const linea = await contar(conteo, papa, '8');
        expect(linea).toMatchObject({
          id: expect.any(String), producto: { id: papa.id, nombre: 'Papa', activo: true }, cantidadFisica: '8', unidad: { abreviatura: 'kg' }, presentacion: null,
          cantidadFisicaBase: '8', unidadBase: { abreviatura: 'kg' }, existenciaDigital: '10', diferencia: '-2', estado: 'faltante',
          existenciaActual: '10', cambioPosterior: false, contadoPor: { id: expect.any(String) },
        });
        expect(Number.isNaN(Date.parse(linea.contadoEn))).toBe(false);
        expect((await c.obtenerConteo(conteo.id)).lineas).toEqual([linea]);
      });

      it('un sobrante y un conteo que coincide', async () => {
        const { producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); const arroz = await producto('Arroz');
        await ingreso(papa, '10'); await ingreso(arroz, '5');
        const conteo = await iniciar();
        expect(await contar(conteo, papa, '12')).toMatchObject({ diferencia: '2', estado: 'sobrante' });
        expect(await contar(conteo, arroz, '5')).toMatchObject({ diferencia: '0', estado: 'coincide' });
      });

      it('la diferencia es exacta con decimales (0,3 − 0,1 no da 0,19999…)', async () => {
        const { producto, ingreso, iniciar, contar } = await conSesion();
        const harina = await producto('Harina'); await ingreso(harina, '0.3');
        const conteo = await iniciar();
        expect(await contar(conteo, harina, '0.1')).toMatchObject({ existenciaDigital: '0.3', cantidadFisicaBase: '0.1', diferencia: '-0.2', estado: 'faltante' });
      });

      it('se puede contar en una presentación: se pasa a la unidad base (2 cajas de 12 = 24 unidades)', async () => {
        const { a, un, producto, ingreso, iniciar, contar } = await conSesion();
        const huevos = await producto('Huevos', 'u'); await ingreso(huevos, '30');
        const caja = await a.presentaciones.crearPresentacion(huevos.id, { nombre: 'Caja', unidadId: un.u, cantidadContenida: '12' });
        const conteo = await iniciar();
        const linea = await contar(conteo, huevos, '2', { presentacionId: caja.id });
        expect(linea).toMatchObject({
          cantidadFisica: '2', presentacion: { id: caja.id, nombre: 'Caja' }, cantidadFisicaBase: '24', unidadBase: { abreviatura: 'u' },
          existenciaDigital: '30', diferencia: '-6', estado: 'faltante',
        });
      });

      it('se puede contar en otra unidad con equivalencia (1.500 g de un producto en kg = 1,5 kg)', async () => {
        const { un, producto, ingreso, iniciar, contar } = await conSesion();
        const arroz = await producto('Arroz'); await ingreso(arroz, '2');
        const conteo = await iniciar();
        expect(await contar(conteo, arroz, '1500', { unidadId: un.g })).toMatchObject({
          cantidadFisica: '1500', unidad: { abreviatura: 'g' }, cantidadFisicaBase: '1.5', unidadBase: { abreviatura: 'kg' }, diferencia: '-0.5', estado: 'faltante',
        });
      });

      it('contar CERO es válido («no queda nada»): el conteo en cero de algo que el sistema dice que hay es un faltante', async () => {
        const { producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); const sal = await producto('Sal');
        await ingreso(papa, '4');
        const conteo = await iniciar();
        expect(await contar(conteo, papa, '0')).toMatchObject({ cantidadFisica: '0', cantidadFisicaBase: '0', existenciaDigital: '4', diferencia: '-4', estado: 'faltante' });
        expect(await contar(conteo, sal, '0')).toMatchObject({ cantidadFisicaBase: '0', existenciaDigital: '0', diferencia: '0', estado: 'coincide' });
      });

      it('valida lo que se escribe (VALIDACION con mensaje por campo)', async () => {
        const { c, un, producto, iniciar } = await conSesion();
        const papa = await producto('Papa');
        const conteo = await iniciar();
        const base = { conteoId: conteo.id, productoId: papa.id, cantidad: '1', unidadId: un.kg };
        const malos = [
          [{ cantidad: '' }, 'cantidad'], [{ cantidad: undefined }, 'cantidad'], [{ cantidad: 'abc' }, 'cantidad'], [{ cantidad: '-1' }, 'cantidad'],
          [{ cantidad: '2000000000' }, 'cantidad'], [{ unidadId: undefined }, 'unidadId'], [{ unidadId: un.kg, presentacionId: 'p' }, 'unidadId'],
          [{ productoId: '' }, 'productoId'], [{ conteoId: '' }, 'conteoId'],
        ];
        for (const [cambio, campo] of malos) {
          await expect(c.registrarCantidadFisica({ ...base, ...cambio })).rejects.toMatchObject({ codigo: expect.stringMatching(/VALIDACION|NO_ENCONTRADO/) });
        }
        for (const [cambio, campo] of malos.filter(([, campo]) => campo !== 'conteoId')) {
          await expect(c.registrarCantidadFisica({ ...base, ...cambio })).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { [campo]: expect.any(String) } });
        }
        expect((await c.obtenerConteo(conteo.id)).lineas).toEqual([]);
      });

      it('rechaza un conteo o un producto que no existen (NO_ENCONTRADO)', async () => {
        const { c, un, producto, iniciar } = await conSesion();
        const papa = await producto('Papa');
        const conteo = await iniciar();
        await expect(c.registrarCantidadFisica({ conteoId: 'no-existe', productoId: papa.id, cantidad: '1', unidadId: un.kg })).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
        await expect(c.registrarCantidadFisica({ conteoId: conteo.id, productoId: 'no-existe', cantidad: '1', unidadId: un.kg })).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
        await expect(c.obtenerConteo('no-existe')).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
      });

      it('una unidad sin equivalencia con la unidad base se rechaza, sin inventar una conversión', async () => {
        const { c, un, producto, iniciar } = await conSesion();
        const papa = await producto('Papa');
        const conteo = await iniciar();
        await expect(c.registrarCantidadFisica({ conteoId: conteo.id, productoId: papa.id, cantidad: '1', unidadId: un.l }))
          .rejects.toMatchObject({ codigo: expect.stringMatching(/CONVERSION_NO_CONFIGURADA|UNIDAD_INCOMPATIBLE/) });
        await expect(c.registrarCantidadFisica({ conteoId: conteo.id, productoId: papa.id, cantidad: '0', unidadId: un.l }))
          .rejects.toMatchObject({ codigo: expect.stringMatching(/CONVERSION_NO_CONFIGURADA|UNIDAD_INCOMPATIBLE/) }); // contar cero tampoco salta la regla
        expect((await c.obtenerConteo(conteo.id)).lineas).toEqual([]);
      });

      it('volver a contar el mismo producto en el mismo conteo REEMPLAZA lo anterior (una sola línea)', async () => {
        const { c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); await ingreso(papa, '10');
        const conteo = await iniciar();
        const primera = await contar(conteo, papa, '8');
        const segunda = await contar(conteo, papa, '10');
        expect(segunda.id).toBe(primera.id);
        expect(segunda).toMatchObject({ cantidadFisica: '10', diferencia: '0', estado: 'coincide' });
        const completo = await c.obtenerConteo(conteo.id);
        expect(completo.lineas).toHaveLength(1);
        expect(completo.resumen).toEqual({ productosContados: 1, coinciden: 1, faltantes: 0, sobrantes: 0 });
      });

      it('se puede contar solo una parte de los productos (conteo parcial)', async () => {
        const { c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); const arroz = await producto('Arroz'); const sal = await producto('Sal');
        for (const p of [papa, arroz, sal]) await ingreso(p, '5');
        const conteo = await iniciar();
        await contar(conteo, arroz, '5');
        const completo = await c.obtenerConteo(conteo.id);
        expect(completo.lineas.map((l) => l.producto.nombre)).toEqual(['Arroz']);
        expect(completo).toMatchObject({ cantidadLineas: 1, resumen: { productosContados: 1 } });
      });

      it('el resumen cuenta cuántos coinciden, faltan y sobran; las líneas van por nombre de producto', async () => {
        const { c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); const arroz = await producto('Arroz'); const sal = await producto('Sal');
        for (const p of [papa, arroz, sal]) await ingreso(p, '10');
        const conteo = await iniciar();
        await contar(conteo, papa, '10'); await contar(conteo, sal, '3'); await contar(conteo, arroz, '14');
        const completo = await c.obtenerConteo(conteo.id);
        expect(completo.resumen).toEqual({ productosContados: 3, coinciden: 1, faltantes: 1, sobrantes: 1 });
        expect(completo.lineas.map((l) => [l.producto.nombre, l.estado])).toEqual([['Arroz', 'sobrante'], ['Papa', 'coincide'], ['Sal', 'faltante']]);
      });

      it('un producto desactivado con existencia también se puede contar', async () => {
        const { a, c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); await ingreso(papa, '3');
        await a.productos.cambiarEstadoProducto(papa.id, false);
        const conteo = await iniciar();
        expect(await contar(conteo, papa, '3')).toMatchObject({ producto: { activo: false }, estado: 'coincide' });
        expect((await c.obtenerConteo(conteo.id)).lineas).toHaveLength(1);
      });

      it('quitar lo contado de un producto corrige un error; quitar algo que no se contó lanza NO_ENCONTRADO', async () => {
        const { c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); const arroz = await producto('Arroz');
        await ingreso(papa, '3'); await ingreso(arroz, '3');
        const conteo = await iniciar();
        await contar(conteo, papa, '3'); await contar(conteo, arroz, '1');
        expect(await c.quitarCantidadFisica({ conteoId: conteo.id, productoId: arroz.id })).toEqual({ conteoId: conteo.id, productoId: arroz.id });
        const completo = await c.obtenerConteo(conteo.id);
        expect(completo.lineas.map((l) => l.producto.nombre)).toEqual(['Papa']);
        expect(completo.resumen).toMatchObject({ productosContados: 1, faltantes: 0 });
        await expect(c.quitarCantidadFisica({ conteoId: conteo.id, productoId: arroz.id })).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
        await expect(c.quitarCantidadFisica({ conteoId: 'no-existe', productoId: papa.id })).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
      });
    });

    describe('contar NO modifica el inventario', () => {
      it('ni al registrar, ni al quitar, ni al finalizar se crean movimientos ni cambian las existencias', async () => {
        const { a, c, producto, ingreso, salida, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); const arroz = await producto('Arroz');
        await ingreso(papa, '10'); await ingreso(arroz, '6'); await salida(papa, '2');
        const antes = await estadoDelInventario(a, [papa, arroz]);
        const conteo = await iniciar('Revisión');
        await contar(conteo, papa, '3'); await contar(conteo, arroz, '9'); await contar(conteo, arroz, '0');
        await c.quitarCantidadFisica({ conteoId: conteo.id, productoId: arroz.id });
        await c.obtenerConteo(conteo.id); await c.listarConteos();
        await c.finalizarConteo(conteo.id);
        expect(await estadoDelInventario(a, [papa, arroz])).toEqual(antes);
        expect(antes.existencias).toEqual(['8', '6']);
        expect(await a.inventario.verificarConsistencia()).toMatchObject({ consistente: true });
      });
    });

    describe('la existencia digital se guarda al contar', () => {
      it('si hay movimientos DESPUÉS de contar, la comparación conserva lo que valía al contar y avisa del cambio', async () => {
        const { c, producto, ingreso, salida, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); await ingreso(papa, '10');
        const conteo = await iniciar();
        await contar(conteo, papa, '10');
        await salida(papa, '4'); // después de contar
        const [linea] = (await c.obtenerConteo(conteo.id)).lineas;
        expect(linea).toMatchObject({ existenciaDigital: '10', diferencia: '0', estado: 'coincide', existenciaActual: '6', cambioPosterior: true });
        await c.finalizarConteo(conteo.id);
        await ingreso(papa, '20');
        const [final] = (await c.obtenerConteo(conteo.id)).lineas;
        expect(final).toMatchObject({ existenciaDigital: '10', estado: 'coincide', existenciaActual: '26', cambioPosterior: true });
      });

      it('si se vuelve a contar, se guarda la existencia digital de ese momento', async () => {
        const { producto, ingreso, salida, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); await ingreso(papa, '10');
        const conteo = await iniciar();
        expect(await contar(conteo, papa, '10')).toMatchObject({ existenciaDigital: '10', estado: 'coincide' });
        await salida(papa, '4');
        expect(await contar(conteo, papa, '6')).toMatchObject({ existenciaDigital: '6', diferencia: '0', estado: 'coincide', cambioPosterior: false });
      });

      it('dos conteos del mismo producto son independientes', async () => {
        const { c, producto, ingreso, salida, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); await ingreso(papa, '10');
        const uno = await iniciar(); await contar(uno, papa, '9'); await c.finalizarConteo(uno.id);
        await salida(papa, '5');
        const dos = await iniciar(); await contar(dos, papa, '5');
        expect((await c.obtenerConteo(uno.id)).lineas[0]).toMatchObject({ existenciaDigital: '10', diferencia: '-1', estado: 'faltante' });
        expect((await c.obtenerConteo(dos.id)).lineas[0]).toMatchObject({ existenciaDigital: '5', diferencia: '0', estado: 'coincide' });
      });
    });

    describe('finalizar un conteo', () => {
      it('exige al menos un producto contado (VALIDACION) y el conteo sigue en curso', async () => {
        const { c, iniciar } = await conSesion();
        const conteo = await iniciar();
        await expect(c.finalizarConteo(conteo.id)).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { conteo: expect.any(String) } });
        expect((await c.obtenerConteo(conteo.id)).estado).toBe('en_curso');
        await expect(c.finalizarConteo('no-existe')).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
      });

      it('lo deja finalizado, con quién y cuándo, y con el resumen de la comparación', async () => {
        const { c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); await ingreso(papa, '10');
        const conteo = await iniciar();
        await contar(conteo, papa, '7');
        const final = await c.finalizarConteo(conteo.id);
        expect(final).toMatchObject({
          id: conteo.id, estado: 'finalizado', finalizadoPor: { id: expect.any(String) }, cantidadLineas: 1,
          resumen: { productosContados: 1, coinciden: 0, faltantes: 1, sobrantes: 0 },
        });
        expect(Number.isNaN(Date.parse(final.finalizadoEn))).toBe(false);
        expect(final.lineas[0]).toMatchObject({ diferencia: '-3', estado: 'faltante' });
      });

      it('un conteo finalizado NO se puede modificar: ni registrar, ni quitar, ni finalizar otra vez (CONTEO_FINALIZADO)', async () => {
        const { c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); const arroz = await producto('Arroz');
        await ingreso(papa, '10'); await ingreso(arroz, '4');
        const conteo = await iniciar();
        await contar(conteo, papa, '9');
        const final = await c.finalizarConteo(conteo.id);
        await expect(contar(conteo, arroz, '4')).rejects.toMatchObject({ codigo: 'CONTEO_FINALIZADO' });
        await expect(contar(conteo, papa, '10')).rejects.toMatchObject({ codigo: 'CONTEO_FINALIZADO' });
        await expect(c.quitarCantidadFisica({ conteoId: conteo.id, productoId: papa.id })).rejects.toMatchObject({ codigo: 'CONTEO_FINALIZADO' });
        await expect(c.finalizarConteo(conteo.id)).rejects.toMatchObject({ codigo: 'CONTEO_FINALIZADO' });
        expect(await c.obtenerConteo(conteo.id)).toEqual(final);
      });
    });

    describe('historial de conteos', () => {
      it('lista del más reciente al más antiguo, con su resumen y sin las líneas', async () => {
        const { c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); await ingreso(papa, '10');
        congelarReloj();
        enFecha('2026-03-05T18:00:00Z'); const primero = await iniciar('Primero'); await contar(primero, papa, '10');
        enFecha('2026-03-06T18:00:00Z'); const segundo = await iniciar('Segundo');
        enFecha('2026-03-07T18:00:00Z'); const tercero = await iniciar('Tercero'); await contar(tercero, papa, '9');
        const r = await c.listarConteos();
        expect(r.items.map((x) => x.nota)).toEqual(['Tercero', 'Segundo', 'Primero']);
        expect(r.items[0]).toMatchObject({ estado: 'en_curso', cantidadLineas: 1, resumen: { faltantes: 1 } });
        expect(r.items[0]).not.toHaveProperty('lineas');
        expect(r).toMatchObject({ total: 3, pagina: 1, totalPaginas: 1 });
        expect(segundo.id).not.toBe(primero.id);
      });

      it('filtra por estado y por producto', async () => {
        const { c, producto, ingreso, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); const arroz = await producto('Arroz');
        await ingreso(papa, '5'); await ingreso(arroz, '5');
        const a1 = await iniciar('Con papa'); await contar(a1, papa, '5'); await c.finalizarConteo(a1.id);
        const a2 = await iniciar('Con arroz'); await contar(a2, arroz, '5');
        await iniciar('Vacío');
        expect((await c.listarConteos({ estado: 'finalizado' })).items.map((x) => x.nota)).toEqual(['Con papa']);
        expect((await c.listarConteos({ estado: 'en_curso' })).total).toBe(2);
        expect((await c.listarConteos({ productoId: arroz.id })).items.map((x) => x.nota)).toEqual(['Con arroz']);
        expect((await c.listarConteos({ productoId: papa.id, estado: 'finalizado' })).total).toBe(1);
        await expect(c.listarConteos({ productoId: 'no-existe' })).rejects.toMatchObject({ codigo: 'NO_ENCONTRADO' });
      });

      it('filtra por fechas inclusivas contadas en hora de Costa Rica', async () => {
        const { c, iniciar } = await conSesion();
        congelarReloj();
        enFecha('2026-03-01T05:59:00Z'); await iniciar('A'); // 28/02 23:59 en Costa Rica
        enFecha('2026-03-01T06:00:00Z'); await iniciar('B'); // 01/03 00:00
        enFecha('2026-04-01T05:30:00Z'); await iniciar('C'); // 31/03 23:30
        enFecha('2026-04-01T06:00:00Z'); await iniciar('D'); // 01/04 00:00
        const notas = async (desde, hasta) => (await c.listarConteos({ desde, hasta })).items.map((x) => x.nota);
        expect(await notas('2026-03-01', '2026-03-31')).toEqual(['C', 'B']);
        expect(await notas('2026-03-31', '2026-03-31')).toEqual(['C']);
        expect(await notas('', '2026-02-28')).toEqual(['A']);
        expect(await notas('2026-04-01', '')).toEqual(['D']);
      });

      it('valida los filtros (VALIDACION con mensaje por campo) y pagina sin perder conteos', async () => {
        const { c, iniciar } = await conSesion();
        await expect(c.listarConteos({ estado: 'inventado' })).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { estado: expect.any(String) } });
        await expect(c.listarConteos({ desde: '2026-02-30' })).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { desde: expect.any(String) } });
        await expect(c.listarConteos({ desde: '2026-03-10', hasta: '2026-03-01' })).rejects.toMatchObject({ codigo: 'VALIDACION', campos: { hasta: expect.any(String) } });
        for (const nota of ['1', '2', '3', '4', '5']) await iniciar(nota);
        const p1 = await c.listarConteos({ tamanoPagina: 2, pagina: 1 });
        const p3 = await c.listarConteos({ tamanoPagina: 2, pagina: 3 });
        expect(p1).toMatchObject({ total: 5, totalPaginas: 3 });
        expect(p1.items).toHaveLength(2);
        expect(p3.items).toHaveLength(1);
        expect((await c.listarConteos({ tamanoPagina: 2, pagina: 99 })).pagina).toBe(3);
      });

      it('la diferencia de un conteo finalizado sigue consultable después, aunque el inventario cambie', async () => {
        const { c, producto, ingreso, salida, iniciar, contar } = await conSesion();
        const papa = await producto('Papa'); await ingreso(papa, '10');
        const conteo = await iniciar('Fin de mes'); await contar(conteo, papa, '7'); await c.finalizarConteo(conteo.id);
        await salida(papa, '3'); await ingreso(papa, '50');
        const [encontrado] = (await c.listarConteos({ productoId: papa.id, estado: 'finalizado' })).items;
        expect(encontrado.id).toBe(conteo.id);
        expect((await c.obtenerConteo(encontrado.id)).lineas[0]).toMatchObject({ existenciaDigital: '10', cantidadFisicaBase: '7', diferencia: '-3', estado: 'faltante' });
      });
    });
  });
}
