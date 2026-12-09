const limite = 50 * 1024 ** 2;
const pagina = 100;
const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const formatosImagem = /^(image\/(avif|bmp|gif|jpeg|png|webp|x-icon))$/i;

function nomeLimpo(nome) {
  const limpo = nome.normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9._-]+/gi, '-').replace(/^[.-]+|[.-]+$/g, '');
  const extensao = /\.[a-z0-9]{1,10}$/i.exec(limpo);
  const base = extensao ? limpo.slice(0, extensao.index) : limpo;
  return (base.slice(0, 140) || 'arquivo') + (extensao?.[0] ?? '');
}

function tamanhoArquivo(bytes) {
  if (!Number.isFinite(bytes)) return 'Tamanho indisponível';
  if (bytes >= 1024 ** 2) return numero.format(bytes / 1024 ** 2) + ' MB';
  if (bytes >= 1024) return numero.format(bytes / 1024) + ' KB';
  return numero.format(bytes) + ' B';
}

function tipoArquivo(arquivo) {
  const mime = arquivo.metadata?.mimetype ?? '';
  const nome = arquivo.name;
  if (mime === 'application/pdf' || /\.pdf$/i.test(nome)) return 'PDF';
  if (mime.startsWith('image/') || /\.(avif|bmp|gif|hei[cf]|jpe?g|png|svg|webp)$/i.test(nome)) return 'Imagem';
  if (/\.(docx?|odt|rtf|txt|xlsx?|ods|csv|pptx?|odp)$/i.test(nome)) return 'Documento';
  return 'Arquivo';
}

