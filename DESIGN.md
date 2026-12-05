---
name: Octo
description: Lo strumento da banco del Project Manager, dove ogni frase e ogni cifra mostra la sua fonte.
colors:
  accent: "light-dark(#5040c4, #b9acff)"
  accent-hover: "light-dark(#5f50cb, #c6bbff)"
  accent-soft: "light-dark(#f0edff, #24203b)"
  accent-edge: "light-dark(#c9bff3, #504479)"
  on-accent: "light-dark(#ffffff, #1a1139)"
  source: "light-dark(#225a88, #a6d1ff)"
  source-bg: "light-dark(#eaf4ff, #142739)"
  source-edge: "light-dark(#bcd7ef, #3b5b77)"
  warning: "light-dark(#80500e, #ffd08a)"
  warning-bg: "light-dark(#fff5e1, #302319)"
  warning-edge: "light-dark(#dbb46f, #795528)"
  ok: "light-dark(#1a6b46, #6fcf9f)"
  ok-bg: "light-dark(#e6f4ec, #13281d)"
  ok-edge: "light-dark(#9fcfb5, #2f6b4c)"
  danger: "light-dark(#b42318, #f47067)"
  on-danger: "#ffffff"
  bg: "light-dark(#ffffff, #0a0a0b)"
  surface: "light-dark(#ffffff, #111112)"
  panel: "light-dark(#f6f6f6, #101011)"
  hover: "light-dark(#f0f0f2, #202022)"
  text: "light-dark(#171719, #f5f5f5)"
  muted: "light-dark(#606064, #a9a9af)"
  line: "light-dark(#dedee1, #2a2a2d)"
  field-line: "light-dark(#c8c8cd, #3b3b40)"
  input-line: "light-dark(#8c8c93, #6c6c73)"
  logo-tile: "#f1efff"
typography:
  headline:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 680
    lineHeight: 1.15
    letterSpacing: "-0.04em"
  headline-narrow:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 680
    lineHeight: 1.15
    letterSpacing: "-0.04em"
  subhead:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  wordmark:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "21px"
    fontWeight: 750
    lineHeight: 1
    letterSpacing: "-0.065em"
  sort-mark:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "9px"
  title:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "-0.012em"
  figure:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-0.012em"
    fontFeature: "tnum"
  body:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "-0.006em"
  label:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.5
    letterSpacing: "-0.006em"
  mark:
    fontFamily: "Inter Variable, Inter, -apple-system, BlinkMacSystemFont, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.45
  eyebrow:
    fontFamily: "IBM Plex Mono, ui-monospace, SF Mono, Menlo, monospace"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.05em"
  info-glyph:
    fontFamily: "Georgia, Times New Roman, serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1
rounded:
  mark: "4px"
  control: "6px"
  large: "8px"
  chat-chip: "14px"
  chat-bubble: "16px"
  chat-composer: "18px"
  pill: "999px"
spacing:
  row-x: "12px"
  page-x: "24px"
  section-gap: "16px"
  cell: "8px 10px"
components:
  button:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "30px"
  button-hover:
    backgroundColor: "{colors.hover}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.on-accent}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "30px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.accent}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "30px"
  button-disabled:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.muted}"
  input:
    backgroundColor: "{colors.bg}"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "5px 10px"
    height: "32px"
  status:
    backgroundColor: "{colors.hover}"
    textColor: "{colors.text}"
    typography: "{typography.mark}"
    rounded: "{rounded.mark}"
    padding: "0 6px"
    height: "20px"
  status-ok:
    backgroundColor: "{colors.ok-bg}"
    textColor: "{colors.ok}"
  status-warning:
    backgroundColor: "{colors.warning-bg}"
    textColor: "{colors.warning}"
  pill-source:
    backgroundColor: "{colors.source-bg}"
    textColor: "{colors.source}"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 10px"
    height: "28px"
  tab-selected:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
  nav-item:
    backgroundColor: "transparent"
    textColor: "{colors.text}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 8px"
    height: "28px"
  nav-item-selected:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.text}"
  figure:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    typography: "{typography.figure}"
    padding: "12px 14px"
---

# Design System: Octo

<!-- impeccable:design-map -->
Name: Octo
Colors: primary: accent light-dark(#5040c4, #b9acff); secondary: source light-dark(#225a88, #a6d1ff); tertiary: warning light-dark(#80500e, #ffd08a); neutral: bg light-dark(#ffffff, #0a0a0b) (+22 more in the sidecar)
Fonts: Inter Variable (headline, headline-narrow, subhead, wordmark, sort-mark, title, figure, body, label, mark); IBM Plex Mono (eyebrow); Georgia (info-glyph)
Spacing: row-x 12px, page-x 24px, section-gap 16px, cell 8px 10px
Radius: mark 4px, control 6px, large 8px, chat-chip 14px, chat-bubble 16px, chat-composer 18px, pill 999px
North Star: "Lo strumento da banco"
Elevation:
- Controllo: 0 1px 1px light-dark(rgba(15, 16, 20, 0.05), rgba(0, 0, 0, 0.3))
- Intestazione di tabella: 0 2px 4px light-dark(rgba(0, 0, 0, 0.12), rgba(0, 0, 0, 0.5))
- Sollevato: 0 1px 2px light-dark(rgba(15, 16, 20, 0.06), rgba(0, 0, 0, 0.4)), 0 8px 28px light-dark(rgba(15, 16, 20, 0.12), rgba(0, 0, 0, 0.5))
Don't:
- Don't usare il blu per una categoria o l'ambra per un destinatario: il blu è la fonte, l'ambra è ciò che va verificato.
- Don't colorare un fondo per decorare.
- Don't dare a uno stato l'aspetto di un pulsante, né a un comando l'aspetto di un testo.
- Don't mettere `field-line` sul bordo di un campo in cui si scrive.
- Don't dare ombra a un riquadro nella pagina.
- Don't segnare un riquadro con una barra su un lato solo: bordo intero e fondo tenue.
- Don't far scorrere in orizzontale la pagina: scorre solo una tabella nel suo riquadro.
- Don't introdurre parole inglesi o un secondo nome per una cosa che il glossario ha già nominato.
Do:
- Do usare un solo pulsante pieno per contesto; gli altri sono normali o quieti.
- Do scrivere ogni stato con la sua parola, dentro l'etichetta di stato.
- Do allineare le misure a destra con cifre tabulari, totali compresi.
- Do tenere una riga per elemento finché non si apre un dettaglio.
- Do verificare ogni proposta nei due temi: testo ad almeno 4,5:1, bordo dei campi ad almeno 3:1.
- Do distinguere a vista ciò che calcola Octo da ciò che valuta Claude.
- Do rispettare `prefers-reduced-motion`: il movimento è minimo e si spegne.
Map: packages/ui/src/styles.css
Full: .impeccable/design-full.md (read a section when you need its detail)
