import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { checkContrastPairs } from '../src/a11y/contrast';
import { getPaletteContrastPairs } from '../src/theme/palette';

interface AuditFinding {
  rule: string;
  file: string;
  line: number;
  message: string;
}

const ROOT = path.resolve(__dirname, '..');
const INTERACTIVE_TAGS = new Set([
  'Pressable',
  'TouchableOpacity',
  'TouchableWithoutFeedback',
  'IconButton',
  'FAB',
  'Switch',
]);

function collectTsxFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(full));
    } else if (entry.name.endsWith('.tsx')) {
      files.push(full);
    }
  }
  return files;
}

function getTagName(tag: ts.JsxTagNameExpression): string {
  return tag.getText();
}

function getJsxAttributeMap(attrs: ts.JsxAttributes): Map<string, ts.JsxAttribute> {
  const map = new Map<string, ts.JsxAttribute>();
  for (const prop of attrs.properties) {
    if (ts.isJsxAttribute(prop)) {
      map.set(prop.name.getText(), prop);
    }
  }
  return map;
}

function isAttrBooleanValue(attr: ts.JsxAttribute | undefined, expected: boolean): boolean {
  if (!attr) return false;
  if (!attr.initializer) return expected === true;
  if (ts.isJsxExpression(attr.initializer) && attr.initializer.expression) {
    const expr = attr.initializer.expression;
    if (expected && expr.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (!expected && expr.kind === ts.SyntaxKind.FalseKeyword) return true;
  }
  return false;
}

function getAttrStringValue(attr: ts.JsxAttribute | undefined): string | null {
  if (!attr || !attr.initializer) return null;
  if (ts.isStringLiteral(attr.initializer)) return attr.initializer.text;
  if (
    ts.isJsxExpression(attr.initializer) &&
    attr.initializer.expression &&
    ts.isStringLiteral(attr.initializer.expression)
  ) {
    return attr.initializer.expression.text;
  }
  return null;
}

function auditSourceFile(filePath: string, isScreen: boolean): {
  findings: AuditFinding[];
  hasHeader: boolean;
} {
  const sourceText = fs.readFileSync(filePath, 'utf8');
  const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const relFile = path.relative(ROOT, filePath).replace(/\\/g, '/');
  const findings: AuditFinding[] = [];
  let hasHeader = false;

  const lineOf = (node: ts.Node) =>
    sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;

  function visit(node: ts.Node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = getTagName(node.tagName);
      const attrs = getJsxAttributeMap(node.attributes);

      // 6. Detectar encabezados accessibilityRole="header"
      if (getAttrStringValue(attrs.get('accessibilityRole')) === 'header') {
        hasHeader = true;
      }

      // 1. Elementos interactivos con onPress / onValueChange
      if (INTERACTIVE_TAGS.has(tag)) {
        const hasAction = attrs.has('onPress') || attrs.has('onValueChange');
        const isHidden = isAttrBooleanValue(attrs.get('accessible'), false);
        if (hasAction && !isHidden) {
          const hasLabel = attrs.has('accessibilityLabel') || (tag === 'FAB' && attrs.has('label'));
          const hasRole = attrs.has('accessibilityRole');
          if (!hasLabel) {
            findings.push({
              rule: 'interactive-label',
              file: relFile,
              line: lineOf(node),
              message: `<${tag}> con interacción no define accessibilityLabel.`,
            });
          }
          if (!hasRole) {
            findings.push({
              rule: 'interactive-role',
              file: relFile,
              line: lineOf(node),
              message: `<${tag}> con interacción no define accessibilityRole.`,
            });
          }
        }
      }

      // 2. Todo Image debe tener accessibilityLabel o accessible={false}
      if (tag === 'Image') {
        const hasLabel = attrs.has('accessibilityLabel');
        const isDecorative = isAttrBooleanValue(attrs.get('accessible'), false);
        if (!hasLabel && !isDecorative) {
          findings.push({
            rule: 'image-alt',
            file: relFile,
            line: lineOf(node),
            message: '<Image> debe incluir accessibilityLabel o accessible={false}.',
          });
        }
      }

      // 3. Ningún Text ni AppText puede usar allowFontScaling={false}
      if (tag === 'Text' || tag === 'AppText') {
        if (isAttrBooleanValue(attrs.get('allowFontScaling'), false)) {
          findings.push({
            rule: 'font-scaling',
            file: relFile,
            line: lineOf(node),
            message: `<${tag}> desactiva allowFontScaling.`,
          });
        }
      }
    }

    // 3b & 4. Revisar StyleSheet.create por height/width numéricos < 44 o height fijo en contenedores de texto
    if (ts.isPropertyAssignment(node)) {
      const propName = node.name.getText(sf);
      if (
        (propName === 'height' || propName === 'width') &&
        ts.isNumericLiteral(node.initializer)
      ) {
        const val = Number(node.initializer.text);
        const parentObj = node.parent;
        const styleKey =
          parentObj && ts.isObjectLiteralExpression(parentObj) && ts.isPropertyAssignment(parentObj.parent)
            ? parentObj.parent.name.getText(sf)
            : '';

        // Excepción explícita: srOnly (región viva visualmente oculta de 1x1)
        if (styleKey !== 'srOnly' && val < 44 && /button|btn|chip|fab|touch|option|item|row|counter/i.test(styleKey)) {
          findings.push({
            rule: 'touch-target',
            file: relFile,
            line: lineOf(node),
            message: `Estilo interactivo "${styleKey}" fija ${propName}: ${val} (< 44 pt).`,
          });
        }
        if (styleKey !== 'srOnly' && propName === 'height' && /text|title|label|desc|subtitle|header/i.test(styleKey)) {
          findings.push({
            rule: 'text-fixed-height',
            file: relFile,
            line: lineOf(node),
            message: `Contenedor de texto "${styleKey}" fija height numérico (${val}); usa minHeight.`,
          });
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sf);

  if (isScreen && !hasHeader) {
    findings.push({
      rule: 'screen-header',
      file: relFile,
      line: 1,
      message: 'La pantalla no declara un título con accessibilityRole="header".',
    });
  }

  return { findings, hasHeader };
}

function checkWebExportHtml(): { checked: boolean; findings: AuditFinding[] } {
  const distHtml = path.join(ROOT, 'dist', 'index.html');
  if (!fs.existsSync(distHtml)) {
    return { checked: false, findings: [] };
  }
  const html = fs.readFileSync(distHtml, 'utf8');
  const findings: AuditFinding[] = [];
  if (!/<html[^>]*\blang=["']es["']/i.test(html)) {
    findings.push({
      rule: 'web-html-lang',
      file: 'dist/index.html',
      line: 1,
      message: 'dist/index.html no declara lang="es" en la etiqueta <html>.',
    });
  }
  if (!/<title>[^<]+<\/title>/i.test(html)) {
    findings.push({
      rule: 'web-html-title',
      file: 'dist/index.html',
      line: 1,
      message: 'dist/index.html no incluye una etiqueta <title> con contenido.',
    });
  }
  return { checked: true, findings };
}

function updateReportFile(summary: {
  date: string;
  filesScanned: number;
  screensWithHeader: number;
  totalScreens: number;
  contrastPassed: number;
  contrastTotal: number;
  webChecked: boolean;
  findingsCount: number;
}) {
  const reportPath = path.join(ROOT, 'docs', 'auditoria-accesibilidad.md');
  if (!fs.existsSync(reportPath)) return;

  const content = fs.readFileSync(reportPath, 'utf8');
  const startMarker = '<!-- A11Y_AUDIT_TABLE_START -->';
  const endMarker = '<!-- A11Y_AUDIT_TABLE_END -->';

  const tableBlock = [
    startMarker,
    `| Métrica | Resultado (${summary.date}) |`,
    '|---|---|',
    `| Archivos analizados (\`src/screens\` y \`src/components\`) | ${summary.filesScanned} |`,
    `| Pantallas con encabezado \`accessibilityRole="header"\` | ${summary.screensWithHeader} / ${summary.totalScreens} |`,
    `| Pares de contraste WCAG AA aprobados (normal + alto contraste) | ${summary.contrastPassed} / ${summary.contrastTotal} |`,
    `| Exportación web (\`dist/index.html\` con \`lang="es"\` y \`<title>\`) | ${summary.webChecked ? 'Verificada' : 'No generada aún'} |`,
    `| Incumplimientos detectados por \`a11y:audit\` | ${summary.findingsCount} |`,
    endMarker,
  ].join('\n');

  if (content.includes(startMarker) && content.includes(endMarker)) {
    const regex = new RegExp(`${startMarker}[\\s\\S]*?${endMarker}`);
    fs.writeFileSync(reportPath, content.replace(regex, tableBlock), 'utf8');
  }
}

function main() {
  const writeReport = process.argv.includes('--informe');
  const screenFiles = collectTsxFiles(path.join(ROOT, 'src', 'screens'));
  const componentFiles = collectTsxFiles(path.join(ROOT, 'src', 'components'));

  const findings: AuditFinding[] = [];
  let screensWithHeader = 0;

  for (const file of screenFiles) {
    const res = auditSourceFile(file, true);
    if (res.hasHeader) screensWithHeader += 1;
    findings.push(...res.findings);
  }

  for (const file of componentFiles) {
    const res = auditSourceFile(file, false);
    findings.push(...res.findings);
  }

  // 5. Contraste de colores (normal + alto contraste)
  const allPairs = [...getPaletteContrastPairs(false), ...getPaletteContrastPairs(true)];
  const contrastResults = checkContrastPairs(allPairs);
  const contrastPassed = contrastResults.filter((r) => r.pass).length;
  for (const failed of contrastResults.filter((r) => !r.pass)) {
    findings.push({
      rule: 'color-contrast',
      file: 'src/theme/palette.ts',
      line: 1,
      message: `${failed.name}: contraste ${failed.ratio.toFixed(2)}:1 menor al mínimo ${failed.minRatio}:1.`,
    });
  }

  // 7. Exportación web si existe dist/index.html
  const webRes = checkWebExportHtml();
  findings.push(...webRes.findings);

  const today = new Date().toISOString().slice(0, 10);
  if (writeReport) {
    updateReportFile({
      date: today,
      filesScanned: screenFiles.length + componentFiles.length,
      screensWithHeader,
      totalScreens: screenFiles.length,
      contrastPassed,
      contrastTotal: contrastResults.length,
      webChecked: webRes.checked,
      findingsCount: findings.length,
    });
  }

  console.log(`Auditoría de accesibilidad (${today}):`);
  console.log(`  Archivos analizados: ${screenFiles.length + componentFiles.length}`);
  console.log(`  Pantallas con header: ${screensWithHeader}/${screenFiles.length}`);
  console.log(`  Pares de contraste AA: ${contrastPassed}/${contrastResults.length}`);
  console.log(`  Exportación web (dist/index.html): ${webRes.checked ? 'verificada' : 'pendiente de exportar'}`);
  console.log(`  Incumplimientos encontrados: ${findings.length}`);

  if (findings.length > 0) {
    for (const f of findings) {
      console.error(`  [${f.rule}] ${f.file}:${f.line} - ${f.message}`);
    }
    process.exit(1);
  }

  process.exit(0);
}

main();
