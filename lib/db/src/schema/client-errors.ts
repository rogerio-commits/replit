import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";

/**
 * Erro de tela que estourou no navegador de alguém.
 *
 * Existe porque "quem está na tela é a única testemunha" é uma dependência ruim.
 * O `ErroDePagina` já mostrava versão, página, hora e mensagem com botão de
 * copiar — mas isso só funciona se a pessoa copiar, mandar e a mensagem
 * sobreviver ao caminho. Com um instalador em obra, no celular, no meio do
 * serviço, isso não acontece: ele recarrega, segue o dia e o relato que chega
 * dias depois é "o sistema trava".
 *
 * Dez bugs "voltando" para a mesma pessoa é um sintoma, não dez. Sem este
 * registro, o gestor refaz correção que já está no ar, que foi exatamente o
 * que aconteceu em 11/12/2026.
 *
 * Só grava erro de RENDERIZAÇÃO (o que o boundary pega). Erro de chamada de API
 * não passa por aqui — aquele a tela já mostra com a mensagem do servidor.
 */
export const clientErrorsTable = pgTable(
  "client_errors",
  {
    id: serial("id").primaryKey(),
    /** Quem estava na tela. Nulo não acontece: a rota exige autenticação. */
    userId: integer("user_id").notNull(),
    email: text("email").notNull().default(""),
    /**
     * `pagina` (a área de conteúdo quebrou, o menu seguiu de pé) ou `aplicacao`
     * (a casca quebrou). O segundo é mais grave: não há para onde navegar.
     */
    escopo: text("escopo").notNull().default("pagina"),
    /** Rota em que estourou. Nulo no escopo de aplicação, onde não há rota. */
    rota: text("rota"),
    mensagem: text("mensagem").notNull(),
    /** `componentStack` do React: diz QUAL componente quebrou. Truncado. */
    pilha: text("pilha"),
    /**
     * Commit do bundle que a aba rodava. É o que separa "bug real" de "aba
     * velha" — sem isso os dois são indistinguíveis.
     */
    appVersion: text("app_version"),
    userAgent: text("user_agent"),
    criadoEm: timestamp("criado_em", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("client_errors_criado_em_idx").on(t.criadoEm)],
);

export type ClientError = typeof clientErrorsTable.$inferSelect;
