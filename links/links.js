// Cópia dos dados de replicas/index.js para a publicação independente do cartão.
const sistemas = [
  {
    slug: "crm-rovya",
    nome: "CRM de gestão",
    cliente: "Rovya",
    setor: "Agência criativa",
    ecossistema: "Rovya",
    antes: "O negócio inteiro espalhado em documentos, Words e planilhas.",
    depois: "Clientes, propostas, contratos, produção e financeiro num lugar só."
  },
  {
    slug: "industrial",
    nome: "Manutenção Industrial",
    setor: "Indústria",
    antes: "Horímetro e chamados no papel; o gestor só sabia estando na fábrica.",
    depois: "O operador registra pelo celular e o gestor acompanha de qualquer lugar."
  },
  {
    slug: "conecta",
    nome: "Conecta Imóveis 3D",
    setor: "Mercado imobiliário",
    antes: "O comprador não entendia a planta 2D de um prédio que ainda não existe.",
    depois: "Prédio 3D navegável: toca no apartamento, vê a planta e já demonstra interesse."
  },
  {
    slug: "figurinhas-rovya",
    nome: "App de Figurinhas",
    cliente: "Rovya",
    setor: "Agência criativa",
    ecossistema: "Rovya",
    antes: "Figurinhas personalizadas dependiam de loja de apps.",
    depois: "Pacotes exclusivos por cliente, instalados pelo navegador e entregues por link."
  },
  {
    slug: "site-rovya",
    nome: "Site institucional",
    cliente: "Rovya",
    setor: "Agência criativa",
    ecossistema: "Rovya",
    antes: "Captação de clientes sem um canal próprio.",
    depois: "Site com agenda ligada direto ao CRM da agência."
  }
];

const $ = id => document.getElementById(id);
const numero = i => String(i + 1).padStart(2, '0');
const contador = i => numero(i) + ' / ' + numero(sistemas.length - 1);
const contexto = s => [s.setor, s.ecossistema ? 'Ecossistema ' + s.ecossistema : s.cliente].filter(Boolean).join(' · ');
const total = sistemas.length;
const frente = $('projeto');
const template = $('card');
let atual = 0;

const pontos = sistemas.map((s, i) => {
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.textContent = numero(i);
  botao.setAttribute('aria-label', numero(i) + ' · ' + s.nome);
  botao.addEventListener('click', () => mostrar(i, true));
  return botao;
});
$('pontos').append(...pontos);

function preencherTopo(topo, i) {
  topo.firstElementChild.textContent = contexto(sistemas[i]);
  topo.lastElementChild.textContent = contador(i);
}

function mostrar(i, navegar = false) {
  i = (i + total) % total;
  if (navegar && i === atual) return;
  atual = i;
  const s = sistemas[i];
  const card = template.content.cloneNode(true);
  const topo = card.querySelector('.card-topo');
  preencherTopo(topo, i);
  card.querySelector('h1').textContent = s.nome;
  const [antes, depois] = card.querySelectorAll('dd');
  antes.textContent = s.antes;
  depois.textContent = s.depois;
  const experimentar = card.querySelector('.experimentar');
  experimentar.href = 'https://zgroote.github.io/portfolio-previa/?sistema=' + encodeURIComponent(s.slug);
  experimentar.setAttribute('aria-label', 'Experimentar ' + s.nome + (s.cliente ? ' · ' + s.cliente : ''));
  card.querySelector('source').srcset = 'capas/' + s.slug + '-m.webp';
  card.querySelector('img').src = 'capas/' + s.slug + '.webp';
  const refocar = frente.contains(document.activeElement);
  frente.replaceChildren(card);
  if (refocar) experimentar.focus({ preventScroll: true });

  const fatias = sistemas.map((_, deslocamento) => (i + deslocamento + 1) % total).slice(0, -1).map(indice => {
    const fatia = document.createElement('div');
    fatia.className = 'fatia';
    const faixa = topo.cloneNode(true);
    preencherTopo(faixa, indice);
    fatia.append(faixa);
    return fatia;
  });
  $('fatias').replaceChildren(...fatias);
  pontos.forEach((ponto, indice) => ponto.setAttribute('aria-current', String(indice === i)));
  if (navegar) $('estado').textContent = contador(i) + ' · ' + s.nome;
  frente.classList.remove('entrou');
  if (navegar) {
    void frente.offsetWidth;
    frente.classList.add('entrou');
  }
}

