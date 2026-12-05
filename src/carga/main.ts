/**
 * Página de carga del pipeline: sube los Excel crudos al espacio privado "crudos" de Supabase y los anota
 * en cargas_crudas como pendientes. El procesamiento lo hace vidri-pipeline (Python en GitHub Actions).
 */
import '../app/radar.css';
import '../app/estilos.css';
import './carga.css';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearCliente, iniciarSesion, quitarPantalla, esc } from '../app/sesion';
import { aviso } from '../app/ui/avisos';
import { rutaCruda, esExcel, NOMBRE_TIPO, cuandoTxt, huella, resultadoCorto } from './subir';
import { CONFIG } from '../nube/config';

interface Carga { id: number; subido: string; archivo: string; tipo: string | null; estado: string; mensaje: string | null; resumen: Record<string, unknown> | null }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const sb: SupabaseClient = crearCliente();
let reloj: number | undefined;

async function listar() {
  let r;
  try { r = await sb.from('cargas_crudas').select('id,subido,archivo,tipo,estado,mensaje,resumen').order('id', { ascending: false }).limit(30); }
  catch (e) { r = { data: null, error: { message: String((e as Error)?.message || e) } }; }
  const tb = $('tb');
  clearTimeout(reloj);
  if (r.error) {
    // corte de internet o la compu se suspendió: se deja la tabla como estaba y se vuelve a intentar
    if (!tb.querySelector('.est')) tb.innerHTML = '<tr><td colspan="5" class="cg-vacio">Sin conexión con la base; reintentando…</td></tr>';
    else aviso('err', 'Sin conexión con la base; reintentando…', 8000);
    reloj = window.setTimeout(listar, 8000);
    return;
  }
  const filas = (r.data || []) as Carga[];
  tb.innerHTML = filas.length ? filas.map((c) =>
    '<tr><td class="n">' + esc(cuandoTxt(c.subido)) + '</td><td class="ar" title="' + esc(c.archivo) + '">' + esc(c.archivo) + '</td>' +
    '<td>' + esc(c.tipo ? NOMBRE_TIPO[c.tipo] || c.tipo : '—') + '</td><td><span class="est ' + esc(c.estado) + '">' + esc(c.estado) + '</span></td>' +
    '<td title="' + esc(c.mensaje || '') + '">' + esc(resultadoCorto(c)) + '</td></tr>').join('')
    : '<tr><td colspan="5" class="cg-vacio">Todavía no hay cargas.</td></tr>';
  // mientras algo esté en proceso se revisa seguido; si no, cada medio minuto
  const activo = filas.some((c) => c.estado === 'pendiente' || c.estado === 'procesando');
  reloj = window.setTimeout(listar, activo ? 4000 : 30000);
}

async function subir(files: File[]) {
  const xs = files.filter((f) => esExcel(f.name));
  if (!xs.length) { aviso('err', 'Selecciona archivos de Excel (.xlsx o .xls).', 8000); return; }
  const drop = $('drop');
  drop.classList.add('ocupado');
  let ok = 0;
  const repetidos: string[] = [], vistas = new Set<string>();
  try {
    for (let i = 0; i < xs.length; i++) {
      const f = xs[i];
      aviso('ok', 'Revisando ' + f.name + '…', 60000);
      // mismo contenido que una carga anterior (o que otro archivo de esta misma selección): no se vuelve a guardar
      const hu = await huella(await f.arrayBuffer());
      if (vistas.has(hu)) { repetidos.push(f.name + ' (repetido en esta selección)'); continue; }
      vistas.add(hu);
      const prev = await sb.from('cargas_crudas').select('subido').eq('huella', hu).order('id').limit(1);
      if (prev.error) { aviso('err', f.name + ': no se pudo revisar si ya estaba (' + prev.error.message + ').', 20000); continue; }
      if (prev.data && prev.data.length) { repetidos.push(f.name + ' (ya se subió el ' + cuandoTxt((prev.data[0] as { subido: string }).subido) + ')'); continue; }
      aviso('ok', 'Subiendo ' + f.name + '…', 60000);
      const ruta = rutaCruda(f.name, new Date());
      const err = await subirConAvance(ruta, f, i + 1, xs.length);
      if (err) { aviso('err', f.name + ': no se pudo subir (' + err + ').', 20000); continue; }
      const ins = await sb.from('cargas_crudas').insert({ archivo: f.name, ruta, tamano: f.size, huella: hu });
      if (ins.error) { aviso('err', f.name + ': se subió, pero no se pudo anotar (' + ins.error.message + ').', 20000); continue; }
      ok++;
    }
    if (repetidos.length) aviso(ok ? 'ok' : 'err', (ok ? ok + (ok === 1 ? ' archivo subido. ' : ' archivos subidos. ') : '') + 'No se volvió a guardar: ' + repetidos.join(' · '), 20000);
    else if (ok) aviso('ok', ok + (ok === 1 ? ' archivo subido' : ' archivos subidos') + '. El pipeline los procesa en un momento.', 10000);
  } finally {
    $('prog').hidden = true;
    drop.classList.remove('ocupado');
    ($('fileInput') as HTMLInputElement).value = '';
    await listar();
  }
}

/** Sube el archivo al espacio "crudos" mostrando el avance (la librería de Supabase no lo da). Devuelve el error o null. */
async function subirConAvance(ruta: string, f: File, n: number, tot: number): Promise<string | null> {
  const { data } = await sb.auth.getSession();
  const tok = data.session?.access_token;
  if (!tok) return 'la sesión venció; vuelve a entrar';
  const prog = $('prog'), bar = $('progBar'), tx = $('progTx'), pc = $('progPc');
  prog.hidden = false;
  tx.textContent = (tot > 1 ? 'Archivo ' + n + ' de ' + tot + ' · ' : '') + f.name;
  const pinta = (p: number) => { bar.style.width = p + '%'; pc.textContent = p + ' %'; };
  pinta(0);
  return new Promise((ok) => {
    const x = new XMLHttpRequest();
    x.open('POST', CONFIG.SUPABASE_URL + '/storage/v1/object/crudos/' + ruta.split('/').map(encodeURIComponent).join('/'));
    x.setRequestHeader('Authorization', 'Bearer ' + tok);
    x.setRequestHeader('apikey', CONFIG.SUPABASE_KEY);
    x.setRequestHeader('x-upsert', 'false');
    x.setRequestHeader('Content-Type', f.type || 'application/octet-stream');
    x.upload.onprogress = (e) => { if (e.lengthComputable) pinta(Math.min(100, Math.round(e.loaded / e.total * 100))); };
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) { pinta(100); ok(null); return; }
      let msg = 'HTTP ' + x.status;
      try { const j = JSON.parse(x.responseText); msg = j.message || j.error || msg; } catch { /* sin detalle */ }
      ok(msg);
    };
    x.onerror = () => ok('sin conexión');
    x.send(f);
  });
}

function eventos() {
  const drop = $('drop');
  $<HTMLInputElement>('fileInput').addEventListener('change', (e) => subir([...((e.target as HTMLInputElement).files || [])]));
  ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove('sobre'); }));
  drop.addEventListener('drop', (e) => subir([...((e as DragEvent).dataTransfer?.files || [])]));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void listar(); });
  $('salir').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });
}

void iniciarSesion(sb, async (s) => {
  const correo = s.user?.email || '';
  $('usuario').textContent = correo;
  $('nbUser').textContent = correo;
  eventos();
  await listar();
  quitarPantalla();
});
