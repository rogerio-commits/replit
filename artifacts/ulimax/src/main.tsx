import { createRoot } from "react-dom/client";
import { setAppVersion } from "@workspace/api-client-react";
import { ErroBoundary } from "@/components/erro-boundary";
import App from "./App";
import "./index.css";

// Toda chamada da API passa a dizer qual código a está fazendo. É assim que o
// gestor vê, na tela de acessos, quem já está rodando a correção e quem está
// numa aba aberta há dias — sem precisar perguntar a ninguém.
setAppVersion(__APP_VERSION__);

// Boundary da raiz, fora de tudo: pega erro no `Layout`, no roteador e no
// provedor de autenticação — lugares onde o boundary da área de conteúdo não
// alcança e o resultado era tela branca sem explicação. Sem `rota` de
// propósito: se a casca quebrou, não há para onde navegar, e recarregar é a
// única saída honesta.
createRoot(document.getElementById("root")!).render(
  <ErroBoundary escopo="aplicacao">
    <App />
  </ErroBoundary>,
);
