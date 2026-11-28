// Onde a API está e com que credenciais o teste fala com ela.
// Os valores padrão são os segredos FICTÍCIOS do ambiente local da API (públicos no repositório dela).
// No CI a API roda em modo produção com segredos próprios, passados por variável de ambiente.

export const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

export const CLIENTE = {
  client_id: __ENV.API_CLIENT_ID || 'qa-lab',
  client_secret: __ENV.API_CLIENT_SECRET || 'segredo-local-123',
};

export const SEGREDO_PIX = __ENV.PIX_WEBHOOK_SECRET || 'pix-segredo-local';
