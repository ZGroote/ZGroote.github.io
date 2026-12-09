// Agenda sem servidor: todos os horários de dia útil ficam livres.
// O pedido vai pela mensagem de WhatsApp ou e-mail que a pessoa envia; João confirma na mão.
(() => {
  const EMAIL = 'jaogroote@gmail.com';
  const WHATSAPP = '5516981288075'; // só dígitos, com DDI e DDD (ex.: 5561900000000). Vazio esconde o botão.
  const HORAS = [9, 10, 11, 14, 15, 16, 17];
  const horarios = [];
  for (let n = 1; n <= 30; n++) {
    const dia = new Date(Date.now() + n * 864e5).toLocaleDateString('sv', { timeZone: 'America/Sao_Paulo' });
    const semana = new Date(dia + 'T12:00:00-03:00').getUTCDay();
    if (semana === 0 || semana === 6) continue;
    for (const h of HORAS) {
      const inicio = new Date(`${dia}T${String(h).padStart(2, '0')}:00:00-03:00`);
      horarios.push({ inicio: inicio.toISOString(), fim: new Date(+inicio + 36e5).toISOString() });
    }
  }
  const chamar = async d => d.acao === 'horarios' ? { horarios } : { ...horarios.find(h => h.inicio === d.inicio) };
  window.agendaLivre = { chamar, EMAIL, WHATSAPP };
})();
