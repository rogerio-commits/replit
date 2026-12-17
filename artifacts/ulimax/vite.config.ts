import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { execSync } from "child_process";

// ── Identidade do build ──────────────────────────────────────────────────────
// Vai assada no bundle e aparece no menu do usuário. Serve para uma pergunta
// que antes não tinha resposta: quando alguém relata um bug já corrigido, essa
// pessoa está na versão corrigida ou numa aba aberta desde ontem? O mesmo
// valor é gravado no `version.json` por scripts/build-vercel.mjs, que é quem
// detecta deploy novo; aqui é só para o humano ler e dizer qual é a dele.
function identificarBuild(): string {
  // Na Vercel o commit vem pronto no ambiente; o .git pode não estar lá.
  const daVercel = process.env.VERCEL_GIT_COMMIT_SHA;
  if (daVercel) return daVercel.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
  } catch {
    // Sem git e sem Vercel (um tarball, um container de build enxuto): melhor
    // dizer "dev" do que mentir um número que não aponta para commit nenhum.
    return "dev";
  }
}

const rawPort = process.env.PORT;
const port = rawPort ? Number(rawPort) : 3000;

const basePath = process.env.BASE_PATH ?? "/";

export default defineConfig({
  base: basePath,
  define: {
    __APP_VERSION__: JSON.stringify(identificarBuild()),
  },
  plugins: [react(), tailwindcss({ optimize: false })],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
    },
    dedupe: ["react", "react-dom"],
  },
  root: path.resolve(import.meta.dirname),
  // Mantém o nome das funções na minificação.
  //
  // O `componentStack` do React é montado com o nome do componente, e nome
  // minificado vira "at tn" -- chega registro de erro e ele não diz onde
  // quebrou, que é o mesmo que não chegar. A alternativa seria publicar
  // sourcemap, mas isso entrega o código-fonte a quem abrir o navegador.
  // Isto custa alguns KB e resolve sem expor nada.
  esbuild: {
    keepNames: true,
  },
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/public"),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // Separa os vendors grandes e estáveis em chunks próprios: mudam pouco,
        // então o navegador reaproveita o cache entre deploys em vez de rebaixar
        // o bundle inteiro a cada alteração de código da aplicação.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("@clerk")) return "clerk";
          if (id.includes("@tanstack")) return "tanstack";
          if (
            id.includes("/react-dom/") ||
            id.includes("/react/") ||
            id.includes("/scheduler/")
          ) {
            return "react-vendor";
          }
        },
      },
    },
  },
  server: {
    port,
    strictPort: true,
    host: "0.0.0.0",
    allowedHosts: true,
    headers: process.env.NODE_ENV !== "production" ? {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Pragma": "no-cache",
    } : {},
    fs: {
      strict: true,
    },
  },
  preview: {
    port,
    host: "0.0.0.0",
    allowedHosts: true,
  },
});
