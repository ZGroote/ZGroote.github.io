// Agenda do cartão. Primeiro tenta a agenda automática do portfólio (Supabase + Google Agenda):
// horário livre de verdade, evento criado, Meet e e-mail saindo sozinhos.
// Se ela estiver fechada ou fora do ar, cai no modo manual: todos os dias úteis livres e o pedido
// vai pela mensagem de WhatsApp ou e-mail que a pessoa envia.
(() => {
  const EMAIL = 'jaogroote@gmail.com';
  const WHATSAPP = '5516981288075'; // só dígitos, com DDI e DDD. Vazio esconde o botão.
  const API = 'https://yxfkradfwsiyswulbltt.supabase.co/functions/v1/agenda';
  const CHAVE = 'sb_publishable_7SJ4MC0czCZX_V7bsOdaLg_RIJquDZ0'; // chave publicável; quem protege é a função
  const MEIA_HORA = 30 * 6e4;

  const livres = [];
  for (let n = 1; n <= 30; n++) {
    const dia = new Date(Date.now() + n * 864e5).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
    if ([0, 6].includes(new Date(dia + 'T12:00:00-03:00').getUTCDay())) continue;
    for (const h of [9, 10, 11, 14, 15, 16, 17]) {
      const inicio = new Date(`${dia}T${String(h).padStart(2, '0')}:00:00-03:00`);
      livres.push({ inicio: inicio.toISOString(), fim: new Date(+inicio + 36e5).toISOString() });
    }
  }

  async function api(acao, dados = {}) {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CHAVE }, body: JSON.stringify({ acao, ...dados }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.erro) throw Object.assign(new Error(j.erro || 'Não consegui confirmar agora. Tente de novo.'), { status: r.status, codigo: j.codigo });
    return j;
  }

  let modo = 'manual';
  async function chamar(d) {
    if (d.acao === 'horarios') {
      try {
        const r = await api('horarios');
        if (!r.fechado && r.horarios?.length) { modo = 'auto'; return { horarios: r.horarios.map(i => ({ inicio: i, fim: new Date(Date.parse(i) + MEIA_HORA).toISOString() })) }; }
      } catch (e) { /* sem agenda automática: segue no manual */ }
      modo = 'manual';
      return { horarios: livres };
    }
    if (modo === 'auto') {
      const mensagem = [d.telefone && `WhatsApp: ${d.telefone}`, d.cliente && 'Já é cliente.', d.mensagem].filter(Boolean).join('\n\n');
      const r = await api('agendar', { inicio: d.inicio, nome: d.nome, email: d.email, empresa: d.empresa, mensagem, turnstile: '', site: d.site });
      return { ...r, auto: true };
    }
    return { ...livres.find(h => h.inicio === d.inicio) };
  }

  window.agendaLivre = { chamar, EMAIL, WHATSAPP, modo: () => modo };
})();
