import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { prepararAvisos } from './avisos.js';
import { prepararArquivos } from './arquivos.js';
const SUPABASE_URL = 'https://yxfkradfwsiyswulbltt.supabase.co';
const SUPABASE_KEY = 'sb_publishable_7SJ4MC0czCZX_V7bsOdaLg_RIJquDZ0';
const abas = ['funil', 'clientes', 'links', 'telemetria', 'agenda'];
const areasDeDados = { funil: 'o funil', clientes: 'os clientes', links: 'os links', telemetria: 'a telemetria' };

const tipoLink = new URLSearchParams(location.hash.slice(1)).get('type');
const linkDeSenha = tipoLink === 'invite' || tipoLink === 'recovery';
const cliente = createClient(SUPABASE_URL, SUPABASE_KEY);
const { auth } = cliente;
const avisos = prepararAvisos({ url: SUPABASE_URL + '/functions/v1/avisos', chave: SUPABASE_KEY, auth });
const $ = id => document.getElementById(id);
const texto = (id, valor = '') => { $(id).textContent = valor; };
const dias = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const campos = 'id,inicio,fim,nome,email,empresa,mensagem,meet_url,status,criado_em';
const dataBrasilia = (iso, opcoes) => new Date(iso).toLocaleString('pt-BR', { ...opcoes, timeZone: 'America/Sao_Paulo' });
const arquivosClientes = prepararArquivos({
  bucket: cliente.storage.from('clientes'), origem: SUPABASE_URL, extrair, elemento, botao, dataBrasilia,
});
const tamanhoPagina = 20;
const dialogo = $('cancelamento');
let sessao, fator, autorizado = false, ocupado = false;
let redefinirSenha = linkDeSenha;
const senhaPendente = 'painel:definir-senha';
let corte, pagina = 0, cancelarId;

// Renova o token com folga: se o relógio do aparelho estiver atrasado, o token já venceu no servidor
// enquanto o navegador acha que ainda vale (dava 401 no painel e na telemetria).
// ponytail: margem fixa de 10 min; aparelho com relógio mais de 10 min atrasado ainda falha.
async function sessaoFresca() {
  const { session } = extrair(await auth.getSession());
  if (!session || session.expires_at * 1000 - Date.now() > 10 * 60e3) return session;
  return extrair(await auth.refreshSession()).session;
}
window.sessaoFresca = sessaoFresca;

function extrair({ data, error }) {
  if (error) throw error;
  return data;
}

function fecharArea() {
  autorizado = false;
  abaAtual = undefined;
  agendaCarregada = false;
  $('area').hidden = true;
  dialogo.close();
  $('editor').close();
  fichaId = null;
  listaClientes = null;
  $('excluir-cliente').close();
  $('buscar-cliente').value = $('status-cliente').value = '';
  for (const id of Object.keys(areasDeDados)) {
    delete requisicoes[id];
    $(id + '-dados').replaceChildren();
    texto(id + '-status');
  }
  cancelarId = null;
  for (const id of ['proximas', 'historico', 'faixas']) $(id).replaceChildren();
  $('nova-faixa').reset();
  for (const id of ['conversas-erro', 'faixas-erro', 'conversas-status', 'faixas-status']) texto(id);
}

function exibir(id, foco = false) {
  for (const painel of ['login', 'nova-senha', 'verificacao', 'area']) $(painel).hidden = painel !== id;
  $('sair').hidden = !sessao;
  $('tentar').hidden = true;
  texto('estado');
  if (foco) ($(id).querySelector('h2') || $(id)).focus();
}

function limparCadastro() {
  $('cadastro').hidden = true;
  $('qr').removeAttribute('src');
  texto('chave');
  $('verificacao').reset();
  fator = null;
}

async function abrirSessao(atual, foco) {
  fecharArea();
  limparCadastro();
  sessao = atual;
  if (!sessao) { exibir('login', foco); return; }
  if (redefinirSenha || sessionStorage.getItem(senhaPendente) === sessao.user.id) {
    sessionStorage.setItem(senhaPendente, sessao.user.id);
    exibir('nova-senha', foco);
    return;
  }
  exibir('area');
  $('area').hidden = true;
  texto('estado', 'Verificando acesso ao Painel…');
  const nivel = extrair(await auth.mfa.getAuthenticatorAssuranceLevel());
  if (nivel.currentLevel !== 'aal2') {
    const { totp, all } = extrair(await auth.mfa.listFactors());
    fator = totp.find(item => item.status === 'verified')?.id;
    if (!fator) {
      for (const item of all.filter(item => item.factor_type === 'totp' && item.status === 'unverified')) {
        extrair(await auth.mfa.unenroll({ factorId: item.id }));
      }
      const cadastro = extrair(await auth.mfa.enroll({ factorType: 'totp' }));
      fator = cadastro.id;
      $('qr').src = cadastro.totp.qr_code;
      texto('chave', cadastro.totp.secret);
      $('cadastro').hidden = false;
    }
    exibir('verificacao', foco);
    return;
  }

  const acesso = await cliente.from('admins').select('user_id').eq('user_id', sessao.user.id).maybeSingle();
  if (!extrair(acesso)) {
    await auth.signOut({ scope: 'local' });
    await abrirSessao(null, true);
    texto('erro-sessao', 'Sem acesso');
    return;
  }
  autorizado = true;
  exibir('area');
  selecionarAba(location.hash === '#agenda' ? 'agenda' : 'funil', foco);
}

async function executar(destino, controles, acao, mensagem = 'Não foi possível concluir. Tente novamente.') {
  controles = controles.filter(item => !item.disabled);
  texto(destino);
  for (const item of controles) item.disabled = true;
  try {
    await acao();
  } catch {
    if (destino === 'conversas-erro' && $('conversas-status').textContent === 'Carregando conversas…') texto('conversas-status');
    texto(destino, mensagem);
    if (destino === 'erro-sessao' && $('login').hidden && $('nova-senha').hidden && $('verificacao').hidden && !autorizado) {
      texto('estado');
      $('tentar').hidden = false;
    }
  } finally {
    for (const item of controles) item.disabled = false;
  }
}

async function sessaoEm(acao, controles = [], mensagem) {
  if (ocupado) return;
  ocupado = true;
  try { await executar('erro-sessao', [$('sair'), ...controles], acao, mensagem); }
  finally { ocupado = false; }
}

