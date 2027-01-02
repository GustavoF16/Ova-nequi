export function clasificarConsolaAbortos(entries, aborts) {
  const available = aborts.map(abort => ({ ...abort, usado: false }));
  const esperados = [];
  const inesperados = [];
  for (const entry of entries) {
    const abort = available.find(item => {
      if (item.usado || entry.at < item.at || entry.at - item.at > 5000) return false;
      const chromium = entry.url === item.url && entry.text === 'Failed to load resource: net::ERR_FAILED';
      const firefox = entry.text.includes(`remote resource at ${item.url}. (Reason: CORS request did not succeed)`);
      return chromium || firefox;
    });
    if (abort) {
      abort.usado = true;
      esperados.push(entry);
    } else {
      inesperados.push(entry);
    }
  }
  return { esperados, inesperados };
}
