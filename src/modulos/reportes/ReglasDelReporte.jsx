// Las reglas que sigue un reporte, siempre a la vista (también en la impresión): qué incluye, cómo se cuenta el mes y qué se debe cuidar
// para no contar dos veces el mismo importe. Ninguna cifra económica de estos reportes es oficial.
export default function ReglasDelReporte({ reglas, id }) {
  return (
    <aside className="reglas-reporte" aria-labelledby={`${id}-titulo`}>
      <h2 id={`${id}-titulo`}>Reglas de este reporte</h2>
      <ul>
        {reglas.map((regla) => <li key={regla}>{regla}</li>)}
      </ul>
    </aside>
  );
}
