// Waterdrop website: static files only. Anything opened on the old *.workers.dev address
// is sent to https://wrtdrops.com (the only domain Cashfree and Google accept).
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname.endsWith(".workers.dev")) {
      return Response.redirect(`https://wrtdrops.com${url.pathname}${url.search}`, 301);
    }
    return env.ASSETS.fetch(request);
  },
};
