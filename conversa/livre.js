// A agenda automática consulta as faixas do banco e reserva a conversa com link de chamada.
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
      } catch (e) {
        if (d.somenteAutomatico) throw e;
      }
      if (d.somenteAutomatico) return { horarios: [] };
      modo = 'manual';
      return { horarios: livres };
    }
    if (d.acao === 'ver' || d.acao === 'cancelar') return api(d.acao, { chave: d.chave });
    if (d.acao === 'remarcar') return api(d.acao, { chave: d.chave, inicio: d.inicio });
    if (modo === 'auto') {
      const mensagem = [d.telefone && `WhatsApp: ${d.telefone}`, d.cliente && 'Já é cliente.', d.mensagem].filter(Boolean).join('\n\n');
      const r = await api('agendar', { inicio: d.inicio, nome: d.nome, email: d.email, empresa: d.empresa, mensagem, turnstile: '', site: d.site });
      if (!r.chave || !r.meet) throw new Error('Não consegui confirmar agora. Tente de novo.');
      return { ...r, auto: true };
    }
    return { ...livres.find(h => h.inicio === d.inicio) };
  }

  function arquivoAgenda({ inicio, fim, meet, gerenciar }) {
    const data = iso => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const escapar = texto => texto.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[;,]/g, '\\$&');
    const linhas = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//João Groote//Agenda//PT-BR', 'BEGIN:VEVENT',
      'UID:' + escapar(new URL(meet).pathname.slice(1)) + '@zgroote.github.io',
      'DTSTAMP:' + data(Date.now()), 'DTSTART:' + data(inicio), 'DTEND:' + data(fim),
      'SUMMARY:Conversa com João Groote', 'LOCATION:' + escapar(meet),
      'DESCRIPTION:' + escapar('Entrar na chamada: ' + meet + '\nRemarcar ou cancelar: ' + gerenciar),
      'END:VEVENT', 'END:VCALENDAR',
    ];
    const codificador = new TextEncoder();
    const conteudo = linhas.map(linha => {
      let resultado = '', tamanho = 0;
      for (const caractere of linha) {
        const bytes = codificador.encode(caractere).length;
        if (tamanho + bytes > 75) { resultado += '\r\n '; tamanho = 1; }
        resultado += caractere;
        tamanho += bytes;
      }
      return resultado;
    }).join('\r\n') + '\r\n';
    return new Blob([conteudo], { type: 'text/calendar;charset=utf-8' });
  }

  window.agendaLivre = { chamar, arquivoAgenda, EMAIL, WHATSAPP, modo: () => modo };
})();
