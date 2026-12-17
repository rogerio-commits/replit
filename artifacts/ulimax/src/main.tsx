import { createRoot } from "react-dom/client";
import { setAppVersion } from "@workspace/api-client-react";
import { ErroBoundary } from "@/components/erro-boundary";
import { instalarCapturaGlobal } from "@/lib/relatar-erro";
import { protegerContraTradutor } from "@/lib/dom-tradutor";
import App from "./App";
import "./index.css";

// Toda chamada da API passa a dizer qual código a está fazendo. É assim que o
// gestor vê, na tela de acessos, quem já está rodando a correção e quem está
// numa aba aberta há dias — sem precisar perguntar a ninguém.
setAppVersion(__APP_VERSION__);

// O boundary abaixo só pega erro de RENDERIZAÇÃO. Erro dentro de um `onClick`,
// promessa rejeitada sem `catch` e falha de `import()` fora do render passam
// direto por ele -- e o sintoma desses é o pior de investigar, porque a tela
// não quebra: ela simplesmente não faz nada. "Clico e não acontece" é isso.
// Instalado antes de montar, para pegar também o que estourar na subida.
instalarCapturaGlobal();

// Antes de montar: o tradutor do navegador troca o pai de nós de texto que o
// React controla, e o removeChild seguinte mata a RAIZ -- tela congelada, menu
// que não responde, só recarregar resolve. Isto torna a operação tolerante em
// vez de fatal, e registra toda vez que atua. Deixa a tradução funcionar para
// quem precisa dela, que é o ponto: proibir tradução seria trocar um bug nosso
// por uma barreira de acessibilidade.
protegerContraTradutor();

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