async function restaurar(foco = false) {
  const resultado = redefinirSenha ? await auth.getSession() : await sessaoFresca().then(session => ({ data: { session }, error: null }), error => ({ data: { session: null }, error }));
  if (redefinirSenha && location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  if (redefinirSenha && (resultado.error || !resultado.data.session)) {
    redefinirSenha = false;
    await abrirSessao(null, true);
    texto('erro-sessao', 'O link expirou ou é inválido. Solicite outro em “Esqueci minha senha”.');
    return;
  }
  if (!redefinirSenha && resultado.error) {   // não deu para renovar: volta ao login em vez de travar no erro
    await auth.signOut({ scope: 'local' }).catch(() => {});
    await abrirSessao(null, true);
    texto('erro-sessao', 'Sua sessão expirou. Entre de novo.');
    return;
  }
  const { session } = extrair(resultado);
  await abrirSessao(session, foco || redefinirSenha);
}

$('login').addEventListener('submit', e => {
  e.preventDefault();
  const form = new FormData(e.currentTarget);
  sessaoEm(async () => {
    let resultado;
    try {
      resultado = extrair(await auth.signInWithPassword({ email: form.get('email').trim(), password: form.get('senha') }));
    } catch {
      texto('erro-sessao', 'Não foi possível entrar. Confira o e-mail, a senha e a conexão.');
      return;
    }
    $('login').reset();
    await abrirSessao(resultado.session, true);
  }, [...$('login').querySelectorAll('button')]);
});

$('esqueci').addEventListener('click', () => {
  const email = $('email');
  texto('estado');
  texto('erro-sessao');
  if (!email.validity.valid) {
    texto('erro-sessao', 'Informe seu e-mail para solicitar um link.');
    email.focus();
    return;
  }
  sessaoEm(async () => {
    await auth.resetPasswordForEmail(email.value.trim(), {
      redirectTo: location.origin + location.pathname,
    }).catch(() => {});
    texto('estado', 'Se a conta existir, enviamos um link.');
  }, [...$('login').querySelectorAll('button')]);
});

$('nova-senha').addEventListener('submit', e => {
  e.preventDefault();
  const form = e.currentTarget;
  const password = $('senha-nova').value;
  if (password.length < 12 || password !== $('senha-confirmacao').value) {
    texto('erro-sessao', 'Use pelo menos 12 caracteres e confirme a mesma senha.');
    $('senha-confirmacao').focus();
    return;
  }
  sessaoEm(async () => {
    extrair(await auth.updateUser({ password }));
    redefinirSenha = false;
    sessionStorage.removeItem(senhaPendente);
    form.reset();
    await restaurar(true);
  }, [form.querySelector('button')], 'Não foi possível salvar a senha. Tente novamente.');
});

$('verificacao').addEventListener('submit', e => {
  e.preventDefault();
  sessaoEm(async () => {
    try {
      extrair(await auth.mfa.challengeAndVerify({ factorId: fator, code: $('codigo').value }));
    } catch {
      texto('erro-sessao', 'Não foi possível confirmar o código. Confira o código atual no autenticador e tente novamente.');
      return;
    }
    await restaurar(true);
  }, [$('verificacao').querySelector('button')]);
});

$('tentar').addEventListener('click', () => sessaoEm(() => restaurar(true), [$('tentar')]));
$('sair').addEventListener('click', () => sessaoEm(async () => {
  extrair(await auth.signOut());
  redefinirSenha = false;
  $('nova-senha').reset();
  await abrirSessao(null, true);
}));

auth.onAuthStateChange((evento, atual) => {
  if (evento === 'PASSWORD_RECOVERY') {
    redefinirSenha = true;
    setTimeout(() => {
      if (redefinirSenha && !ocupado) void sessaoEm(() => restaurar(true));
    }, 0);
  }
  if (evento === 'TOKEN_REFRESHED' && sessao?.user.id === atual?.user.id) sessao = atual;
  if (evento === 'SIGNED_OUT' && !ocupado) {
    redefinirSenha = false;
    $('nova-senha').reset();
    texto('erro-sessao');
    void abrirSessao(null, true);
  }
});

let abaAtual;
let agendaCarregada = false;
function selecionarAba(id, foco = false) {
  if (autorizado) sessaoFresca().catch(() => {});
  const mudou = abaAtual !== id;
  abaAtual = id;
  for (const nome of abas) {
    const ativa = nome === id;
    $('aba-' + nome).setAttribute('aria-selected', ativa);
    $('aba-' + nome).tabIndex = ativa ? 0 : -1;
    $(nome).hidden = !ativa;
  }
  if (foco) $('aba-' + id).focus();
  if (!mudou && id !== 'agenda') return;
  if (id === 'funil') void carregar('funil', carregarFunil);
  if (id === 'clientes') return abrirClientes(fichaId, foco && Boolean(fichaId));
  if (id === 'links') void carregar('links', carregarLinks);
  if (id === 'telemetria') void carregarTelemetria();
  if (id === 'agenda' && !agendaCarregada) {
    agendaCarregada = true;
    void executar('conversas-erro', [], carregarConversas, 'Não foi possível carregar as conversas.');
    void executar('faixas-erro', [], carregarFaixas, 'Não foi possível carregar a disponibilidade.');
    void avisos.atualizar();
  }
}

window.addEventListener('hashchange', () => {
  if (autorizado && location.hash === '#agenda') selecionarAba('agenda', true);
});

for (const [indice, id] of abas.entries()) {
  const aba = $('aba-' + id);
  aba.addEventListener('click', () => selecionarAba(id));
  aba.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const passo = e.key === 'ArrowLeft' ? -1 : 1;
    const destino = e.key === 'Home' ? abas[0] : e.key === 'End' ? abas.at(-1)
      : abas[(indice + passo + abas.length) % abas.length];
    selecionarAba(destino, true);
  });
}

function elemento(tag, conteudo, classe) {
  const item = document.createElement(tag);
  if (conteudo) item.textContent = conteudo;
  if (classe) item.className = classe;
  return item;
}

function botao(rotulo, acao) {
  const b = elemento('button', rotulo, 'btn btn-ghost');
  b.type = 'button';
  b.addEventListener('click', acao);
  return b;
}

