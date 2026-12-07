import { rutaCruda, esExcel, cuandoTxt } from '../src/carga/subir';

test('la ruta usa el día y deja el nombre sin caracteres raros', () => {
  const r = rutaCruda('rpt Lista Preparación (1).xlsx', new Date(2026, 10, 10, 9, 30));
  expect(r).toMatch(/^2026-11-10\/\d+-rpt_Lista_Preparacion_1_\.xlsx$/);
});

test('solo acepta Excel', () => {
  expect(esExcel('a.xlsx')).toBe(true);
  expect(esExcel('a.XLS')).toBe(true);
  expect(esExcel('a.csv')).toBe(false);
});

test('fecha corta en hora de El Salvador', () => {
  expect(cuandoTxt('2026-11-10T15:42:00Z')).toBe('10 nov, 9:42 a. m.');
});

test('la huella es la misma para el mismo contenido', async () => {
  const { huella } = await import('../src/carga/subir');
  const a = new TextEncoder().encode('hola').buffer, b = new TextEncoder().encode('hola').buffer, c = new TextEncoder().encode('Hola').buffer;
  expect(await huella(a)).toBe(await huella(b));
  expect(await huella(a)).not.toBe(await huella(c));
  expect(await huella(a)).toBe('b221d9dbb083a7f33428d7c2a3c3198ae925614d70210e28716ccaa7cd4ddb79');
});

import { resultadoCorto } from '../src/carga/subir';
describe('resultadoCorto', () => {
  it('resume cada tipo', () => {
    expect(resultadoCorto({ tipo: 'pedidos', estado: 'listo', mensaje: 'x', resumen: { pedidos: 10550, nuevos: 175, cambios: 623 } })).toBe('10,550 pedidos · 175 nuevos · 623 con cambios');
    expect(resultadoCorto({ tipo: 'egresos', estado: 'listo', mensaje: '1,869 documentos de egreso guardados (1,320 con LPN) · 01/02: 2', resumen: { con_lpn: 1320, egresos: 1869 } })).toBe('1,869 documentos · 1,320 con LPN');
    expect(resultadoCorto({ tipo: 'productividad', estado: 'listo', mensaje: '', resumen: { dias: { '2026-12-04': 108, '2026-12-03': 278 }, ordenes: 386 } })).toBe('386 órdenes (03/12: 278 · 04/12: 108)');
    expect(resultadoCorto({ tipo: 'ordenes', estado: 'listo', mensaje: 'Cargado: 4,351 líneas nuevas listas para despacho (04-dic: 3,883, 05-dic: 468) · 2,974 ya estaban · Recorrido sin actualizar', resumen: {} })).toBe('4,351 líneas nuevas (04-dic: 3,883 · 05-dic: 468) · Recorrido sin actualizar');
    expect(resultadoCorto({ tipo: 'pendientes', estado: 'listo', mensaje: '2,242 líneas sin preparador en 679 pedidos que ya empezaron (Procesando) · Guardado en la base.', resumen: {} })).toBe('2,242 líneas sin preparador en 679 pedidos que ya empezaron (Procesando)');
    expect(resultadoCorto({ tipo: null, estado: 'error', mensaje: 'insertar cargas: HTTP 500 {"message":"canceling statement due to statement timeout"}' })).toBe('No se pudo guardar: la base tardó demasiado');
    expect(resultadoCorto({ tipo: null, estado: 'pendiente', mensaje: null })).toBe('En cola');
  });
});

import { resultadoCorto as rc2 } from '../src/carga/subir';
import { test as t2, expect as e2 } from 'vitest';
t2('cancelado', () => { e2(rc2({ estado: 'cancelado', tipo: null, mensaje: null, resumen: null } as never)).toBe('Cancelado'); });
