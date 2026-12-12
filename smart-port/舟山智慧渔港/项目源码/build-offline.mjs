import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readFile, writeFile } from 'node:fs/promises';
import { transform } from 'esbuild';

const { output } = await build({
  configFile: false,
  plugins: [react(), {
    name: 'inline-pdf-worker',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/src/ai/files.ts')) return;
      const worker = "new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()";
      if (!code.includes(worker)) throw Error('PDF worker source changed');
      return "import workerText from 'pdfjs-dist/build/pdf.worker.min.mjs?raw';\n" +
        code.replace(worker, "URL.createObjectURL(new Blob([workerText], {type:'text/javascript'}))");
    }
  }],
  build: {
    write: false, cssCodeSplit: false, assetsInlineLimit: Infinity,
    modulePreload: false, target: 'es2022',
    rollupOptions: { input: 'src/main.tsx', output: { inlineDynamicImports: true } }
  }
});
const js = output.find(item => item.type === 'chunk');
const css = output.find(item => item.fileName.endsWith('.css'));
if (output.length !== 2 || js.imports.length || js.dynamicImports.length || !css)
  throw Error('Unexpected external resources');
const script = js.code.replace(/<\/script/gi, '<\\/script');
await transform(script, {format:'esm'});
const html = (await readFile('index.html','utf8'))
  .replace('</head>', () => '<style>' + css.source + '</style></head>')
  .replace('<script type="module" src="/src/main.tsx"></script>',
    () => '<script type="module">' + script + '</script>');
if (html.includes('src="/src/') || !html.includes(script)) throw Error('Missing inline script');
await writeFile('舟山智慧渔港-双击打开.html', html);
