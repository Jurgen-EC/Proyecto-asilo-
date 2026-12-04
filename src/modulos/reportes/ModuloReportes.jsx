import { Navigate, Route, Routes } from 'react-router-dom';
import PaginaReporteInventario from './PaginaReporteInventario.jsx';
import PaginaReporteCompras from './PaginaReporteCompras.jsx';
import PaginaReporteGastos from './PaginaReporteGastos.jsx';
import PaginaReporteConsumo from './PaginaReporteConsumo.jsx';
import PaginaReporteCostos from './PaginaReporteCostos.jsx';
import NoEncontrado from '../NoEncontrado.jsx';

// Rutas del módulo, todas de solo lectura: /reportes (lleva al de inventario), /reportes/inventario y /reportes/compras (Versión 9);
// /reportes/gastos, /reportes/consumo y /reportes/costos (Versión 10)
export default function ModuloReportes() {
  return (
    <Routes>
      <Route index element={<Navigate to="inventario" replace />} />
      <Route path="inventario" element={<PaginaReporteInventario />} />
      <Route path="compras" element={<PaginaReporteCompras />} />
      <Route path="gastos" element={<PaginaReporteGastos />} />
      <Route path="consumo" element={<PaginaReporteConsumo />} />
      <Route path="costos" element={<PaginaReporteCostos />} />
      <Route path="*" element={<NoEncontrado />} />
    </Routes>
  );
}
