import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';

const roots = { A: 'server/', B: 'src/features/discovery/', C: 'src/features/rooms/', D: 'src/features/memories/' };
const errors = [];
function files(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(item => item.isDirectory() ? files(path.join(dir, item.name)) : [path.join(dir, item.name)]);
}
function owner(file) { return Object.entries(roots).find(([, root]) => file.startsWith(root))?.[0]; }
for (const file of ['src', 'shared', 'server'].flatMap(files).filter(file => /\.[cm]?[jt]sx?$/.test(file))) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const visit = node => {
    let specifier;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) specifier = node.moduleSpecifier;
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || node.expression.getText(source) === 'require')) specifier = node.arguments[0];
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) specifier = node.argument.literal;
    if (specifier && ts.isStringLiteral(specifier) && specifier.text.startsWith('.')) {
      const target = path.normalize(path.join(path.dirname(file), specifier.text)).replaceAll('\\', '/');
      const track = owner(file);
      const other = owner(target + (path.extname(target) ? '' : '/'));
      if (track && other && track !== other) errors.push(`${file} imports Track ${other}: ${specifier.text}`);
      if (track && (target.startsWith('src/app/') || target.startsWith('src/dev/'))) errors.push(`${file} imports composition/dev code`);
      if (track && track !== 'A' && target.startsWith('server/')) errors.push(`${file} imports the server`);
      if (track === 'A' && target.startsWith('src/')) errors.push(`${file} imports browser code`);
      if ((file.startsWith('src/shared/') || file.startsWith('shared/')) && other) errors.push(`${file} imports a Track`);
      if (file.startsWith('shared/') && target.startsWith('src/')) errors.push(`${file} imports browser implementation`);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
const trackIndex = process.argv.indexOf('--track');
if (trackIndex !== -1) {
  const track = process.argv[trackIndex + 1];
  const baseIndex = process.argv.indexOf('--base');
  const base = baseIndex === -1 ? 'HEAD' : process.argv[baseIndex + 1];
  if (!roots[track]) throw new Error('Use --track A|B|C|D [--base <phase-0-commit>]');
  const git = args => execFileSync('git', args, { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  const changed = new Set([...git(['diff', '--name-only', base]), ...git(['ls-files', '--others', '--exclude-standard'])]);
  for (const file of changed) if (!file.startsWith(roots[track])) errors.push(`Track ${track} cannot modify ${file}`);
}
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log('Track boundaries: clean');
