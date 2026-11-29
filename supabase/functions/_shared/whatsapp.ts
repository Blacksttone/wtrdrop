// WhatsApp Cloud API (Meta). Business-started messages must use an approved template.
// Expected Utility template (name from WHATSAPP_TEMPLATE, default "waterdrop_update", language WHATSAPP_TEMPLATE_LANG, default "en"):
//   Hi {{1}}, {{2}}
//   {{3}}
//   Open Waterdrop: {{4}}

/** Template parameters cannot contain new lines, tabs or more than 4 spaces in a row. */
export function cleanParam(s: string | null | undefined, max = 900): string {
  const t = (s ?? "").replace(/[\r\n\t]+/g, " · ").replace(/ {2,}/g, " ").trim();
  return (t || "-").slice(0, max);
}

/** Indian 10-digit numbers get +91; anything else is used as given (digits only). */
export function waNumber(phone: string): string | null {
  let to = phone.replace(/[^0-9]/g, "");
  if (to.length === 10) to = `91${to}`;
  if (to.length === 12 && to.startsWith("091")) to = to.slice(1);
  return to.length >= 11 && to.length <= 15 ? to : null;
}

export function templateMessage(o: {
  to: string; template: string; lang: string; name: string | null; title: string; message: string; link: string;
}) {
  return {
    messaging_product: "whatsapp",
    to: o.to,
    type: "template",
    template: {
      name: o.template,
      language: { code: o.lang },
      components: [{
        type: "body",
        parameters: [o.name?.split(/\s+/)[0] || "there", o.title, o.message, o.link].map((v) => ({ type: "text", text: cleanParam(v) })),
      }],
    },
  };
}
