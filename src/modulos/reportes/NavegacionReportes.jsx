import { NavLink } from 'react-router-dom';

// Los reportes mensuales disponibles (V9: inventario y compras; V10: gastos, consumo y costos). Todos de solo lectura.
export default function NavegacionReportes() {
  const clase = ({ isActive }) => `subnavegacion__enlace ${isActive ? 'subnavegacion__enlace--activo' : ''}`;
  return (
    <nav className="subnavegacion no-imprimir" aria-label="Reportes mensuales">
      <NavLink to="/reportes/inventario" className={clase}>Inventario</NavLink>
      <NavLink to="/reportes/compras" className={clase}>Compras</NavLink>
      <NavLink to="/reportes/gastos" className={clase}>Gastos</NavLink>
      <NavLink to="/reportes/consumo" className={clase}>Consumo</NavLink>
      <NavLink to="/reportes/costos" className={clase}>Costos</NavLink>
    </nav>
  );
}