export function prepararArquivos({ bucket, origem, extrair, elemento, botao, dataBrasilia }) {
  const ocupados = new Set();
  let ultimoTimestamp = 0;

  async function listar(id) {
    const arquivos = [];
    let lote;
    do {
      lote = extrair(await bucket.list(id, { limit: pagina, offset: arquivos.length, sortBy: { column: 'name', order: 'desc' } }));
      arquivos.push(...lote);
    } while (lote.length === pagina);
    return arquivos.filter(item => item.id && item.name && !/[\\/]/.test(item.name) && !['.', '..'].includes(item.name));
  }

  async function excluirComArquivos(id, excluirCliente) {
    if (ocupados.has(id)) return false;
    ocupados.add(id);
    try {
      const arquivos = await listar(id);
      for (let i = 0; i < arquivos.length; i += pagina) {
        extrair(await bucket.remove(arquivos.slice(i, i + pagina).map(arquivo => id + '/' + arquivo.name)));
      }
      if (arquivos.length && (await listar(id)).length) return false;
      await excluirCliente();
      return true;
    } finally {
      ocupados.delete(id);
    }
  }

  async function assinar(caminho, opcoes) {
    const { signedUrl } = extrair(await bucket.createSignedUrl(caminho, 60, opcoes));
    const url = new URL(signedUrl);
    if (url.origin !== origem || !url.pathname.startsWith('/storage/v1/object/sign/clientes/')) {
      throw new Error('Endereço de arquivo inválido.');
    }
    return url.href;
  }

  function renderizar(id) {
    const secao = elemento('section', '', 'painel-caixa');
    const titulo = elemento('h3', 'Arquivos');
    const soltar = elemento('div', '', 'arquivos-soltar');
    const rotulo = elemento('label', 'Selecionar arquivos');
    const seletor = elemento('input');
    seletor.type = 'file';
    seletor.multiple = true;
    rotulo.append(seletor);
    soltar.append(rotulo, elemento('p', 'Ou arraste e solte aqui. Até 50 MB por arquivo.', 'muted'));
    const estado = elemento('p');
    estado.setAttribute('role', 'status');
    const erro = elemento('p', '', 'painel-erro');
    erro.setAttribute('role', 'alert');
    const lista = elemento('ul', '', 'painel-lista');
    const atualizarBotao = botao('Atualizar arquivos', () => atualizar());
    secao.append(titulo, soltar, estado, erro, lista, atualizarBotao);

    async function ocupar(acao) {
      if (ocupados.has(id)) {
        erro.textContent = 'Aguarde a operação em andamento nesta ficha.';
        return;
      }
      ocupados.add(id);
      seletor.disabled = atualizarBotao.disabled = true;
      try { await acao(); }
      finally {
        seletor.disabled = atualizarBotao.disabled = false;
        ocupados.delete(id);
      }
    }

    async function atualizar(aviso = '') {
      lista.setAttribute('aria-busy', 'true');
      estado.textContent = 'Carregando arquivos…';
      atualizarBotao.disabled = true;
      try {
        const arquivos = await listar(id);
        lista.replaceChildren(...arquivos.map(itemArquivo));
        estado.textContent = aviso || (arquivos.length ? '' : 'Nenhum arquivo enviado.');
      } catch {
        lista.replaceChildren();
        estado.textContent = aviso;
        erro.textContent = 'Não foi possível carregar os arquivos. Tente atualizar.';
      } finally {
        lista.removeAttribute('aria-busy');
        atualizarBotao.disabled = ocupados.has(id);
      }
    }

    async function enviar(arquivos) {
      if (!arquivos.length) return;
      await ocupar(async () => {
        const problemas = [];
        let enviados = 0;
        erro.textContent = '';
        for (const [indice, arquivo] of arquivos.entries()) {
          if (arquivo.size > limite) {
            problemas.push(`${arquivo.name} excede o limite de 50 MB.`);
            continue;
          }
          estado.textContent = `Enviando… ${indice + 1} de ${arquivos.length} (${arquivo.name})`;
          ultimoTimestamp = Math.max(Date.now(), ultimoTimestamp + 1);
          const caminho = `${id}/${ultimoTimestamp}-${nomeLimpo(arquivo.name)}`;
          try {
            extrair(await bucket.upload(caminho, arquivo, { upsert: false, cacheControl: '0' }));
            enviados++;
          } catch {
            problemas.push(`Não foi possível enviar ${arquivo.name}.`);
          }
        }
        if (enviados) await atualizar(enviados === 1 ? '1 arquivo enviado.' : `${enviados} arquivos enviados.`);
        if (problemas.length) erro.textContent = [erro.textContent, ...problemas].filter(Boolean).join(' ');
        if (!enviados && /^Enviando/.test(estado.textContent)) estado.textContent = '';
      });
    }

    function itemArquivo(arquivo) {
      const caminho = id + '/' + arquivo.name;
      const nome = arquivo.name.replace(/^\d+-/, '');
      const mime = arquivo.metadata?.mimetype ?? '';
      const tipo = tipoArquivo(arquivo);
      const linha = elemento('li', '', 'arquivo-linha');
      const selo = elemento('span', { PDF: 'PDF', Imagem: 'IMG', Documento: 'DOC', Arquivo: 'ARQ' }[tipo], 'arquivo-tipo');
      selo.setAttribute('aria-label', tipo);
      const miniatura = elemento('div', '', 'arquivo-miniatura');
      miniatura.append(selo);
      if (formatosImagem.test(mime)) {
        const img = elemento('img');
        img.alt = '';
        img.hidden = true;
        img.onload = () => { img.hidden = false; selo.hidden = true; };
        miniatura.append(img);
        void assinar(caminho).then(url => { if (img.isConnected) img.src = url; }).catch(() => {});
      }
      const detalhes = elemento('div');
      detalhes.append(elemento('strong', nome));
      const tamanho = Number(arquivo.metadata?.size ?? NaN);
      const instante = arquivo.created_at;
      const quando = Number.isFinite(Date.parse(instante)) ? dataBrasilia(instante, { dateStyle: 'short', timeStyle: 'short' }) : 'Data indisponível';
      detalhes.append(elemento('p', `${tamanhoArquivo(tamanho)} · ${quando}`, 'muted'));

      const acoes = elemento('div', '', 'painel-acoes');
      const abrir = botao('Abrir/baixar', async () => {
        erro.textContent = '';
        const aba = window.open('', '_blank');
        if (!aba) { erro.textContent = 'Permita a abertura de uma nova aba para acessar o arquivo.'; return; }
        aba.opener = null;
        abrir.disabled = true;
        try {
          const download = !formatosImagem.test(mime) && mime !== 'application/pdf';
          aba.location.replace(await assinar(caminho, { download: download ? nome : false }));
        } catch {
          aba.close();
          erro.textContent = 'Não foi possível abrir o arquivo. Tente novamente.';
        } finally { abrir.disabled = false; }
      });
      abrir.setAttribute('aria-label', 'Abrir/baixar ' + nome);

      const confirmacao = elemento('div', '', 'arquivo-confirmacao');
      confirmacao.hidden = true;
      const excluir = botao('Excluir', () => { confirmacao.hidden = false; manter.focus(); });
      excluir.setAttribute('aria-label', 'Excluir ' + nome);
      const manter = botao('Manter arquivo', () => { confirmacao.hidden = true; excluir.focus(); });
      const apagar = botao('Confirmar exclusão', () => ocupar(async () => {
        erro.textContent = '';
        manter.disabled = apagar.disabled = true;
        try {
          extrair(await bucket.remove([caminho]));
          await atualizar('Arquivo excluído.');
          atualizarBotao.disabled = false;
          atualizarBotao.focus();
        } catch {
          erro.textContent = 'Não foi possível excluir o arquivo. Tente novamente.';
        } finally {
          manter.disabled = apagar.disabled = false;
          if (apagar.isConnected) apagar.focus();
        }
      }));
      apagar.classList.add('painel-perigo');
      const acoesConfirmacao = elemento('div', '', 'painel-acoes');
      acoesConfirmacao.append(manter, apagar);
      confirmacao.append(elemento('p', `Excluir “${nome}”?`), acoesConfirmacao);
      acoes.append(abrir, excluir);
      linha.append(miniatura, detalhes, acoes, confirmacao);
      return linha;
    }

    seletor.addEventListener('change', () => {
      const arquivos = [...seletor.files];
      seletor.value = '';
      void enviar(arquivos);
    });
    soltar.addEventListener('dragover', evento => {
      evento.preventDefault();
      soltar.classList.add('arrastando');
    });
    soltar.addEventListener('dragleave', evento => {
      if (!soltar.contains(evento.relatedTarget)) soltar.classList.remove('arrastando');
    });
    soltar.addEventListener('drop', evento => {
      evento.preventDefault();
      soltar.classList.remove('arrastando');
      void enviar([...evento.dataTransfer.files]);
    });
    void atualizar();
    return secao;
  }

  return { renderizar, excluirComArquivos };
}
