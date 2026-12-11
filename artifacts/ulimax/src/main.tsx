import { createRoot } from "react-dom/client";
import { setAppVersion } from "@workspace/api-client-react";
import App from "./App";
import "./index.css";

// Toda chamada da API passa a dizer qual código a está fazendo. É assim que o
// gestor vê, na tela de acessos, quem já está rodando a correção e quem está
// numa aba aberta há dias — sem precisar perguntar a ninguém.
setAppVersion(__APP_VERSION__);

createRoot(document.getElementById("root")!).render(<App />);
