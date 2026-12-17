/**
 * Constantes substituídas pelo Vite em tempo de build (`define` no
 * vite.config.ts). Não existem em tempo de execução: o valor literal entra
 * no bundle, então o que a aba mostra é a identidade do código que ela
 * carregou — não pode divergir nem ficar desatualizado.
 */
declare const __APP_VERSION__: string;

/**
 * Este arquivo é um script global de propósito: sem `import`/`export` no topo,
 * para que `__APP_VERSION__` continue global. Por isso o `interface Window`
 * abaixo mescla direto com o do DOM, sem precisar de `declare global`.
 */
interface Window {
  /**
   * Token de sessão do Clerk, publicado pelo `ClerkAuthTokenBridge` para o
   * `ErroBoundary` alcançar sem import.
   *
   * O boundary é a última tela antes do branco e não importa nada além do
   * React — nem o Clerk, nem a camada de dados, que podem ser justamente o que
   * quebrou. Mas o aviso de erro precisa autenticar, senão o servidor não sabe
   * de quem é a tela. Ausente antes de entrar e depois de sair.
   */
  __ulimaxToken?: () => Promise<string | null>;
}