$('anterior').addEventListener('click', () => mostrar(atual - 1, true));
$('proximo').addEventListener('click', () => mostrar(atual + 1, true));
document.addEventListener('keydown', evento => {
  if (evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.defaultPrevented) return;
  if (!['ArrowLeft', 'ArrowRight'].includes(evento.key)) return;
  evento.preventDefault();
  mostrar(atual + (evento.key === 'ArrowRight' ? 1 : -1), true);
});

let toque;
const pilha = $('pilha');
pilha.addEventListener('pointerdown', evento => {
  if (evento.pointerType !== 'touch' || !evento.isPrimary) return;
  toque = { id: evento.pointerId, x: evento.clientX, y: evento.clientY };
});
pilha.addEventListener('pointercancel', () => { toque = null; });
pilha.addEventListener('pointerup', evento => {
  if (!toque || toque.id !== evento.pointerId) return;
  const dx = evento.clientX - toque.x, dy = evento.clientY - toque.y;
  toque = null;
  if (Math.abs(dx) >= 45 && Math.abs(dx) > 1.5 * Math.abs(dy)) mostrar(atual + (dx < 0 ? 1 : -1), true);
});
mostrar(0);

async function carregarLinks() {
  const api = 'https://yxfkradfwsiyswulbltt.supabase.co/rest/v1/links';
  try {
    const resposta = await fetch(api + '?select=titulo,url,descricao,destaque&ativo=eq.true&order=ordem', {
      headers: { apikey: 'sb_publishable_7SJ4MC0czCZX_V7bsOdaLg_RIJquDZ0' },
      signal: AbortSignal.timeout(7000),
    });
    if (!resposta.ok) return;
    const links = await resposta.json();
    const botoes = [];
    for (const link of links) {
      let url;
      try { url = new URL(link.url); } catch { continue; }
      if (!['http:', 'https:'].includes(url.protocol) || !link.titulo) continue;
      const a = document.createElement('a');
      const rotulo = document.createElement('span');
      a.className = link.destaque ? 'btn primeiro' : 'btn';
      a.href = url.href;
      a.title = link.descricao ? link.titulo + ' · ' + link.descricao : link.titulo;
      rotulo.textContent = link.titulo;
      a.append(rotulo);
      botoes.push(a);
    }
    if (!botoes.length) return;
    const lista = $('extras');
    const detalhes = $('mais-links');
    const menu = $('links-recolhidos');
    lista.parentElement.hidden = false;

    function ajustarLinks() {
      const foco = document.activeElement;
      lista.append(...botoes);
      detalhes.hidden = true;
      if (lista.scrollWidth > lista.clientWidth) {
        detalhes.hidden = false;
        while (lista.lastElementChild && lista.scrollWidth > lista.clientWidth) menu.prepend(lista.lastElementChild);
      }
      if (botoes.includes(foco)) {
        if (menu.contains(foco) && !detalhes.open) detalhes.querySelector('summary').focus();
        else foco.focus();
      }
    }

    ajustarLinks();
    new ResizeObserver(ajustarLinks).observe(document.querySelector('.projetos-topo'));
    void document.fonts.ready.then(ajustarLinks);
    document.addEventListener('keydown', evento => {
      if (evento.key === 'Escape' && detalhes.open) {
        detalhes.open = false;
        detalhes.querySelector('summary').focus();
      }
    });
  } catch {
    // Os atalhos fixos continuam disponíveis se a API não responder.
  }
}

void carregarLinks();
