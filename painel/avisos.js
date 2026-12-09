export function prepararAvisos({ url, chave, auth }) {
  const id = nome => document.getElementById(nome);
  const ativar = id('ativar-avisos');
  const testar = id('testar-avisos');
  const desativar = id('desativar-avisos');
  const tentar = id('recarregar-avisos');
  const botoes = [ativar, testar, desativar, tentar];
  const estado = id('avisos-estado');
  const erro = id('avisos-erro');
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const suporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  let registro, inscricao, chavePublica;
  function registrar() {
    return navigator.serviceWorker.register('./sw.js', { scope: './' });
  }
  if ('serviceWorker' in navigator) void registrar().catch(() => {});

  async function api(dados) {
    const sessao = window.sessaoFresca ? await window.sessaoFresca() : (await auth.getSession()).data.session;
    if (!sessao) throw new Error('Sessão indisponível.');
    const headers = { apikey: chave, Authorization: 'Bearer ' + sessao.access_token };
    const resposta = await fetch(url, dados ? {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(dados),
    } : { headers });
    if (!resposta.ok) throw new Error('Serviço de avisos indisponível.');
    return resposta.json();
  }

  function mostrarEstado() {
    const bloqueado = Notification.permission === 'denied';
    estado.textContent = bloqueado ? 'Avisos bloqueados nas configurações do navegador.'
      : inscricao ? 'Avisos ativos neste aparelho.' : 'Avisos desativados neste aparelho.';
    ativar.hidden = Boolean(inscricao) || bloqueado;
    testar.hidden = !inscricao || bloqueado;
    desativar.hidden = !inscricao;
  }

  async function operar(acao, mensagem) {
    erro.textContent = '';
    for (const botao of botoes) botao.disabled = true;
    try { await acao(); }
    catch { erro.textContent = mensagem; }
    finally { for (const botao of botoes) botao.disabled = false; }
  }

  async function atualizar() {
    for (const botao of botoes) botao.hidden = true;
    erro.textContent = '';
    if (ios && !instalado) {
      id('avisos-ios').hidden = false;
      estado.textContent = 'Instale o painel na Tela de Início para ativar os avisos.';
      return;
    }
    if (!suporta) {
      estado.textContent = 'Este navegador não oferece avisos por push.';
      return;
    }
    estado.textContent = 'Verificando avisos…';
    await operar(async () => {
      try {
        await registrar();
        registro = await navigator.serviceWorker.ready;
        inscricao = await registro.pushManager.getSubscription();
        if (!inscricao && Notification.permission !== 'denied') {
          const { publica } = await api();
          const base64 = publica.replace(/-/g, '+').replace(/_/g, '/');
          chavePublica = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
        }
        mostrarEstado();
      } catch (falha) {
        estado.textContent = '';
        tentar.hidden = false;
        throw falha;
      }
    }, 'Não foi possível preparar os avisos. Tente novamente.');
  }

  ativar.addEventListener('click', async () => {
    await operar(async () => {
      if (await Notification.requestPermission() !== 'granted') {
        mostrarEstado();
        if (Notification.permission === 'default') erro.textContent = 'Permita as notificações para ativar os avisos.';
        return;
      }
      const anterior = await registro.pushManager.getSubscription();
      const nova = anterior ?? await registro.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: chavePublica,
      });
      try {
        const { endpoint, keys } = nova.toJSON();
        await api({ acao: 'inscrever', endpoint, p256dh: keys.p256dh, auth: keys.auth,
          aparelho: navigator.userAgent.slice(0, 180) });
      } catch (falha) {
        if (!anterior) await nova.unsubscribe().catch(() => {});
        throw falha;
      }
      inscricao = nova;
      mostrarEstado();
    }, 'Não foi possível ativar os avisos. Tente novamente.');
    if (!testar.hidden) testar.focus();
  });

  testar.addEventListener('click', () => operar(async () => {
    await api({ acao: 'teste' });
    estado.textContent = 'Aviso de teste solicitado para os aparelhos inscritos.';
  }, 'Não foi possível enviar o aviso de teste. Tente novamente.'));

  desativar.addEventListener('click', () => operar(async () => {
    await api({ acao: 'remover', endpoint: inscricao.endpoint });
    await inscricao.unsubscribe();
    inscricao = null;
    await atualizar();
    if (!ativar.hidden) ativar.focus();
  }, 'Não foi possível desativar os avisos. Tente novamente.'));

  tentar.addEventListener('click', atualizar);
  return { atualizar };
}