function itemConversa(conversa, futura) {
  const li = elemento('li');
  const dia = dataBrasilia(conversa.inicio, { dateStyle: 'long', timeStyle: 'short' });
  const fim = dataBrasilia(conversa.fim, { timeStyle: 'short' });
  const data = elemento('time', `${dia} – ${fim} (Brasília)`, 'muted');
  data.dateTime = conversa.inicio;
  li.append(elemento('strong', conversa.nome), data, elemento('p', [conversa.email, conversa.empresa].filter(Boolean).join(' · ')));
  if (conversa.mensagem) li.append(elemento('p', conversa.mensagem));
  if (conversa.status === 'cancelada') li.append(elemento('p', 'Cancelada', 'muted'));
  const acoes = elemento('div', '', 'painel-acoes');
  const chamada = enderecoWeb(conversa.meet_url);
  if (chamada?.startsWith('https://')) {
    const link = elemento('a', 'Entrar na chamada', 'btn btn-ghost');
    link.href = chamada;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    acoes.append(link);
  }
  if (futura) {
    const cancelar = botao('Cancelar', () => {
      cancelarId = conversa.id;
      dialogo.returnValue = '';
      dialogo.showModal();
    });
    cancelar.setAttribute('aria-label', `Cancelar conversa com ${conversa.nome}`);
    acoes.append(cancelar);
  }
  if (acoes.childElementCount) li.append(acoes);
  return li;
}

async function carregarConversas(aviso) {
  corte = new Date().toISOString();
  pagina = 0;
  $('mais').hidden = true;
  texto('conversas-status', 'Carregando conversas…');
  const proximas = extrair(await cliente.from('conversas').select(campos)
    .eq('status', 'confirmada').gte('inicio', corte).order('inicio').order('id'));
  if (!autorizado) return;
  $('proximas').replaceChildren(...(proximas.length ? proximas.map(c => itemConversa(c, true)) : [elemento('li', 'Nenhuma conversa próxima.', 'muted')]));
  await carregarHistorico(true, aviso);
}

async function carregarHistorico(reiniciar, aviso) {
  const inicio = pagina * tamanhoPagina;
  const historico = extrair(await cliente.from('conversas').select(campos)
    .or(`inicio.lt.${corte},status.eq.cancelada`).order('inicio', { ascending: false }).order('id')
    .range(inicio, inicio + tamanhoPagina));
  if (!autorizado) return;
  const itens = historico.slice(0, tamanhoPagina).map(c => itemConversa(c, false));
  const quantidade = itens.length;
  if (reiniciar) $('historico').replaceChildren();
  if (!itens.length && reiniciar) itens.push(elemento('li', 'Nenhuma conversa no histórico.', 'muted'));
  $('historico').append(...itens);
  $('mais').hidden = historico.length <= tamanhoPagina;
  pagina++;
  texto('conversas-status', aviso || (reiniciar ? '' : `${quantidade} conversas carregadas.`));
}

$('mais').addEventListener('click', () => executar('conversas-erro', [$('mais')], () => carregarHistorico(false)));
dialogo.addEventListener('close', () => {
  const id = cancelarId;
  cancelarId = null;
  if (!autorizado || !id || dialogo.returnValue !== 'cancelar') return;
  const controles = [...$('proximas').querySelectorAll('button'), $('mais')];
  void executar('conversas-erro', controles, async () => {
    const linha = extrair(await cliente.from('conversas').update({ status: 'cancelada' })
      .eq('id', id).eq('status', 'confirmada').select('id').maybeSingle());
    if (!linha) {
      await carregarConversas('A conversa já foi alterada. Confira a lista atualizada.');
      return;
    }
    await carregarConversas('Conversa cancelada.');
  });
});

const formFaixa = $('nova-faixa');
$('dia').append(...dias.map((nome, i) => new Option(nome, i)));
async function carregarFaixas(aviso) {
  const faixas = extrair(await cliente.from('disponibilidade').select('id,dia_semana,inicio,fim').order('dia_semana').order('inicio').order('id'));
  if (!autorizado) return;
  $('faixas').replaceChildren(...faixas.map(faixa => {
    const rotulo = `${dias[faixa.dia_semana]} · ${faixa.inicio.slice(0, 5)}–${faixa.fim.slice(0, 5)}`;
    const li = elemento('li');
    const remover = botao('Remover faixa', () => executar('faixas-erro', [...formFaixa.elements, ...$('faixas').querySelectorAll('button')], async () => {
      extrair(await cliente.from('disponibilidade').delete().eq('id', faixa.id));
      await carregarFaixas('Faixa removida.');
      if (autorizado) $('dia').focus();
    }));
    remover.setAttribute('aria-label', `Remover faixa de ${rotulo}`);
    li.append(elemento('strong', rotulo), remover);
    return li;
  }));
  texto('faixas-status', aviso || (faixas.length ? '' : 'Nenhuma faixa de disponibilidade cadastrada.'));
  if (aviso && !faixas.length) texto('faixas-status', `${aviso} Nenhuma faixa de disponibilidade cadastrada.`);
}

formFaixa.addEventListener('submit', e => {
  e.preventDefault();
  const valores = new FormData(formFaixa);
  const inicio = valores.get('inicio'), fim = valores.get('fim');
  if (fim <= inicio) {
    texto('faixas-erro', 'O fim precisa ser depois do início.');
    $('fim').focus();
    return;
  }
  const controles = [...formFaixa.elements, ...$('faixas').querySelectorAll('button')];
  void executar('faixas-erro', controles, async () => {
    extrair(await cliente.from('disponibilidade').insert({ dia_semana: Number(valores.get('dia')), inicio, fim }));
    formFaixa.reset();
    await carregarFaixas('Faixa adicionada.');
  });
});

const etapas = { novo: 'Novo', conversa: 'Conversa', proposta: 'Proposta', fechado: 'Fechado', perdido: 'Perdido' };
const origens = { manual: 'Manual', agenda: 'Agenda', whatsapp: 'WhatsApp', indicacao: 'Indicação', site: 'Site' };
const servicos = { sites: 'Sites', 'landing-pages': 'Landing pages', sistemas: 'Sistemas', saas: 'SaaS', apps: 'Apps', outro: 'Outro' };
const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const edicao = $('editor');
const formulario = $('editor-form');
const requisicoes = {};
let salvarEditor;

