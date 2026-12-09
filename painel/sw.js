self.addEventListener('push', evento => {
  let dados;
  try { dados = evento.data?.json(); } catch { /* Um aviso sem JSON usa o título padrão. */ }
  const titulo = typeof dados?.titulo === 'string' ? dados.titulo : 'Painel · João Groote';
  const corpo = typeof dados?.corpo === 'string' ? dados.corpo : '';
  evento.waitUntil(self.registration.showNotification(titulo, {
    body: corpo,
    icon: new URL('icone-192.png', self.registration.scope).href,
  }));
});

self.addEventListener('notificationclick', evento => {
  evento.notification.close();
  evento.waitUntil((async () => {
    const destino = new URL('./#agenda', self.registration.scope);
    const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const painel = janelas.find(janela => new URL(janela.url).pathname === destino.pathname);
    if (painel) {
      const aberta = painel.url === destino.href ? painel : await painel.navigate(destino.href).catch(() => null);
      if (aberta) return aberta.focus();
    }
    return self.clients.openWindow(destino.href);
  })());
});
