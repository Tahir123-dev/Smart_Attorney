const ALLOWED_TAGS = new Set([
  "A", "ARTICLE", "B", "BLOCKQUOTE", "BR", "CODE", "DIV", "EM", "FONT", "FOOTER", "H1", "H2", "H3", "H4", "H5", "H6",
  "HEADER", "HR", "I", "LI", "OL", "P", "PRE", "S", "SECTION", "SPAN", "STRIKE", "STRONG", "SUB", "SUP", "TABLE", "TBODY",
  "TD", "TH", "THEAD", "TR", "U", "UL",
]);

const SAFE_STYLE_PROPERTIES = new Set([
  "background-color", "border", "border-bottom", "border-collapse", "border-color", "border-left", "border-right", "border-spacing",
  "border-style", "border-top", "border-width", "color", "display", "font-family", "font-size", "font-style", "font-weight",
  "height", "letter-spacing", "line-height", "list-style-type", "margin", "margin-bottom", "margin-left", "margin-right",
  "margin-top", "max-width", "min-height", "min-width", "padding", "padding-bottom", "padding-left", "padding-right", "padding-top",
  "page-break-after", "page-break-before", "text-align", "text-decoration", "text-indent", "text-transform", "vertical-align",
  "white-space", "width", "word-break", "word-spacing",
]);

const UNSAFE_CSS = /javascript:|vbscript:|data:\s*text\/html|expression\s*\(|behavior\s*:|@import|url\s*\(/i;
const SAFE_HREF = /^(https?:|mailto:|\/|#)/i;

const FONT_SIZES = ["10px", "13px", "16px", "18px", "24px", "32px", "48px"];

function safeStyleValue(value: string): boolean {
  return value.trim().length > 0 && value.length <= 500 && !UNSAFE_CSS.test(value);
}

function safeHref(value: string): string {
  const href = value.trim();
  return SAFE_HREF.test(href) ? href.slice(0, 1000) : "";
}

function sanitizeNode(node: Node): void {
  Array.from(node.childNodes).forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) return;
    if (child.nodeType !== Node.ELEMENT_NODE) {
      child.remove();
      return;
    }

    const element = child as HTMLElement;
    if (!ALLOWED_TAGS.has(element.tagName)) {
      element.replaceWith(...Array.from(element.childNodes));
      return;
    }

    const fontFace = element.tagName === "FONT" ? element.getAttribute("face") || "" : "";
    const fontColor = element.tagName === "FONT" ? element.getAttribute("color") || "" : "";
    const fontSize = element.tagName === "FONT" ? Number(element.getAttribute("size") || 0) : 0;
    const inheritedStyle = element.getAttribute("style") || "";

    Array.from(element.attributes).forEach((attribute) => {
      const name = attribute.name.toLowerCase();
      if (name === "href" && element.tagName === "A") return;
      if (name === "style") return;
      element.removeAttribute(attribute.name);
    });

    if (element.tagName === "A") {
      const href = safeHref(element.getAttribute("href") || "");
      if (href) element.setAttribute("href", href);
      else element.removeAttribute("href");
      if (href) element.setAttribute("rel", "noreferrer noopener");
    }

    element.style.cssText = "";
    inheritedStyle.split(";").forEach((declaration) => {
      const separator = declaration.indexOf(":");
      if (separator < 0) return;
      const property = declaration.slice(0, separator).trim().toLowerCase().replace(/^-ms-/, "");
      const value = declaration.slice(separator + 1).trim();
      if (SAFE_STYLE_PROPERTIES.has(property) && safeStyleValue(value)) element.style.setProperty(property, value);
    });

    if (fontFace && safeStyleValue(fontFace)) element.style.setProperty("font-family", fontFace);
    if (fontColor && safeStyleValue(fontColor)) element.style.setProperty("color", fontColor);
    if (fontSize >= 1 && fontSize <= 7) element.style.setProperty("font-size", FONT_SIZES[fontSize - 1]);
    if (!element.getAttribute("style")) element.removeAttribute("style");

    sanitizeNode(element);
  });
}

export function sanitizeHtml(value: string): string {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return String(value || "").replace(/<[^>]*>/g, "");
  }
  const template = document.createElement("template");
  template.innerHTML = String(value || "");
  sanitizeNode(template.content);
  return template.innerHTML;
}
