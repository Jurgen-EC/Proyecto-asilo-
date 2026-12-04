import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach } from 'vitest';
import { montar, sembrarEscenario, ubicacion, resumen, filasDelReporte, aNumero } from './ayudasReportesCostos.jsx';

afterEach(() => { vi.useRealTimers(); });

describe('reporte de consumo: acceso y meses sin datos', () => {
  it('se llega desde la navegación de los reportes', async () => {
    const u = userEvent.setup();
    await montar('/reportes/inventario');
    await screen.findByRole('heading', { name: 'Reporte de inventario' });
    await u.click(within(screen.getByRole('navigation', { name: 'Reportes mensuales' })).getByRole('link', { name: 'Consumo' }));
    expect(await screen.findByRole('heading', { name: 'Reporte de consumo', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toBe('/reportes/consumo');
  });

  it('un mes sin consumos muestra un mensaje claro de que no hay registros en ese período, y no deja imprimir', async () => {
    await montar('/reportes/consumo?mes=2026-01');
    expect(await screen.findByText('No hay consumos en enero de 2026')).toBeInTheDocument();
    expect(screen.getByText(/No hay registros de consumo en este período/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Imprimir' })).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Registrar un consumo' })).toHaveAttribute('href', '/consumos/nuevo');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('al elegir un mes sin datos desde el selector, el reporte pasa a mostrar el mensaje de que no hay registros', async () => {
    const u = userEvent.setup();
    await montar('/reportes/consumo?mes=2026-03', { preparar: async (d, ctx) => { await sembrarEscenario(d, ctx); } });
    await screen.findByRole('table');
    await u.selectOptions(screen.getByLabelText('Mes'), 'Enero');
    expect(await screen.findByText('No hay consumos en enero de 2026')).toBeInTheDocument();
    expect(screen.getByText(/No hay registros de consumo en este período/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    await u.selectOptions(screen.getByLabelText('Mes'), 'Abril'); // abril sí tiene un consumo
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });
});

describe('reporte de consumo: contenido', () => {
  const abrir = () => montar('/reportes/consumo?mes=2026-03', { preparar: (d, ctx) => sembrarEscenario(d, ctx) });
  const quitarFecha = (fila) => fila.replace(/^\d{2}\/\d{2}\/\d{4},?\d{1,2}:\d{2}(a\.?m\.?|p\.?m\.?)?/i, 'FECHA');

  it('agrupa por producto con cantidades y unidades; los costos registrados manualmente van en una columna aparte', async () => {
    await abrir();
    await screen.findByRole('table');
    expect(screen.getByRole('columnheader', { name: 'Costo registrado manualmente' })).toBeInTheDocument();
    expect(filasDelReporte().map(quitarFecha)).toEqual([
      'Arroz',
      'FECHAVerconsumo1kg1kg₡800,00',
      'SubtotaldeArroz1kg₡800,00',
      'Papa',
      'FECHAVerconsumo2kg2kg₡1200,00',
      'FECHAVerconsumo1kg1kgSincostoregistrado',
      'SubtotaldePapa·1sincostoregistrado3kg₡1200,00',
      'Totaldecostosregistrados·1de3consumossincostoregistrado₡2000,00',
    ]);
    expect(resumen()).toHaveTextContent('3 consumos · 2 productos · marzo de 2026');
  });

  it('un consumo sin costo se muestra como «Sin costo registrado», no como cero, y no suma al total', async () => {
    await abrir();
    await screen.findByRole('table');
    expect(screen.getAllByText('Sin costo registrado')).toHaveLength(1);
    expect(screen.queryByText('₡0,00')).toBeNull();
    const costoDe = (nombre) => aNumero(within(screen.getByRole('row', { name: new RegExp(`Subtotal de ${nombre}`) })).getAllByRole('cell').at(-1).textContent);
    const total = aNumero(within(screen.getByRole('row', { name: /Total de costos registrados/ })).getByRole('link').textContent);
    expect(costoDe('Arroz') + costoDe('Papa')).toBe(total);
    expect(total).toBe(2000);
  });

  it('cada subtotal de cantidad y el total abren los consumos del período, y cada consumo abre su detalle', async () => {
    const u = userEvent.setup();
    const { sembrado } = await abrir();
    await screen.findByRole('table');
    expect(screen.getByRole('link', { name: 'Ver los consumos de Papa de marzo de 2026' }))
      .toHaveAttribute('href', `/consumos?producto=${sembrado.papa.id}&desde=2026-03-01&hasta=2026-03-31`);
    expect(screen.getByRole('link', { name: 'Ver todos los consumos de marzo de 2026' })).toHaveAttribute('href', '/consumos?desde=2026-03-01&hasta=2026-03-31');
    await u.click(within(screen.getByRole('row', { name: /Subtotal de Arroz/ })).getByRole('link'));
    expect(await screen.findByRole('heading', { name: 'Consumos', level: 1 })).toBeInTheDocument();
    expect(ubicacion()).toBe(`/consumos?producto=${sembrado.arroz.id}&desde=2026-03-01&hasta=2026-03-31`);
  });

  it('un consumo en una presentación muestra lo ingresado (2 × Caja) y lo descontado en la unidad base (24 u)', async () => {
    await montar('/reportes/consumo?mes=2026-03', {
      preparar: async (d, { crear, por }) => {
        const huevos = await crear('Huevos', por.u);
        const caja = await d.presentaciones.crearPresentacion(huevos.id, { nombre: 'Caja', unidadId: por.u.id, cantidadContenida: '12' });
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-03-05T18:00:00Z'));
        await d.compras.registrarCompra({ fechaCompra: '2026-03-05', claveIdempotencia: 'c-h', lineas: [{ productoId: huevos.id, presentacionId: caja.id, cantidad: '5', costoUnitario: '2400' }] });
        vi.setSystemTime(new Date('2026-03-10T18:00:00Z'));
        await d.consumos.registrarConsumo({ productoId: huevos.id, presentacionId: caja.id, cantidad: '2', costoImporte: '4000', claveIdempotencia: 'k-h' });
        vi.useRealTimers();
      },
    });
    await screen.findByRole('table');
    expect(filasDelReporte().map((f) => f.replace(/^\d{2}\/\d{2}\/\d{4}[^V]*/, 'FECHA'))).toEqual([
      'Huevos', 'FECHAVerconsumo2×Caja24u₡4000,00', 'SubtotaldeHuevos24u₡4000,00', 'Totaldecostosregistrados₡4000,00',
    ]);
  });

  it('muestra las reglas del reporte y no afirma ninguna cifra como oficial', async () => {
    await abrir();
    await screen.findByRole('table');
    const reglas = screen.getByRole('complementary', { name: 'Reglas de este reporte' });
    expect(reglas).toHaveTextContent('El mes se cuenta por el día en que se registró el consumo (hora de Costa Rica).');
    expect(reglas).toHaveTextContent('no se calcula de ningún promedio y va en una columna aparte');
    expect(reglas).toHaveTextContent('Ninguna cifra de este reporte es oficial.');
  });
});
