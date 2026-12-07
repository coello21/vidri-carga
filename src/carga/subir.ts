/** Reglas de la carga que no dependen del navegador (para poder probarlas). */

/** Ruta del archivo en el espacio "crudos": día/milisegundos-nombre (sin caracteres raros). */
export function rutaCruda(nombre: string, cuando: Date): string {
  const d = cuando.getFullYear() + '-' + String(cuando.getMonth() + 1).padStart(2, '0') + '-' + String(cuando.getDate()).padStart(2, '0');
  const limpio = nombre.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/_+/g, '_').slice(-120) || 'archivo.xlsx';
  return d + '/' + cuando.getTime() + '-' + limpio;
}

export const esExcel = (nombre: string) => /\.(xlsx|xls)$/i.test(nombre);

export const NOMBRE_TIPO: Record<string, string> = {
  productividad: 'Productividad',
  ordenes: 'Órdenes de preparación',
  pedidos: 'Pedidos CD',
  inconsistencias: 'Inconsistencias',
  pendientes: 'Preparaciones pendientes',
  egresos: 'Egresos (despacho)',
  generados: 'Productos de pedidos',
};

/** Fecha y hora corta en hora de El Salvador: "10 nov, 9:42 a. m." */
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function cuandoTxt(iso: string): string {
  const u = new Date(new Date(iso).getTime() - 6 * 3600e3);
  let h = u.getUTCHours();
  const ap = h < 12 ? 'a. m.' : 'p. m.';
  h = h % 12 || 12;
  return u.getUTCDate() + ' ' + MES[u.getUTCMonth()] + ', ' + h + ':' + String(u.getUTCMinutes()).padStart(2, '0') + ' ' + ap;
}

/** Huella del contenido (SHA-256 en hexadecimal): dos archivos idénticos tienen la misma, aunque se llamen distinto. */
export async function huella(data: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Resultado corto de una carga para la tabla (el mensaje completo queda al pasar el mouse). */
export interface CargaRes { tipo: string | null; estado: string; mensaje: string | null; resumen?: Record<string, unknown> | null }
const nf = (n: unknown) => (typeof n === 'number' ? n.toLocaleString('en-US') : String(n ?? ''));
export function resultadoCorto(c: CargaRes): string {
  const m = c.mensaje || '', r = (c.resumen || {}) as Record<string, unknown>;
  if (c.estado === 'pendiente') return 'En cola';
  if (c.estado === 'procesando') return 'Procesando…';
  if (c.estado === 'cancelado') return 'Cancelado';
  if (c.estado === 'error') {
    if (/statement timeout/i.test(m)) return 'No se pudo guardar: la base tardó demasiado';
    const x = m.split(' · ')[0];
    return x.length > 110 ? x.slice(0, 110) + '…' : x;
  }
  let t = '';
  if (c.tipo === 'pedidos' && r.pedidos != null) t = nf(r.pedidos) + ' pedidos · ' + nf(r.nuevos) + ' nuevos · ' + nf(r.cambios) + ' con cambios';
  else if (c.tipo === 'generados' && r.lineas != null) t = nf(r.lineas) + ' productos · ' + nf(r.pedidos) + ' pedidos';
  else if (c.tipo === 'egresos' && r.egresos != null) t = nf(r.egresos) + ' documentos · ' + nf(r.con_lpn) + ' con LPN';
  else if (c.tipo === 'productividad' && r.ordenes != null) {
    const d = (r.dias || {}) as Record<string, number>;
    const ds = Object.keys(d).sort().map((k) => k.slice(8, 10) + '/' + k.slice(5, 7) + ': ' + nf(d[k]));
    t = nf(r.ordenes) + ' órdenes' + (ds.length ? ' (' + ds.join(' · ') + ')' : '');
  } else if (c.tipo === 'ordenes') {
    const x = /Cargado: ([\d,]+) líneas nuevas[^(]*(\(([^)]*)\))?/.exec(m);
    t = x ? x[1] + ' líneas nuevas' + (x[3] ? ' (' + x[3].replace(/, /g, ' · ') + ')' : '') : m.split(' · ')[0];
  } else t = m.split(' · ')[0];
  if (/Recorrido sin actualizar/.test(m)) t += ' · Recorrido sin actualizar';
  return t.length > 140 ? t.slice(0, 140) + '…' : t;
}