async function carregar(id, buscar) {
  const alvo = $(id + '-dados');
  const pedido = requisicoes[id] = Symbol();
  const atual = () => autorizado && requisicoes[id] === pedido;
  alvo.replaceChildren();
  alvo.setAttribute('aria-busy', 'true');
  texto(id + '-status', 'Carregando…');
  try {
    const { conteudo, aviso } = await buscar();
    if (!atual()) return;
    alvo.replaceChildren(conteudo);
    texto(id + '-status', aviso);
  } catch {
    if (!atual()) return;
    texto(id + '-status', 'Não foi possível carregar ' + areasDeDados[id] + '.');
    alvo.replaceChildren(botao('Tentar novamente', () => carregar(id, buscar)));
  } finally {
    if (atual()) alvo.removeAttribute('aria-busy');
  }
}

function opcoes(lista, vazio) {
  return [
    ...(vazio ? [new Option(vazio, '')] : []),
    ...Object.entries(lista).map(([valor, rotulo]) => new Option(rotulo, valor)),
  ];
}

function campo(nome, rotulo, tipo, valor, obrigatorio = false) {
  const label = elemento('label', rotulo);
  const escolher = typeof tipo === 'object';
  const controle = elemento(escolher ? 'select' : tipo === 'textarea' ? 'textarea' : 'input');
  if (escolher) controle.append(...tipo);
  if (controle.tagName === 'INPUT') controle.type = tipo;
  controle.name = nome;
  controle.required = obrigatorio;
  if (tipo === 'checkbox') controle.checked = Boolean(valor);
  else controle.value = valor ?? '';
  if (tipo === 'number') controle.step = nome === 'valor' ? '0.01' : '1';
  label.append(controle);
  return label;
}

function editar(titulo, camposEditor, salvar) {
  texto('editor-titulo', titulo);
  texto('editor-erro');
  $('editor-campos').replaceChildren(...camposEditor);
  salvarEditor = salvar;
  edicao.showModal();
  $('editor-campos').querySelector('input,select,textarea').focus();
}

$('fechar-editor').addEventListener('click', () => edicao.close());
edicao.addEventListener('cancel', e => {
  if (formulario.querySelector('[type="submit"]').disabled) e.preventDefault();
});
formulario.addEventListener('submit', e => {
  e.preventDefault();
  const valores = Object.fromEntries(new FormData(formulario));
  const controles = [...formulario.elements];
  void executar('editor-erro', controles, () => salvarEditor(valores), 'Não foi possível salvar. Confira os dados e tente novamente.');
});

async function gravar(tabela, id, valores) {
  const consulta = cliente.from(tabela);
  const operacao = id ? consulta.update(valores).eq('id', id) : consulta.insert(valores);
  return extrair(await operacao.select('id').single()).id;
}

function editarLead(lead = {}) {
  editar(lead.id ? 'Editar lead' : 'Novo lead', [
    campo('nome', 'Nome', 'text', lead.nome, true),
    campo('email', 'E-mail', 'email', lead.email),
    campo('telefone', 'Telefone', 'tel', lead.telefone),
    campo('empresa', 'Empresa', 'text', lead.empresa),
    campo('origem', 'Origem', opcoes(origens), lead.origem ?? 'manual'),
    campo('etapa', 'Etapa', opcoes(etapas), lead.etapa ?? 'novo'),
    campo('valor', 'Valor (R$)', 'number', lead.valor),
    campo('servico', 'Serviço', opcoes(servicos, 'Selecione'), lead.servico),
    campo('notas', 'Notas', 'textarea', lead.notas),
    ...(lead.conversas ? [elemento('p', 'Conversa: ' + dataBrasilia(lead.conversas.inicio, { dateStyle: 'short', timeStyle: 'short' }))] : []),
  ], async valores => {
    const dados = Object.fromEntries(Object.entries(valores).map(([chave, valor]) => [chave, valor.trim() || null]));
    if (!dados.nome) { texto('editor-erro', 'Informe o nome.'); return; }
    await gravar('leads', lead.id, dados);
    edicao.close();
    $('novo-lead').focus();
    await carregar('funil', carregarFunil);
  });
}

$('novo-lead').addEventListener('click', () => editarLead());
let movendoLead = false;
async function moverLead(lead, etapa) {
  if (!lead || lead.etapa === etapa || movendoLead) return;
  movendoLead = true;
  texto('funil-status', 'Movendo lead…');
  try {
    await gravar('leads', lead.id, { etapa });
    await carregar('funil', carregarFunil);
    if (abaAtual === 'funil') document.getElementById('etapa-' + lead.id)?.focus();
  } catch {
    const select = document.getElementById('etapa-' + lead.id);
    if (select) select.value = lead.etapa;
    texto('funil-status', 'Não foi possível mover o lead. Tente novamente.');
  } finally {
    movendoLead = false;
  }
}

async function carregarFunil() {
  const leads = extrair(await cliente.from('leads').select('*,conversas(inicio)').order('criado_em', { ascending: false }));
  const fechados = leads.filter(lead => lead.etapa === 'fechado').map(lead => lead.id);
  const vinculados = fechados.length ? await cliente.from('clientes').select('id,lead_id').in('lead_id', fechados) : {};
  const porLead = new Map((vinculados.data ?? []).map(item => [item.lead_id, item.id]));
  const quadro = elemento('div', '', 'quadro');
  for (const [etapa, rotulo] of Object.entries(etapas)) {
    const coluna = elemento('section', '', 'coluna');
    const grupo = leads.filter(lead => lead.etapa === etapa);
    const total = grupo.reduce((soma, lead) => soma + Number(lead.valor ?? 0), 0);
    coluna.append(elemento('h3', rotulo), elemento('p', moeda.format(total), 'numero'));
    if (!grupo.length) coluna.append(elemento('p', 'Sem leads', 'muted'));
    coluna.addEventListener('dragover', e => e.preventDefault());
    coluna.addEventListener('drop', e => {
      e.preventDefault();
      const id = e.dataTransfer.getData('application/x-lead');
      void moverLead(leads.find(lead => lead.id === id), etapa);
    });
    for (const lead of grupo) {
      const card = elemento('article', '', 'lead-card');
      const select = elemento('select');
      select.id = 'etapa-' + lead.id;
      select.setAttribute('aria-label', 'Etapa de ' + lead.nome);
      select.append(...opcoes(etapas));
      select.value = etapa;
      select.addEventListener('change', () => {
        const destino = select.value;
        select.value = etapa;
        void moverLead(lead, destino);
      });
      card.draggable = true;
      card.addEventListener('dragstart', e => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('application/x-lead', lead.id);
      });
      card.append(elemento('h4', lead.nome));
      for (const dado of [lead.empresa, servicos[lead.servico], lead.valor == null ? null : moeda.format(lead.valor), origens[lead.origem]]) {
        if (dado) card.append(elemento('p', dado));
      }
      if (lead.origem === 'agenda' && lead.conversas) {
        card.append(elemento('p', dataBrasilia(lead.conversas.inicio, { dateStyle: 'short', timeStyle: 'short' })));
      }
      const editarBotao = botao('Editar', () => editarLead(lead));
      editarBotao.setAttribute('aria-label', 'Editar lead ' + lead.nome);
      card.append(select, editarBotao);
      if (etapa === 'fechado') {
        const id = porLead.get(lead.id);
        const converter = botao(id ? 'Abrir cliente' : 'Virar cliente', () => void converterLead(lead, converter));
        card.append(converter);
      }
      coluna.append(card);
    }
    quadro.append(coluna);
  }
  return { conteudo: quadro, aviso: leads.length ? '' : 'Nenhum lead cadastrado.' };
}

