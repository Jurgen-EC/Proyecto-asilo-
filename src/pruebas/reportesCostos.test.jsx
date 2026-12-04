import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach } from 'vitest';
import { montar, sembrarEscenario, ubicacion, sinEspacios, filasDelReporte, aNumero } from './ayudasReportesCostos.jsx';

afterEach(() => { vi.useRealTimers(); });

// Hoy es el 20 de abril de 2026 (el reloj queda fijo después de sembrar): los meses del año son enero, febrero, marzo y abril.
const abrir = (mes = '2026-03') => montar(`/reportes/costos?mes=${mes}`, { preparar: (d, ctx) => sembrarEscenario(d, ctx) });
const tablaDeComponentes = () => screen.getByRole('table', { name: /Componentes del costo de/ });
const tablaDeMeses = () => screen.getByRole('table', { name: /Costos mensuales de/ });
const totalPreliminar = () => within(tablaDeComponentes()).getByRole('row', { name: /Total mensual \(preliminar\)/ });

describe('reporte de costos: acceso y meses sin datos', () => {
  it('se llega desde la navegación de los reportes', async () => {
    const u = userEvent.setup();
    await montar('/reportes/inventario');
    await screen.findByRole('heading', { name: 'Reporte de inventario' });
    await u.click(within(screen.getByRole('navigation', { name: 'Reportes mensuales' })).getByRole('link', { name: 'Costos' }));
    expect(await screen.findByRole('heading', { name: 'Reporte de costos', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toBe('/reportes/costos');
  });

  it('un mes sin compras, gastos ni consumos muestra un mensaje claro de que no hay registros en ese período, y no deja imprimir', async () => {
    await abrir('2026-01');
    expect(await screen.findByText('No hay registros en enero de 2026')).toBeInTheDocument();
    expect(screen.getByText(/No hay registros de compras, gastos ni consumos en este período/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeDisabled();
    expect(screen.queryByRole('table', { name: /Componentes del costo de/ })).toBeNull();
    expect(screen.queryByText('Total mensual (preliminar)', { selector: 'th[scope="row"]' })).toBeNull();
  });

  it('al elegir un mes sin datos desde el selector, el reporte pasa a mostrar el mensaje de que no hay registros', async () => {
    const u = userEvent.setup();
    await abrir('2026-03');
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    await u.selectOptions(screen.getByLabelText('Mes'), 'Enero');
    expect(await screen.findByText('No hay registros en enero de 2026')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /Componentes del costo de/ })).toBeNull();
    await u.selectOptions(screen.getByLabelText('Mes'), 'Febrero');
    expect(await screen.findByRole('table', { name: /Componentes del costo de/ })).toBeInTheDocument();
  });
});

describe('reporte de costos: tres componentes separados', () => {
  it('muestra Compras, Gastos y Costos de consumo por separado, cada uno con su importe y el detalle de su origen', async () => {
    await abrir();
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    const filas = filasDelReporte(tablaDeComponentes());
    expect(filas).toEqual([
      'Compras2compras·2líneas₡10200,00Reportedecompras·Comprasdelmes',
      'Gastos3gastos·1relacionadoconcompra(₡500,00)Relacionadoconcompra₡1750,50Reportedegastos·Gastosdelmes',
      'Costosdeconsumo3consumos·2concostoregistradomanualmente·1sincostoregistrado₡2000,00Reportedeconsumo·Consumosdelmes',
      'Totalmensual(preliminar)Preliminar₡13950,50Sumadelostrescomponentes',
    ]);
  });

  it('cada componente es igual a la suma de sus registros, y coincide con el total de su reporte', async () => {
    const u = userEvent.setup();
    const { datos } = await abrir();
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    const importeDe = (nombre) => aNumero(within(within(tablaDeComponentes()).getByRole('row', { name: new RegExp(`^${nombre}`) })).getAllByRole('cell')[1].textContent);
    const compras = await datos.reportes.comprasMensuales({ mes: '2026-03' });
    const gastos = await datos.reportes.gastosMensuales({ mes: '2026-03' });
    const consumo = await datos.reportes.consumoMensual({ mes: '2026-03' });
    expect(importeDe('Compras')).toBe(Number(compras.totalGeneral));
    expect(importeDe('Gastos')).toBe(Number(gastos.totalGeneral));
    expect(importeDe('Costos de consumo')).toBe(Number(consumo.totalCostosRegistrados));
    expect(importeDe('Compras') + importeDe('Gastos') + importeDe('Costos de consumo')).toBe(aNumero(totalPreliminar().querySelectorAll('td')[1].textContent));
    // el enlace de cada componente lleva a su reporte con el mismo mes, y allí el total es el mismo importe
    await u.click(within(tablaDeComponentes()).getByRole('link', { name: 'Reporte de gastos' }));
    expect(await screen.findByRole('heading', { name: 'Reporte de gastos', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toBe('/reportes/gastos?mes=2026-03');
    expect(aNumero(within(await screen.findByRole('row', { name: /Total general/ })).getByRole('link').textContent)).toBe(1750.5);
  });

  it('el detalle de origen de cada componente abre sus registros del período', async () => {
    await abrir();
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    const t = within(tablaDeComponentes());
    expect(t.getByRole('link', { name: 'Ver las compras de marzo de 2026' })).toHaveAttribute('href', '/compras?desde=2026-03-01&hasta=2026-03-31');
    expect(t.getByRole('link', { name: 'Ver los gastos de marzo de 2026' })).toHaveAttribute('href', '/gastos?desde=2026-03-01&hasta=2026-03-31');
    expect(t.getByRole('link', { name: 'Ver los consumos de marzo de 2026' })).toHaveAttribute('href', '/consumos?desde=2026-03-01&hasta=2026-03-31');
    expect(t.getByRole('link', { name: 'Reporte de compras' })).toHaveAttribute('href', '/reportes/compras?mes=2026-03');
    expect(t.getByRole('link', { name: 'Reporte de consumo' })).toHaveAttribute('href', '/reportes/consumo?mes=2026-03');
  });

  it('un gasto relacionado con una compra aparece marcado y no se duplica: la compra no cambia', async () => {
    await abrir();
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    const filaGastos = within(tablaDeComponentes()).getByRole('row', { name: /^Gastos/ });
    expect(filaGastos).toHaveTextContent('1 relacionado con compra');
    expect(within(filaGastos).getByText('Relacionado con compra', { selector: '.etiqueta' })).toBeInTheDocument();
    expect(sinEspacios(filaGastos.textContent)).toContain('₡1750,50'); // 1000 + 250,50 + 500, una sola vez
    expect(sinEspacios(within(tablaDeComponentes()).getByRole('row', { name: /^Compras/ }).textContent)).toContain('₡10200,00'); // 3000 + 7200, sin los 500
  });

  it('el consumo sin costo es un faltante: se cuenta aparte y no se estima', async () => {
    await abrir();
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    const fila = within(tablaDeComponentes()).getByRole('row', { name: /^Costos de consumo/ });
    expect(fila).toHaveTextContent('2 con costo registrado manualmente');
    expect(fila).toHaveTextContent('1 sin costo registrado');
  });
});

describe('reporte de costos: lo preliminar nunca es oficial', () => {
  it('el total mensual lleva el rótulo Preliminar y un aviso visible de componentes por confirmar', async () => {
    await abrir();
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    const fila = totalPreliminar();
    expect(within(fila).getByText('Preliminar', { selector: '.etiqueta' })).toBeInTheDocument();
    const aviso = screen.getByText('Componentes por confirmar.').closest('p');
    expect(aviso).toBeVisible();
    expect(aviso).toHaveTextContent('el hogar todavía no definió qué categorías lo forman ni cómo se valora el consumo');
    expect(aviso).toHaveTextContent('No lo uses como cifra oficial.');
  });

  it('el total preliminar, su aviso y el promedio llevan la clase no-imprimir: no aparecen en la impresión oficial', async () => {
    await abrir();
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    const fila = totalPreliminar();
    expect(fila).toHaveClass('no-imprimir');
    expect(screen.getByText('Componentes por confirmar.').closest('p')).toHaveClass('no-imprimir');
    const promedio = (await screen.findByRole('note', { name: /Promedio de los costos totales mensuales/ }));
    expect(promedio.closest('.no-imprimir')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Meses de 2026' }).closest('section')).toHaveClass('no-imprimir');
    // lo que SÍ se imprime: los tres componentes, las reglas y la nota de componentes por confirmar
    for (const nombre of ['Compras', 'Gastos', 'Costos de consumo']) {
      expect(within(tablaDeComponentes()).getByRole('row', { name: new RegExp(`^${nombre}`) }).closest('.no-imprimir')).toBeNull();
    }
    expect(screen.getByRole('complementary', { name: 'Reglas de este reporte' }).closest('.no-imprimir')).toBeNull();
    const nota = document.querySelector('.nota-impresion');
    expect(nota).toHaveTextContent('Los componentes del costo total mensual están por confirmar.');
    expect(nota).toHaveTextContent('Este reporte no incluye totales ni promedios oficiales');
    expect(nota.closest('.no-imprimir')).toBeNull();
  });

  it('la cifra del promedio y la del total preliminar se ven en pantalla, pero no están dentro de nada que se imprima', async () => {
    await abrir();
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    await screen.findByRole('note', { name: /Promedio de los costos totales mensuales/ });
    const cifras = ['₡13950,50', '₡8383,50']; // total preliminar de marzo y promedio de los tres meses con registros
    const hojas = [...document.querySelectorAll('section *')].filter((el) => el.children.length === 0);
    const enPantalla = hojas.map((el) => sinEspacios(el.textContent));
    const enImpresion = hojas.filter((el) => !el.closest('.no-imprimir')).map((el) => sinEspacios(el.textContent));
    for (const cifra of cifras) {
      expect(enPantalla.some((t) => t.includes(cifra))).toBe(true); // existe en pantalla (la prueba no es vacía)
      expect(enImpresion.some((t) => t.includes(cifra))).toBe(false); // y no sale en la impresión
    }
  });
});

describe('reporte de costos: meses del año y promedio preliminar', () => {
  it('muestra los meses del año que ya empezaron, con los meses sin registros marcados como tales', async () => {
    await abrir();
    await screen.findByRole('table', { name: /Costos mensuales de/ });
    expect(filasDelReporte(tablaDeMeses())).toEqual([
      'enerode2026Sinregistros',
      'febrerode2026₡5000,00₡700,00₡0,00₡5700,00',
      'marzode2026₡10200,00₡1750,50₡2000,00₡13950,50',
      'abrilde2026₡4550,00₡50,00₡900,00₡5500,00',
    ]);
    expect(within(tablaDeMeses()).getByRole('row', { name: /marzo de 2026/ })).toHaveAttribute('aria-current', 'true');
  });

  it('el promedio de los totales mensuales se muestra solo con el rótulo Preliminar y la fórmula pendiente de aprobación', async () => {
    await abrir();
    const nota = await screen.findByRole('note', { name: /Promedio de los costos totales mensuales/ });
    expect(within(nota).getByText('Preliminar', { selector: '.etiqueta' })).toBeInTheDocument();
    expect(nota).toHaveTextContent('Preliminar, fórmula pendiente de aprobación.');
    // (5700 + 13950,50 + 5500) / 3 = 8383,5 en los tres meses con registros: promedio simple, sin el mes vacío
    expect(sinEspacios(within(nota).getByText(/^₡/).textContent)).toBe('₡8383,50');
    expect(nota).toHaveTextContent('Promedio simple de 3 meses con registros de 2026');
    expect(nota).toHaveTextContent('no incluye 1 mes sin registros (su tratamiento está pendiente)');
    expect(nota).toHaveTextContent('No es una cifra oficial y no aparece en la vista imprimible.');
  });

  it('un mes de la tabla se puede abrir para ver sus tres componentes', async () => {
    const u = userEvent.setup();
    await abrir();
    await screen.findByRole('table', { name: /Costos mensuales de/ });
    await u.click(within(tablaDeMeses()).getByRole('link', { name: 'febrero de 2026' }));
    expect(ubicacion()).toBe('/reportes/costos?mes=2026-02');
    const t = await screen.findByRole('table', { name: /Componentes del costo de febrero de 2026/ });
    expect(sinEspacios(within(t).getByRole('row', { name: /^Compras/ }).textContent)).toContain('₡5000,00');
    expect(sinEspacios(within(t).getByRole('row', { name: /^Gastos/ }).textContent)).toContain('₡700,00');
  });

  it('un año sin registros muestra todos sus meses como «Sin registros» y no calcula ningún promedio', async () => {
    const u = userEvent.setup();
    await abrir();
    await screen.findByRole('table', { name: /Costos mensuales de/ });
    await u.selectOptions(screen.getByLabelText('Año'), '2025');
    expect(await screen.findByText('No hay registros en marzo de 2025')).toBeInTheDocument();
    const t = await screen.findByRole('table', { name: /Costos mensuales de 2025/ });
    expect(within(t).getAllByText('Sin registros')).toHaveLength(12);
    const nota = screen.getByRole('note', { name: /Promedio de los costos totales mensuales/ });
    expect(nota).toHaveTextContent('Todavía no hay meses con registros en 2025 para calcular un promedio preliminar');
    expect(within(nota).queryByText(/^₡/)).toBeNull();
  });

  it('un año que todavía no empezó no inventa meses vacíos', async () => {
    const u = userEvent.setup();
    await abrir();
    await screen.findByRole('table', { name: /Costos mensuales de/ });
    await u.selectOptions(screen.getByLabelText('Año'), '2027');
    expect(await screen.findByText('El año 2027 todavía no empezó: no hay meses para mostrar.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /Costos mensuales de/ })).toBeNull();
  });
});

describe('reporte de costos: reglas visibles', () => {
  it('muestra las reglas, incluido el control de doble conteo, y no afirma ninguna cifra como oficial', async () => {
    await abrir();
    await screen.findByRole('table', { name: /Componentes del costo de/ });
    const reglas = screen.getByRole('complementary', { name: 'Reglas de este reporte' });
    expect(reglas).toHaveTextContent('Compras, gastos y costos de consumo son componentes separados: no son intercambiables');
    expect(reglas).toHaveTextContent('Un gasto relacionado con una compra está dentro del componente Gastos');
    expect(reglas).toHaveTextContent('no lo sumes otra vez');
    expect(reglas).toHaveTextContent('compras y costos de consumo pueden contar dos veces el mismo dinero');
    expect(reglas).toHaveTextContent('Los meses sin registros se muestran como tales');
    await waitFor(() => expect(screen.getByText('Preliminar, fórmula pendiente de aprobación. Los meses sin registros se muestran como tales.')).toBeInTheDocument());
  });
});
