/**
 * Vite library-mode config.
 *
 * Emits dual ESM/CJS bundles plus a single rolled-up `.d.ts` so consumers
 * get types without bundler-specific setup. `react`, `react-dom`, and `axios`
 * are externalized — they are declared as peerDependencies and MUST be
 * provided by the host application (avoids React context duplication bugs).
 */
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import dts from 'vite-plugin-dts'

export default defineConfig({
  plugins: [
    react(),
    dts({
      // Bundle all .d.ts files into a single dist/index.d.ts so consumers
      // get one-file type resolution regardless of module format.
      rollupTypes: true,
      // Only emit types for library source, not tests or examples.
      include: ['src/**/*'],
      exclude: ['tests/**/*', 'examples/**/*', '**/*.test.*'],
    }),
  ],
  build: {
    lib: {
      entry: 'src/index.ts',
      // `name` is used for UMD/IIFE; we only ship ESM+CJS so it's informational.
      name: 'ReactUseAxios',
      formats: ['es', 'cjs'],
      fileName: (fmt) => `index.${fmt === 'es' ? 'js' : 'cjs'}`,
    },
    rollupOptions: {
      // Prevent bundling React/axios into the library. Host provides them.
      external: ['react', 'react-dom', 'react/jsx-runtime', 'axios'],
      output: {
        globals: {
          react: 'React',
          'react-dom': 'ReactDOM',
          axios: 'axios',
        },
      },
    },
    sourcemap: true,
    // Don't minify library output — consumer bundlers will minify for their
    // target. Keeping readable output helps debugging in node_modules.
    minify: false,
  },
})