function enderecoWeb(valor) {
  try {
    const endereco = new URL(valor);
    if (['http:', 'https:'].includes(endereco.protocol)) return endereco.href;
  } catch { /* O formulário informa quando o endereço é inválido. */ }
  return null;
}

const estadosCliente = { ativo: 'Ativo', pausado: 'Pausado', encerrado: 'Encerrado' };
const estadosProjeto = { proposta: 'Proposta', 'em andamento': 'Em andamento', entregue: 'Entregue', suporte: 'Suporte', cancelado: 'Cancelado' };
const tiposRegistro = { nota: 'Nota', reuniao: 'Reunião', pagamento: 'Pagamento', entrega: 'Entrega' };
const dadosCliente = [
  ['nome', 'Nome', 'text'], ['empresa', 'Empresa', 'text'], ['documento', 'CPF ou CNPJ', 'text'],
  ['email', 'E-mail', 'email'], ['telefone', 'Telefone', 'tel'], ['endereco', 'Endereço', 'text'],
  ['cidade', 'Cidade', 'text'], ['site', 'Site', 'text'], ['instagram', 'Instagram', 'text'], ['notas', 'Notas', 'textarea'],
];
const maisNovos = itens => [...itens].sort((a, b) => Date.parse(b.criado_em) - Date.parse(a.criado_em));
const dadosDoFormulario = campos => Object.fromEntries(Object.entries(campos).map(([chave, valor]) => [chave, valor.trim() || null]));
const dialogoExclusao = $('excluir-cliente');
let fichaId = null;
let listaClientes = null;
let convertendo = false;

$('status-cliente').append(...opcoes(estadosCliente, 'Todos'));
$('buscar-cliente').addEventListener('input', filtrarClientes);
$('status-cliente').addEventListener('change', filtrarClientes);
$('novo-cliente').addEventListener('click', () => editarCliente());

async function abrirClientes(id = fichaId, focar = false) {
  fichaId = id;
  $('clientes-topo').hidden = $('clientes-filtros').hidden = Boolean(id);
  await carregar('clientes', id ? () => carregarFicha(id) : carregarClientes);
  if (focar && abaAtual === 'clientes') ($('ficha-titulo') || $('buscar-cliente')).focus();
}

async function carregarClientes() {
  listaClientes = null;
  const itens = extrair(await cliente.from('clientes')
    .select('id,nome,empresa,email,status,projetos(titulo,status,criado_em),registros(tipo,valor)').order('nome').order('id'));
  if (!autorizado || fichaId) return { conteudo: document.createDocumentFragment() };
  listaClientes = itens;
  return resultadoClientes();
}

