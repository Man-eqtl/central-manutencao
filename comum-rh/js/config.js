// Configuração comum do Acompanhamento de Rotina e do Banco de Horas (pastas rotina/ e banco-de-horas/ da Central)
// Use o MESMO projeto do Supabase do Banco de Horas.
// A chave anon/publishable pode ficar aqui (ela é pública; quem protege os dados são as regras do banco).
// NUNCA coloque a chave "service_role"/"secret" neste arquivo.
window.CONFIG = {
  SUPABASE_URL: 'https://bbhgtflzxzttvrvahzkm.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_hh9DAmkC7wBr-yFiCJAe4Q_2erkIfO3',
  DOMINIO_EMAIL: 'equatorialenergia.com.br',


  // Por quantos dias os arquivos de evidência da Rotina ficam guardados
  DIAS_GUARDA_EVIDENCIA: 45,

  // Endereço da Central de Manutenção (estas pastas ficam dentro dela)
  CENTRAL_URL: '../',


  // Recuperação de senha por e-mail: só ligue (true) depois de configurar um SMTP próprio no Supabase.
  RECUPERACAO_POR_EMAIL: false,

  // Atalhos da seção "Outros sistemas" na tela inicial (deixe a lista vazia para esconder)
  LINKS: [
    // { titulo: 'Painel de reincidências', descricao: 'Tratativas dos líderes no bot', url: 'https://...' },
  ],
};
