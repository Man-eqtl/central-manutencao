// Configuração da Central de Manutenção
// Use o MESMO projeto do Supabase do Banco de Horas / Painel de Gestão.
// Supabase → Project Settings → API Keys: copie a Project URL e a chave "anon public" (ou "publishable").
// Essa chave pode ficar aqui: ela é pública, quem protege os dados são as regras do banco.
// NUNCA coloque a chave "service_role" / "secret" neste arquivo.
window.CONFIG = {
  SUPABASE_URL: 'https://bbhgtflzxzttvrvahzkm.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_hh9DAmkC7wBr-yFiCJAe4Q_2erkIfO3',
  DOMINIO_EMAIL: 'equatorialenergia.com.br',

  NOME: 'Central de Manutenção',
  SUBTITULO: 'Gerência de Manutenção · Super Sul',

  // Nome da função de acesso no Supabase (Edge Functions → .../functions/v1/NOME)
  FUNCAO_ACESSO: 'central-acesso',

  // Logo do topo (opcional). Ex.: suba img/logo.png no repositório e escreva 'img/logo.png'.
  LOGO_URL: '',

  // Endereço do Painel de Gestão (Rotina e Banco de Horas), usado nos atalhos da tela de acessos
  PORTAL_URL: '../painel-rh/',

  // Quem vê o botão "Copiar para o WhatsApp" e a opção de ocultar as setas de variação
  // (Pareceres, Obrigações de fazer e Reclamações). Como o repositório é público, o e-mail de login
  // não fica escrito aqui: fica a "impressão" SHA-256 do e-mail em minúsculas. Para incluir alguém,
  // gere no terminal:  printf '%s' 'nome@equatorialenergia.com.br' | sha256sum
  // Se a lista ficar vazia, os botões aparecem só para quem é administrador da Central.
  WHATSAPP_USUARIOS: ['f4f0095aa65a8f87f164dccb8f11e5968a93c7cb80bd8bac09a8ae93d1e9dbbd'],
};