function normalizarBusca(texto) {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function resultadoClientes() {
  const busca = normalizarBusca($('buscar-cliente').value.trim());
  const status = $('status-cliente').value;
  const itens = listaClientes.filter(item => (!status || item.status === status) &&
    [item.nome, item.empresa, item.email].some(valor => normalizarBusca(valor || '').includes(busca)));
  const lista = elemento('ul', '', 'painel-caixa painel-lista');
  for (const item of itens) {
    const projetos = maisNovos(item.projetos ?? []);
    const atual = projetos.find(projeto => projeto.status === 'em andamento') ?? projetos.find(projeto => projeto.status === 'suporte')
      ?? projetos.find(projeto => projeto.status === 'proposta');
    const recebido = (item.registros ?? []).reduce((total, r) => total + (r.tipo === 'pagamento' ? Number(r.valor ?? 0) : 0), 0);
    const linha = elemento('li', '', 'cliente-linha');
    const abrir = botao(item.nome, () => abrirClientes(item.id, true));
    linha.append(abrir, elemento('span', item.empresa || '—'), elemento('span', estadosCliente[item.status]),
      elemento('span', atual ? 'Projeto: ' + atual.titulo : 'Sem projeto atual', 'muted'),
      elemento('span', 'Recebido: ' + moeda.format(recebido), 'numero'));
    lista.append(linha);
  }
  const contagem = `${itens.length} de ${listaClientes.length} clientes`;
  return { conteudo: itens.length ? lista : document.createDocumentFragment(),
    aviso: itens.length ? contagem : contagem + (listaClientes.length ? ' · Nenhum resultado.' : ' · Nenhum cliente cadastrado.') };
}

function filtrarClientes() {
  if (fichaId || !listaClientes || $('clientes-dados').hasAttribute('aria-busy')) return;
  const { conteudo, aviso } = resultadoClientes();
  $('clientes-dados').replaceChildren(conteudo);
  texto('clientes-status', aviso);
}

async function converterLead(lead, controle) {
  if (convertendo) return;
  convertendo = true;
  try {
    await executar('funil-status', [controle], async () => {
      const vinculo = async () => extrair(await cliente.from('clientes').select('id').eq('lead_id', lead.id).limit(1).maybeSingle());
      let id = (await vinculo())?.id;
      if (!id) {
        const { nome, empresa, email, telefone, notas } = lead;
        try {
          // A chave primária evita duplicar a conversão feita em dois aparelhos.
          id = await gravar('clientes', null, { id: lead.id, lead_id: lead.id, nome, empresa, email, telefone, notas });
        } catch (erro) {
          if (erro.code !== '23505') throw erro;
          id = (await vinculo())?.id;
          if (!id) throw erro;
        }
      }
      if (!autorizado) return;
      fichaId = id;
      if (abaAtual === 'clientes') await abrirClientes(id, true);
      else await selecionarAba('clientes', true);
    }, 'Não foi possível abrir ou criar o cliente. Tente novamente.');
  } finally { convertendo = false; }
}

function editarCliente(item = {}) {
  editar(item.id ? 'Editar dados do cliente' : 'Novo cliente', [
    ...dadosCliente.map(([chave, rotulo, tipo]) => campo(chave, rotulo, tipo, item[chave], chave === 'nome')),
    campo('status', 'Status', opcoes(estadosCliente), item.status ?? 'ativo'),
  ], async valores => {
    const dados = dadosDoFormulario(valores);
    if (!dados.nome) { texto('editor-erro', 'Informe o nome.'); return; }
    const id = await gravar('clientes', item.id, dados);
    if (!autorizado) return;
    edicao.close();
    await abrirClientes(id, true);
  });
}

async function carregarFicha(id) {
  const item = extrair(await cliente.from('clientes').select('*,projetos(*),registros(*)').eq('id', id).single());
  const ficha = elemento('div', '', 'ficha');
  const topo = elemento('div', '', 'painel-linha');
  const titulo = elemento('h2', item.nome);
  titulo.id = 'ficha-titulo';
  titulo.tabIndex = -1;
  topo.append(titulo, botao('Voltar à lista', () => abrirClientes(null, true)));
  const dados = elemento('section', '', 'painel-caixa');
  const acoes = elemento('div', '', 'painel-acoes');
  acoes.append(botao('Editar dados', () => editarCliente(item)), botao('Excluir cliente', () => {
    texto('excluir-cliente-aviso', `Excluir ${item.nome}? Os projetos, arquivos e registros desta ficha também serão excluídos.`);
    texto('excluir-cliente-erro');
    dialogoExclusao.showModal();
  }));
  const detalhes = elemento('dl', '', 'ficha-dados');
  for (const [chave, rotulo] of dadosCliente) {
    if (chave !== 'nome' && item[chave]) detalhes.append(elemento('dt', rotulo), elemento('dd', item[chave]));
  }
  detalhes.append(elemento('dt', 'Status'), elemento('dd', estadosCliente[item.status]));
  dados.append(elemento('h3', 'Dados'), detalhes, acoes);
  ficha.append(topo, dados, renderizarProjetos(item), arquivosClientes.renderizar(item.id), renderizarHistorico(item));
  return { conteudo: ficha };
}

function dataProjeto(iso) {
  return iso.split('-').reverse().join('/');
}

function renderizarProjetos(item) {
  const secao = elemento('section', '', 'painel-caixa');
  const topo = elemento('div', '', 'painel-linha');
  topo.append(elemento('h3', 'Projetos'), botao('Adicionar projeto', () => editarProjeto(item.id)));
  secao.append(topo);
  const lista = elemento('ul', '', 'painel-lista');
  for (const projeto of maisNovos(item.projetos ?? [])) {
    const linha = elemento('li');
    const resumo = [estadosProjeto[projeto.status], servicos[projeto.servico], projeto.valor == null ? '' : moeda.format(projeto.valor),
      projeto.inicio && 'Início: ' + dataProjeto(projeto.inicio), projeto.entrega && 'Entrega: ' + dataProjeto(projeto.entrega)].filter(Boolean);
    linha.append(elemento('strong', projeto.titulo), elemento('p', resumo.join(' · '), 'muted'));
    for (const textoLink of (projeto.links ?? '').split(/\r?\n/)) {
      const url = enderecoWeb(textoLink.trim());
      if (!url?.startsWith('https://')) continue;
      const a = elemento('a', textoLink.trim());
      a.href = url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      linha.append(a);
    }
    if (projeto.notas) linha.append(elemento('p', projeto.notas));
    const editarBotao = botao('Editar projeto', () => editarProjeto(item.id, projeto));
    editarBotao.setAttribute('aria-label', 'Editar projeto ' + projeto.titulo);
    linha.append(editarBotao);
    lista.append(linha);
  }
  secao.append(lista.childElementCount ? lista : elemento('p', 'Nenhum projeto cadastrado.', 'muted'));
  return secao;
}

function editarProjeto(clienteId, projeto = {}) {
  editar(projeto.id ? 'Editar projeto' : 'Adicionar projeto', [
    campo('titulo', 'Título', 'text', projeto.titulo, true),
    campo('servico', 'Serviço', opcoes(servicos, 'Selecione'), projeto.servico),
    campo('valor', 'Valor (R$)', 'number', projeto.valor),
    campo('inicio', 'Início', 'date', projeto.inicio),
    campo('entrega', 'Entrega', 'date', projeto.entrega),
    campo('status', 'Status', opcoes(estadosProjeto), projeto.status ?? 'em andamento'),
    campo('links', 'Links (um endereço HTTPS por linha)', 'textarea', projeto.links),
    campo('notas', 'Notas', 'textarea', projeto.notas),
  ], async valores => {
    const dados = dadosDoFormulario(valores);
    if (!dados.titulo) { texto('editor-erro', 'Informe o título.'); return; }
    await gravar('projetos', projeto.id, { ...dados, cliente_id: clienteId });
    if (!autorizado) return;
    edicao.close();
    await abrirClientes(clienteId, true);
  });
}

function renderizarHistorico(item) {
  const secao = elemento('section', '', 'painel-caixa');
  const form = elemento('form', '', 'registro-form');
  const tipo = campo('tipo', 'Tipo', opcoes(tiposRegistro), 'nota');
  const valor = campo('valor', 'Valor (R$)', 'number');
  valor.hidden = true;
  tipo.addEventListener('change', () => { valor.hidden = form.elements.tipo.value !== 'pagamento'; });
  const salvar = elemento('button', 'Adicionar registro', 'btn primeiro');
  const erro = elemento('p', '', 'painel-erro');
  erro.id = 'registro-erro';
  erro.setAttribute('role', 'alert');
  form.append(tipo, campo('texto', 'Texto', 'textarea', '', true), valor, erro, salvar);
  form.addEventListener('submit', e => {
    e.preventDefault();
    const dados = dadosDoFormulario(Object.fromEntries(new FormData(form)));
    if (!dados.texto) { texto(erro.id, 'Escreva o registro.'); return; }
    void executar(erro.id, [...form.elements], async () => {
      await gravar('registros', null, { ...dados, cliente_id: item.id, valor: dados.tipo === 'pagamento' ? dados.valor : null });
      if (!autorizado) return;
      form.reset();
      await abrirClientes(item.id, true);
    }, 'Não foi possível adicionar o registro.');
  });
  const lista = elemento('ol', '', 'painel-lista');
  for (const registro of maisNovos(item.registros ?? [])) {
    const linha = elemento('li');
    const data = elemento('time', dataBrasilia(registro.criado_em, { dateStyle: 'short', timeStyle: 'short' }), 'muted');
    data.dateTime = registro.criado_em;
    linha.append(elemento('strong', tiposRegistro[registro.tipo]), data, elemento('p', registro.texto));
    if (registro.tipo === 'pagamento' && registro.valor != null) linha.append(elemento('span', moeda.format(registro.valor), 'numero'));
    lista.append(linha);
  }
  secao.append(elemento('h3', 'Histórico'), form, lista.childElementCount ? lista : elemento('p', 'Nenhum registro.', 'muted'));
  return secao;
}

$('manter-cliente').addEventListener('click', () => dialogoExclusao.close());
dialogoExclusao.addEventListener('cancel', e => {
  if ($('manter-cliente').disabled) e.preventDefault();
});
$('excluir-cliente-form').addEventListener('submit', e => {
  e.preventDefault();
  const id = fichaId;
  void executar('excluir-cliente-erro', [...e.currentTarget.elements], async () => {
    if (!await arquivosClientes.excluirComArquivos(id, async () => {
      extrair(await cliente.from('clientes').delete().eq('id', id).select('id').single());
    })) {
      texto('excluir-cliente-erro', 'Não foi possível limpar os arquivos. Confira se há um envio em andamento e tente novamente.');
      return;
    }
    dialogoExclusao.close();
    if (autorizado) await abrirClientes(null, true);
  }, 'Não foi possível excluir o cliente.');
});

let links = [];
function editarLink(item = {}) {
  const ordem = item.ordem ?? (links.length ? Number(links.at(-1).ordem ?? 0) + 1 : 0);
  editar(item.id ? 'Editar link' : 'Novo link', [
    campo('titulo', 'Título', 'text', item.titulo, true),
    campo('url', 'Endereço (https://)', 'url', item.url, true),
    campo('descricao', 'Descrição', 'textarea', item.descricao),
    campo('ativo', 'Ativo', 'checkbox', item.ativo ?? true),
    campo('destaque', 'Destaque', 'checkbox', item.destaque),
  ], async valores => {
    const url = enderecoWeb(valores.url);
    const titulo = valores.titulo.trim();
    if (!titulo || !url) { texto('editor-erro', 'Informe um título e um endereço HTTP ou HTTPS.'); return; }
    const dados = { titulo, url, descricao: valores.descricao.trim() || null, ativo: Boolean(valores.ativo), destaque: Boolean(valores.destaque) };
    if (!item.id) dados.ordem = ordem;
    await gravar('links', item.id, dados);
    edicao.close();
    $('novo-link').focus();
    await carregar('links', carregarLinks);
  });
}

$('novo-link').addEventListener('click', () => editarLink());
async function alterarLinks(acao, foco) {
  const controles = [$('novo-link'), ...$('links-dados').querySelectorAll('button')];
  await executar('links-status', controles, async () => {
    await acao();
    await carregar('links', carregarLinks);
    if (abaAtual === 'links') ($(foco) || $('novo-link')).focus();
  }, 'Não foi possível alterar os links. Tente novamente.');
}

async function carregarLinks() {
  const lista = elemento('ul', '', 'painel-lista painel-caixa');
  const itens = extrair(await cliente.from('links').select('*').order('ordem').order('id'));
  for (const [indice, item] of itens.entries()) {
    const li = elemento('li');
    const titulo = elemento('strong', item.titulo);
    const url = enderecoWeb(item.url);
    if (url) {
      const link = elemento('a', item.titulo);
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      titulo.replaceChildren(link);
    }
    li.append(titulo, elemento('p', [item.ativo ? 'Ativo' : 'Inativo', item.destaque ? 'Em destaque' : ''].filter(Boolean).join(' · '), 'muted'));
    if (item.descricao) li.append(elemento('p', item.descricao));
    const acoes = elemento('div', '', 'painel-acoes');
    const botaoEditar = botao('Editar', () => editarLink(item));
    botaoEditar.id = 'link-' + item.id;
    const alterar = valores => alterarLinks(() => gravar('links', item.id, valores), botaoEditar.id);
    acoes.append(botaoEditar, botao(item.ativo ? 'Desativar' : 'Ativar', () => alterar({ ativo: !item.ativo })),
      botao(item.destaque ? 'Tirar destaque' : 'Destacar', () => alterar({ destaque: !item.destaque })));
    for (const [passo, seta, direcao] of [[-1, '↑', 'subir'], [1, '↓', 'descer']]) {
      const vizinho = indice + passo;
      const mover = botao(seta, () => alterarLinks(async () => {
        const ordem = [...itens];
        [ordem[indice], ordem[vizinho]] = [ordem[vizinho], ordem[indice]];
        const mudaram = ordem.flatMap((linha, posicao) => linha.ordem === posicao ? [] : [{ ...linha, ordem: posicao }]);
        extrair(await cliente.from('links').upsert(mudaram));
      }, botaoEditar.id));
      mover.disabled = !itens[vizinho];
      mover.setAttribute('aria-label', direcao + ' link ' + item.titulo);
      acoes.append(mover);
    }
    acoes.append(botao('Excluir', () => {
      if (confirm('Excluir “' + item.titulo + '”?')) {
        void alterarLinks(async () => {
          extrair(await cliente.from('links').delete().eq('id', item.id).select('id').single());
        }, 'novo-link');
      }
    }));
    li.append(acoes);
    lista.append(li);
  }
  links = itens;
  return { conteudo: itens.length ? lista : document.createDocumentFragment(), aviso: itens.length ? '' : 'Nenhum link cadastrado.' };
}

const numero = new Intl.NumberFormat('pt-BR');
const porcentagem = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });

