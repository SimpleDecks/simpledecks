import { describe, expect, it } from 'vitest';
import { getBuiltinLayouts, parseLsd } from './lsd-parser.js';

describe('Parser e Linter LSD v2.1 (Spec 01 §2)', () => {
  it('calcula coordenadas normalizadas exatas para grade matricial válida', () => {
    const source = `
[ t | t | t | t | t | t ]
[ a | a | a | b | b | b ]
[ a | a | a | b | b | b ]

default.bgcolor="#161512"
default.padding="32,48,32,48"
a.bgcolor="#262421"
a.h1.fontcolor="#d4962a"
b.halign="center"
b.valign="bottom"
b.fontsize="28"
b.fontefect="bold"
b.bgimage="assets/fundo.png"
`;
    const layout = parseLsd(source, 'teste.mdl');

    expect(layout.diagnostics).toEqual([]);
    expect(layout.numRows).toBe(3);
    expect(layout.numCols).toBe(6);

    expect(layout.defaultStyle.bgcolor).toBe('#161512');
    expect(layout.defaultStyle.padding).toEqual({ top: 32, left: 48, bottom: 32, right: 48 });

    expect(layout.quadrilaterals['t']).toMatchObject({
      x: 0,
      y: 0,
      w: 1,
      h: 1 / 3,
    });
    expect(layout.quadrilaterals['a']).toMatchObject({
      x: 0,
      y: 1 / 3,
      w: 0.5,
      h: 2 / 3,
      style: { bgcolor: '#262421' },
      tokenStyles: { h1: { fontcolor: '#d4962a' } },
    });
    expect(layout.quadrilaterals['b']).toMatchObject({
      x: 0.5,
      y: 1 / 3,
      w: 0.5,
      h: 2 / 3,
      style: {
        halign: 'center',
        valign: 'bottom',
        fontsize: 28,
        fontefect: 'bold',
        bgimage: 'assets/fundo.png',
      },
    });
  });

  it('preserva identificadores case-sensitive (a != A)', () => {
    const layout = parseLsd('[ a | A ]', 'case.mdl');
    expect(layout.diagnostics).toEqual([]);
    expect(Object.keys(layout.quadrilaterals).sort()).toEqual(['A', 'a']);
  });

  it('detecta matriz com formato em L (não retangular) com diagnóstico preciso', () => {
    const lShape = `[ a | a | b ]
[ a | b | b ]`;
    const layout = parseLsd(lShape, 'l-shape.mdl');

    const shapeErrors = layout.diagnostics.filter((d) => d.code === 'INVALID_MATRIX_SHAPE');
    expect(shapeErrors.length).toBe(2);
    expect(shapeErrors[0]?.severity).toBe('error');
    expect(shapeErrors[0]?.line).toBe(2);
  });

  it('detecta colunas desiguais indicando a linha divergente', () => {
    const uneven = `[ a | a | b ]
[ a | b ]`;
    const layout = parseLsd(uneven, 'uneven.mdl');

    expect(layout.diagnostics).toHaveLength(1);
    expect(layout.diagnostics[0]).toMatchObject({
      severity: 'error',
      code: 'INVALID_MATRIX_SHAPE',
      line: 2,
    });
  });

  it('detecta regiões desconexas (duas ilhas com o mesmo identificador)', () => {
    const islands = `[ a | b | a ]`;
    const layout = parseLsd(islands, 'islands.mdl');

    expect(layout.diagnostics.some((d) => d.code === 'INVALID_MATRIX_SHAPE')).toBe(true);
    expect(layout.quadrilaterals['a']).toBeUndefined();
    expect(layout.quadrilaterals['b']).toBeDefined();
  });

  it('bloqueia bgimage com URL insegura ou path traversal', () => {
    const unsafe = `[ a | a ]
a.bgimage="javascript:alert(1)"
a.bgimage="../../segredo.png"`;
    const layout = parseLsd(unsafe, 'unsafe.mdl');

    const urlErrors = layout.diagnostics.filter((d) => d.code === 'UNSAFE_URL');
    expect(urlErrors).toHaveLength(2);
    expect(layout.quadrilaterals['a']?.style.bgimage).toBeUndefined();
  });

  it('valida propriedades inválidas (cor, padding, fontsize, alinhamento)', () => {
    const badProps = `[ a ]
a.bgcolor="red"
a.padding="10,20"
a.fontsize="-5"
a.halign="justify"`;
    const layout = parseLsd(badProps, 'bad-props.mdl');

    expect(layout.diagnostics.filter((d) => d.code === 'INVALID_LSD_PROPERTY')).toHaveLength(4);
  });

  it('fornece catálogo de layouts built-in 100% válido sem diagnósticos', () => {
    const builtins = getBuiltinLayouts();
    expect(builtins['default.mdl']).toBeDefined();
    expect(builtins['painel_ia.mdl']).toBeDefined();
    expect(builtins['capa.mdl']).toBeDefined();

    for (const layout of Object.values(builtins)) {
      expect(layout.diagnostics).toEqual([]);
      expect(Object.keys(layout.quadrilaterals).length).toBeGreaterThan(0);
    }
  });
});
