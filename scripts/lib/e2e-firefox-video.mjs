export function clasificarCancelacionesVideo({ navegador, reproducido, url, requests, consoles }) {
  if (navegador !== 'firefox' || !reproducido) return { requests: [], consoles: [] };
  const canceladas = requests.filter(request =>
    request.method === 'GET' && request.url === url && request.error === 'NS_ERROR_PARSED_DATA_CACHED'
  );
  const disponibles = canceladas.map(request => ({ ...request, usado: false }));
  const mensajes = [];
  for (const console of consoles) {
    if (!console.text.includes(`Failed to load ‘${url}’. A ServiceWorker intercepted the request and encountered an unexpected error.`)) continue;
    const request = disponibles.find(item => !item.usado && Math.abs(item.at - console.at) <= 1000);
    if (request) {
      request.usado = true;
      mensajes.push(console.index);
    }
  }
  return { requests: canceladas.map(request => request.index), consoles: mensajes };
}