function tabela(titulo, linhas, colunas) {
  const bloco = elemento('section', '', 'painel-caixa');
  bloco.append(elemento('h3', titulo));
  if (!linhas.length) {
    bloco.append(elemento('p', 'Sem dados no período.', 'muted'));
    return bloco;
  }
  const tabelaDados = elemento('table');
  const cabecalho = tabelaDados.createTHead().insertRow();
  for (const [rotulo] of colunas) {
    const th = elemento('th', rotulo);
    th.scope = 'col';
    cabecalho.append(th);
  }
  const corpo = tabelaDados.createTBody();
  for (const item of linhas) {
    const linha = corpo.insertRow();
    for (const [, chave] of colunas) linha.insertCell().textContent = item[chave] ?? '—';
  }
  tabelaDados.setAttribute('aria-label', titulo);
  bloco.append(tabelaDados);
  return bloco;
}

function grafico(diasRelatorio) {
  const bloco = elemento('section', '', 'painel-caixa');
  bloco.append(elemento('h3', 'Visitas por dia'));
  if (!diasRelatorio.length) {
    bloco.append(elemento('p', 'Sem visitas no período.', 'muted'));
    return bloco;
  }
  const inicio = Date.parse(diasRelatorio[0].dia);
  const fim = Date.parse(diasRelatorio.at(-1).dia);
  const visitas = new Map(diasRelatorio.map(dia => [Date.parse(dia.dia), Number(dia.sessoes)]));
  const valores = [];
  for (let dia = inicio; dia <= fim; dia += 86400000) valores.push(visitas.get(dia) ?? 0);
  const maximo = Math.max(1, ...valores);
  const criarSvg = (tag, atributos) => {
    const no = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [chave, valor] of Object.entries(atributos)) no.setAttribute(chave, valor);
    return no;
  };
  const svg = criarSvg('svg', { viewBox: '0 0 600 120', role: 'img', 'aria-labelledby': 'grafico-titulo' });
  const titulo = criarSvg('title', { id: 'grafico-titulo' });
  titulo.textContent = diasRelatorio.map(dia => dia.dia + ': ' + dia.sessoes + ' visitas').join('; ');
  svg.append(titulo);
  const pontos = valores.map((n, i) => [valores.length === 1 ? 300 : 6 + i * 588 / (valores.length - 1), 112 - n / maximo * 104]);
  svg.append(criarSvg('path', { d: 'M6 112H594', stroke: 'var(--linha-forte)' }));
  if (pontos.length === 1) svg.append(criarSvg('circle', { cx: pontos[0][0], cy: pontos[0][1], r: 4, fill: 'currentColor' }));
  else svg.append(criarSvg('polyline', { points: pontos.map(p => p.join(',')).join(' '), fill: 'none', stroke: 'currentColor', 'stroke-width': 2 }));
  const formatarDia = dia => dia.slice(5).split('-').reverse().join('/');
  const eixo = elemento('p', '', 'painel-linha numero');
  eixo.append(elemento('span', formatarDia(diasRelatorio[0].dia)), elemento('span', formatarDia(diasRelatorio.at(-1).dia)));
  bloco.append(svg, eixo);
  return bloco;
}

