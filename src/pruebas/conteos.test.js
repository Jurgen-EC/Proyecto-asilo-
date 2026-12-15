import {
  validarInicioDeConteo, validarCantidadFisica, calcularDiferencia, resumenDeLineas, normalizarConsultaConteos, conteoCumpleFiltros,
  NOTA_CONTEO_MAX,
} from '../nucleo/datos/conteos.js';

const campos = (fn) => { try { fn(); } catch (e) { return e.campos; } return null; };

describe('validarInicioDeConteo', () => {
  it('limpia la nota y exige la clave', () => {
    expect(validarInicioDeConteo({ nota: '  hola  ', claveIdempotencia: ' k ' })).toEqual({ nota: 'hola', claveIdempotencia: 'k' });
    expect(validarInicioDeConteo({ claveIdempotencia: 'k' }).nota).toBeNull();
    expect(validarInicioDeConteo({ nota: '   ', claveIdempotencia: 'k' }).nota).toBeNull();
  });
  it('informa juntos los errores de cada campo', () => {
    expect(Object.keys(campos(() => validarInicioDeConteo({ nota: 'x'.repeat(NOTA_CONTEO_MAX + 1) }))).sort()).toEqual(['claveIdempotencia', 'nota']);
    expect(Object.keys(campos(() => validarInicioDeConteo()))).toEqual(['claveIdempotencia']);
    expect(Object.keys(campos(() => validarInicioDeConteo({ claveIdempotencia: 'k', nota: 3 })))).toEqual(['nota']);
  });
});

describe('validarCantidadFisica', () => {
  const base = { conteoId: 'c1', productoId: 'p1', cantidad: '2,5', unidadId: 'u1' };
  it('acepta coma o punto, y devuelve la cantidad como texto exacto', () => {
    expect(validarCantidadFisica(base)).toEqual({ conteoId: 'c1', productoId: 'p1', cantidad: '2.5', unidadId: 'u1', presentacionId: null });
    expect(validarCantidadFisica({ ...base, cantidad: 7, unidadId: undefined, presentacionId: 'pr1' })).toMatchObject({ cantidad: '7', unidadId: null, presentacionId: 'pr1' });
  });
  it('acepta el CERO (no queda nada) pero no negativos', () => {
    expect(validarCantidadFisica({ ...base, cantidad: '0' }).cantidad).toBe('0');
    expect(validarCantidadFisica({ ...base, cantidad: 0 }).cantidad).toBe('0');
    expect(campos(() => validarCantidadFisica({ ...base, cantidad: '-1' }))).toHaveProperty('cantidad');
  });
  it('rechaza lo vacío, lo que no es número y lo demasiado grande, y pide la unidad o la presentación (no las dos)', () => {
    for (const mala of ['', '  ', undefined, null, 'abc', '1,2,3', '2000000000']) expect(campos(() => validarCantidadFisica({ ...base, cantidad: mala }))).toHaveProperty('cantidad');
    expect(campos(() => validarCantidadFisica({ ...base, unidadId: undefined }))).toHaveProperty('unidadId');
    expect(campos(() => validarCantidadFisica({ ...base, presentacionId: 'pr1' }))).toHaveProperty('unidadId');
    expect(Object.keys(campos(() => validarCantidadFisica({})))).toEqual(['conteoId', 'productoId', 'cantidad', 'unidadId']);
  });
});

describe('calcularDiferencia', () => {
  it('contado − digital: faltante, sobrante o coincide', () => {
    expect(calcularDiferencia('8', '10')).toEqual({ diferencia: '-2', estado: 'faltante' });
    expect(calcularDiferencia('12', '10')).toEqual({ diferencia: '2', estado: 'sobrante' });
    expect(calcularDiferencia('10', '10')).toEqual({ diferencia: '0', estado: 'coincide' });
    expect(calcularDiferencia('0', '4')).toEqual({ diferencia: '-4', estado: 'faltante' });
  });
  it('usa decimales exactos', () => {
    expect(calcularDiferencia('0.1', '0.3')).toEqual({ diferencia: '-0.2', estado: 'faltante' });
    expect(calcularDiferencia('0.3', '0.1')).toEqual({ diferencia: '0.2', estado: 'sobrante' });
    expect(calcularDiferencia('1.10', '1.1').estado).toBe('coincide');
  });
});

describe('resumenDeLineas', () => {
  it('cuenta cuántos coinciden, faltan y sobran', () => {
    expect(resumenDeLineas([])).toEqual({ productosContados: 0, coinciden: 0, faltantes: 0, sobrantes: 0 });
    expect(resumenDeLineas([{ estado: 'coincide' }, { estado: 'faltante' }, { estado: 'faltante' }, { estado: 'sobrante' }]))
      .toEqual({ productosContados: 4, coinciden: 1, faltantes: 2, sobrantes: 1 });
  });
});

describe('normalizarConsultaConteos y conteoCumpleFiltros', () => {
  it('completa los valores por defecto y acota página y tamaño', () => {
    expect(normalizarConsultaConteos()).toEqual({ estado: '', desde: '', hasta: '', productoId: '', pagina: 1, tamanoPagina: 20 });
    expect(normalizarConsultaConteos({ pagina: -3, tamanoPagina: 9999 })).toMatchObject({ pagina: 1, tamanoPagina: 100 });
  });
  it('informa juntos los errores de cada campo', () => {
    expect(Object.keys(campos(() => normalizarConsultaConteos({ estado: 'x', desde: 'hoy', hasta: '2026-02-30' }))).sort()).toEqual(['desde', 'estado', 'hasta']);
    expect(campos(() => normalizarConsultaConteos({ desde: '2026-03-10', hasta: '2026-03-01' }))).toHaveProperty('hasta');
  });
  it('filtra por el día en que se inició (hora de Costa Rica) y por producto', () => {
    const conteo = { id: 'c1', iniciadoEn: '2026-04-01T05:30:00.000Z' }; // 31/03 23:30 en Costa Rica
    const lineas = [{ productoId: 'p1' }];
    expect(conteoCumpleFiltros(conteo, lineas, { desde: '2026-03-31', hasta: '2026-03-31', productoId: '' })).toBe(true);
    expect(conteoCumpleFiltros(conteo, lineas, { desde: '2026-04-01', hasta: '', productoId: '' })).toBe(false);
    expect(conteoCumpleFiltros(conteo, lineas, { desde: '', hasta: '', productoId: 'p1' })).toBe(true);
    expect(conteoCumpleFiltros(conteo, lineas, { desde: '', hasta: '', productoId: 'p2' })).toBe(false);
  });
});