function funilAgenda(etapasAgenda) {
  const bloco = elemento('section', '', 'painel-caixa');
  bloco.append(elemento('h3', 'Funil da agenda'));
  if (!etapasAgenda.some(item => Number(item.sessoes) > 0)) {
    bloco.append(elemento('p', 'Sem etapas registradas no período.', 'muted'));
    return bloco;
  }
  const maximo = Math.max(...etapasAgenda.map(item => Number(item.sessoes)));
  const lista = elemento('ol', '', 'barras');
  for (const item of etapasAgenda) {
    const li = elemento('li');
    const barra = elemento('meter');
    barra.max = maximo;
    barra.value = item.sessoes;
    barra.setAttribute('aria-hidden', 'true');
    li.append(elemento('span', item.etapa), barra, elemento('span', numero.format(item.sessoes), 'numero'));
    lista.append(li);
  }
  bloco.append(lista);
  return bloco;
}

async function buscarTelemetria(diasRelatorio) {
  const atual = await sessaoFresca();
  if (!atual) throw new Error('Sessão encerrada.');
  const resposta = await fetch(SUPABASE_URL + '/functions/v1/telemetria?dias=' + diasRelatorio, {
    headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + atual.access_token },
    signal: AbortSignal.timeout(15000),
  });
  if (!resposta.ok) throw new Error('Relatório indisponível.');
  const dados = await resposta.json();
  if (!dados.resumo) throw new Error('Relatório inválido.');
  const conteudo = elemento('div', '', 'relatorio');
  const cards = elemento('div', '', 'indicadores');
  for (const [chave, rotulo] of [['visitantes', 'Visitantes'], ['conversoes', 'Conversões (agendou)']]) {
    const valor = dados.resumo[chave];
    const antes = dados.anterior?.[chave];
    let variacao = 'Comparação indisponível';
    if (valor != null && antes != null) {
      variacao = Number(antes) === 0 && Number(valor) > 0 ? 'Novo no período'
        : porcentagem.format(Number(antes) ? (valor - antes) / antes : 0) + ' frente ao período anterior';
    }
    const card = elemento('section', '', 'painel-caixa');
    card.append(elemento('h3', rotulo), elemento('strong', valor == null ? '—' : numero.format(valor), 'indicador'),
      elemento('p', variacao, 'muted'));
    cards.append(card);
  }
  const tabelas = elemento('div', '', 'tabelas');
  tabelas.append(
    tabela('Fontes', dados.fontes ?? [], [['Fonte', 'fonte'], ['Meio', 'meio'], ['Visitas', 'sessoes']]),
    tabela('Páginas', dados.paginas ?? [], [['Página', 'caminho'], ['Visualizações', 'visualizacoes']]),
    tabela('Dispositivos', dados.dispositivos ?? [], [['Dispositivo', 'dispositivo'], ['Sistema', 'sistema'], ['Visitas', 'sessoes']]),
  );
  conteudo.append(cards, grafico(dados.por_dia ?? []), funilAgenda(dados.funil ?? []), tabelas);
  return { conteudo };
}

function carregarTelemetria() {
  return carregar('telemetria', () => buscarTelemetria($('periodo').value));
}

$('periodo').addEventListener('change', carregarTelemetria);
void sessaoEm(restaurar);

